const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const merged = require('../app/merged-core.js');
const multiplex = require('../app/multiplex-core.js');

const line = n => ({x: 0, y: 0, w: n, h: 1});
const image = colors => ({w: colors.length, h: 1, rgba: Uint8ClampedArray.from(colors.flatMap(rgb => [...rgb, 255])), source: {name: 'merged-image.png'}});
const colors = [
  {id: 'red', name: '红色区域', color: '#ff0000'},
  {id: 'green', name: '绿色区域', color: '#00ff00'},
  {id: 'blue', name: '蓝色区域', color: '#0000ff'},
  {id: 'yellow', name: '黄色区域', color: '#ffff00'},
  {id: 'magenta', name: '洋红区域', color: '#ff00ff'}
];
const close = (actual, expected) => assert.ok(Number.isFinite(actual) && Math.abs(actual - expected) < 1e-9, `${actual} != ${expected}`);

test('five visible merged colors produce exclusive display regions without inventing acquisition signals', () => {
  const input = image([[240,0,0],[0,220,0],[0,0,200],[180,180,0],[160,0,160],[100,100,100],[0,0,0]]);
  const before = Uint8ClampedArray.from(input.rgba), result = merged.colorRegions(input, colors);
  assert.deepEqual([...result.assignments], [1,2,3,4,5,0,0]);
  assert.equal(result.channels.length, 5);
  for (let i = 0; i < 5; i++) {
    const channel = result.channels[i];
    assert.equal(channel.source.kind, 'display-color');
    assert.equal(channel.colorIndex, i + 1);
    assert.equal(channel.data[i], 240 - 20 * i);
    assert.equal([...channel.data].filter(Boolean).length, 1);
  }
  assert.deepEqual(input.rgba, before, 'No display or measurement processing alters the image');
  const measures = merged.measureColors(input, colors, line(7));
  assert.deepEqual(measures.map(row => row.colorPixels), [1,1,1,1,1]);
  measures.forEach((row, i) => {
    close(row.colorPercent, 100 / 7); assert.equal(row.unassignedPixels, 2);
    assert.equal(row.displayMean, 240 - 20 * i); assert.equal(row.displayIntegrated, 240 - 20 * i);
    assert.equal(row.sourceKind, 'display-color'); assert.equal(row.areaUnit, 'px²');
    assert.equal('ctcf' in row, false, 'Display-color masks do not report misleading background-corrected fluorophore totals');
  });
});

test('red hue wraps through zero and tolerance boundaries include equality', () => {
  const targets = [colors[0]];
  const result = merged.colorRegions(image([[255,0,10],[255,10,0],[255,85,0],[0,0,255]]), targets, {toleranceDeg: 20});
  assert.deepEqual([...result.assignments], [1,1,1,0], 'Hue 20 lies on the inclusive boundary');
  const exact = merged.colorRegions(image([[255,0,0],[254,1,0]]), targets, {toleranceDeg: 0});
  assert.deepEqual([...exact.assignments], [1,0]);
});

test('overlapping hue windows assign to the nearest target and resolve equal distances by order', () => {
  const input = image([[255,255,0],[255,128,0],[128,255,0]]);
  const result = merged.colorRegions(input, colors.slice(0,2), {toleranceDeg: 80});
  assert.deepEqual([...result.assignments], [1,1,2]);
  const reverse = merged.colorRegions(input, [colors[1], colors[0]], {toleranceDeg: 80});
  assert.deepEqual([...reverse.assignments], [1,2,1]);
  const rows = merged.measureColors(input, colors.slice(0,2), line(3), {toleranceDeg: 80});
  assert.equal(rows.reduce((sum, row) => sum + row.colorPixels, 0), 3);
  close(rows.reduce((sum, row) => sum + row.colorPercent, 0), 100);
});

test('saturation and value gates are inclusive, while achromatic pixels stay unassigned', () => {
  const input = image([[100,75,75],[99,74,74],[100,76,76],[100,100,100],[0,0,0],[255,255,255]]);
  const result = merged.colorRegions(input, [colors[0]], {minSaturation: .25, minValue: 100});
  assert.deepEqual([...result.assignments], [1,0,0,0,0,0]);
  const noSaturationGate = merged.colorRegions(input, [colors[0]], {minSaturation: 0, minValue: 0, toleranceDeg: 180});
  assert.deepEqual([...noSaturationGate.assignments], [1,1,1,0,0,0]);
});

test('polygon ROI and exclusion union use the same pixel-centre rasterization as independent-channel analysis', () => {
  const input = {w: 3, h: 3, rgba: Uint8ClampedArray.from(Array(9).fill([255,0,0,255]).flat())};
  const polygon = {points: [{x:0,y:0},{x:3,y:0},{x:3,y:1},{x:1,y:1},{x:1,y:3},{x:0,y:3}]};
  const exclusion = {x:0,y:0,w:1,h:1};
  const row = merged.measureColors(input, [colors[0]], polygon, {exclusions:[exclusion,exclusion],scale:.5})[0];
  assert.equal(row.roiShape, 'polygon'); assert.equal(row.pixels, 4); assert.equal(row.colorPixels, 4);
  assert.equal(row.colorArea, 1); assert.equal(row.areaUnit, 'µm²'); assert.equal(row.colorPercent, 100);
  assert.equal(row.displayMean, 255); assert.equal(row.displaySaturatedPixels, 4);
});

test('no color match reports zero area and sums but undefined brightness summaries', () => {
  const row = merged.measureColors(image([[0,200,0],[128,128,128]]), [colors[0]], line(2), {scale: 2})[0];
  assert.equal(row.pixels, 2); assert.equal(row.colorPixels, 0); assert.equal(row.colorPercent, 0);
  assert.equal(row.colorArea, 0); assert.equal(row.displayIntegrated, 0);
  assert.equal(row.displayMean, null); assert.equal(row.displayMin, null); assert.equal(row.displayMax, null);
  assert.equal(row.displaySaturatedPercent, null); assert.equal(row.unassignedPixels, 2);
});

test('empty target list is well-defined and never labels any pixel', () => {
  const input = image([[255,0,0],[0,0,255]]), result = merged.colorRegions(input, []);
  assert.deepEqual(result.channels, []); assert.deepEqual([...result.assignments], [0,0]);
  assert.deepEqual(merged.measureColors(input, [], line(2)), []);
});

test('duplicate target hues, achromatic targets, bad gates, transparency and damaged geometry are rejected', () => {
  const input = image([[255,0,0]]);
  assert.throws(() => merged.colorRegions(input, [colors[0],{id:'dim-red',color:'#880000'}]), /相同的色相/);
  assert.throws(() => merged.colorRegions(input, [colors[0],{...colors[1],id:'red'}]), /唯一/);
  assert.throws(() => merged.colorRegions(input, [{id:'gray',color:'#888888'}]), /没有可匹配的色相/);
  assert.throws(() => merged.colorRegions(input, [{id:'red',color:'red'}]), /RRGGBB/);
  assert.throws(() => merged.colorRegions(input, Array.from({length:13},(_,i)=>({id:String(i),color:'#ff0000'}))), /12/);
  for (const options of [{minSaturation:1.1},{minValue:-1},{minValue:256},{toleranceDeg:181},{toleranceDeg:NaN}]) assert.throws(() => merged.colorRegions(input, colors, options));
  assert.throws(() => merged.measureColors(input, colors, line(1), {scale:0}));
  assert.throws(() => merged.measureColors(input, colors, line(1), {exclusions:[line(1)]}), /全部被排除/);
  assert.throws(() => merged.measureColors(input, colors, {x:10,y:0,w:1,h:1}));
  assert.throws(() => merged.validateMerged({w:1,h:1,rgba:new Uint8ClampedArray([255,0,0,0])}), /透明/);
  assert.throws(() => merged.validateMerged({w:2,h:1,rgba:input.rgba}));
  assert.throws(() => merged.validateMerged({w:0,h:1,rgba:new Uint8Array()}));
  assert.throws(() => merged.validateMerged({w:1,h:1,rgba:new Uint16Array([255,0,0,255])}));
});

test('RGB to HSV states units and leaves hue undefined for gray, white and black', () => {
  assert.deepEqual(merged.rgbToHsv(255,0,0), {h:0,s:1,v:255});
  assert.deepEqual(merged.rgbToHsv(0,255,0), {h:120,s:1,v:255});
  assert.deepEqual(merged.rgbToHsv(0,0,255), {h:240,s:1,v:255});
  assert.deepEqual(merged.rgbToHsv(255,255,0), {h:60,s:1,v:255});
  assert.deepEqual(merged.rgbToHsv(255,0,255), {h:300,s:1,v:255});
  assert.deepEqual(merged.rgbToHsv(128,128,128), {h:null,s:0,v:128});
  assert.deepEqual(merged.rgbToHsv(0,0,0), {h:null,s:0,v:0});
  assert.throws(() => merged.rgbToHsv(256,0,0));
});

test('browser UMD uses the existing polygon geometry and exposes only display-color computations', () => {
  const context = {BioQuantMultiplex: multiplex,Uint8Array,Uint8ClampedArray,Uint32Array,Float64Array};
  vm.createContext(context);vm.runInContext(fs.readFileSync(require.resolve('../app/merged-core.js'),'utf8'),context);
  const api = context.BioQuantMerged;
  assert.equal(typeof api.measureColors, 'function');
  assert.equal(api.measureColors(image([[255,0,0]]),[colors[0]],line(1))[0].colorPercent,100);
  assert.equal('colocalization' in api, false);
  assert.equal('countNuclei' in api, false);
});
