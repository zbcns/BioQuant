const {test} = require('node:test');
const assert = require('node:assert/strict');
const m = require('../app/multiplex-core.js');

const line = length => ({x: 0, y: 0, w: length, h: 1});
const close = (actual, expected, tolerance = 1e-10) => assert.ok(Number.isFinite(actual) && Math.abs(actual - expected) <= tolerance, `${actual} != ${expected}`);
function dataset(values, bitDepth = 16, maxValue = 2 ** bitDepth - 1) {
  return {w: values[0].length, h: 1, channels: values.map((plane, i) => ({id: `C${i + 1}`, name: `Marker ${i + 1}`, bitDepth, maxValue, data: bitDepth === 16 ? Uint16Array.from(plane) : Uint8Array.from(plane)}))};
}

test('the fifth independent native channel is measured without RGB conversion', () => {
  const input = dataset([[1, 1, 1, 1], [2, 2, 2, 2], [3, 3, 3, 3], [4, 4, 4, 4], [1000, 4000, 100, 4095]]);
  const marked = [], result = m.measure(input, 'C5', line(4), {background: 1000, positiveThreshold: 3000, thresholdSource: 'corrected', minThr: 0, maxThr: 4000, scale: .5, onPositive: index => marked.push(index)});
  assert.equal(result.channelId, 'C5');
  assert.equal(result.bitDepth, 16);
  assert.equal(result.integrated, 9195);
  assert.equal(result.ctcf, 5195);
  assert.equal(result.mean, 9195 / 4);
  assert.equal(result.correctedMean, 5195 / 4);
  assert.equal(result.positivePixels, 1, 'strict positive threshold excludes equality');
  assert.equal(result.thresholdPixels, 3, 'negative corrected pixel is not clipped into the inclusive zero threshold');
  assert.equal(result.thresholdRawIntDen, 6095);
  assert.equal(result.thresholdArea, .75);
  assert.equal(result.thresholdIntDen, 6095 * .25);
  assert.deepEqual(marked, [0, 1, 3]);
  assert.equal(input.channels[4].data[3], 4095, 'measurement never edits input planes');
});

test('signed CTCF stays negative and empty native threshold masks remain undefined', () => {
  const input = dataset([[100, 200]]), result = m.measure(input, 'C1', line(2), {background: 500, thresholdSource: 'corrected', minThr: 0, maxThr: 60000});
  assert.equal(result.ctcf, -700);
  assert.equal(result.correctedMean, -350);
  assert.equal(result.thresholdPixels, 0);
  assert.equal(result.thresholdArea, 0);
  assert.equal(result.thresholdRawIntDen, 0);
  assert.equal(result.thresholdMean, null);
  assert.equal(result.thresholdMin, null);
  assert.equal(result.thresholdMax, null);
});

test('effective 12-bit detector saturation is independent of the 16-bit container range', () => {
  const input = dataset([[100, 4095, 7000]], 16, 4095), result = m.measure(input, 'C1', line(3));
  assert.equal(result.nativeMax, 4095);
  assert.equal(result.max, 7000, 'above-ceiling source values are retained');
  assert.equal(result.integrated, 11195);
  assert.equal(result.saturatedPixels, 2);
  close(result.saturatedPercent, 200 / 3);
  assert.equal(result.thresholdPixels, 2, 'default upper threshold uses the declared effective ceiling');
});

test('all 12 independent channels are accepted with separate 8/16-bit native ranges', () => {
  const channels = Array.from({length: 12}, (_, i) => ({id: `C${i + 1}`, bitDepth: i % 2 ? 8 : 16, data: i % 2 ? Uint8Array.from([i, 255]) : Uint16Array.from([i, 65535])}));
  const input = {w: 2, h: 1, channels};
  assert.equal(m.validateDataset(input).channels.length, 12);
  assert.equal(m.measure(input, 'C12', line(2)).mean, 133);
  assert.equal(m.measure(input, 'C11', line(2)).mean, (10 + 65535) / 2);
});

test('native multi-background pooling deduplicates regions and omits exclusions', () => {
  const input = dataset([[1000, 2000, 3000, 4000]]);
  const result = m.backgroundStats(input, 'C1', [line(3), {x: 1, y: 0, w: 3, h: 1}], [{x: 2, y: 0, w: 1, h: 1}]);
  assert.equal(result.pixels, 3);
  close(result.mean, 7000 / 3);
  close(result.sd, Math.sqrt(7000000 / 3));
  const single = m.backgroundStats(input, 'C1', [line(1)]);
  assert.equal(single.sd, null);
  assert.throws(() => m.backgroundStats(input, 'C1', [line(1)], [line(1)]));
});

test('the fourth/fifth-channel pair has independent native thresholds and intensity denominators', () => {
  const input = dataset([[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [1000, 2000, 3000, 4000], [1000, 4000, 2000, 5000]]);
  const result = m.colocalization(input, 'C4', 'C5', line(4), {backgroundA: 500, backgroundB: 1000, thresholdA: 1500, thresholdB: 1500});
  close(result.pearsonR, Math.sqrt(.5));
  close(result.tM1, 3500 / 6000);
  close(result.tM2, 4000 / 7000);
  assert.equal(result.positivePixelsA, 2);
  assert.equal(result.positivePixelsB, 2);
  assert.equal(result.overlapPixels, 1);
  assert.equal(result.overlapPercent, 25);
});

test('native Pearson uses signed corrected data; constant/zero denominators are NA', () => {
  let input = dataset([[0, 1000, 2000], [0, 2000, 1000]]);
  const signed = m.colocalization(input, 'C1', 'C2', line(3), {backgroundA: 1000, backgroundB: 1000});
  close(signed.pearsonR, .5);
  assert.equal(signed.tM1, 0);
  assert.equal(signed.tM2, 0);
  input = dataset([[100, 100], [0, 0]]);
  const constant = m.colocalization(input, 'C1', 'C2', line(2));
  assert.equal(constant.pearsonR, null);
  assert.equal(constant.tM1, 0);
  assert.equal(constant.tM2, null);
});

test('multichannel simultaneous-positive area requires every selected marker, including C5', () => {
  const input = dataset([[100, 100, 100, 100], [20, 20, 20, 20], [20, 20, 0, 20], [20, 20, 20, 0], [20, 10, 20, 20]]);
  const options = {thresholds: {C2: 10, C3: 10, C4: 10, C5: 10}, scale: .5};
  const all = m.combination(input, ['C2', 'C3', 'C4', 'C5'], line(4), options);
  assert.equal(all.positivePixels, 1);
  assert.equal(all.positivePercent, 25);
  assert.equal(all.area, 1);
  assert.equal(all.positiveArea, .25);
  assert.equal(all.areaUnit, 'µm²');
  const withoutFifth = m.combination(input, ['C2', 'C3', 'C4'], line(4), options);
  assert.equal(withoutFifth.positivePixels, 2);
  const excluded = m.combination(input, ['C2', 'C5'], line(4), {...options, exclusions: [line(1)]});
  assert.equal(excluded.pixels, 3);
  assert.equal(excluded.positivePixels, 2);
});

test('four markers generate all 16 exact nuclear phenotypes with independent per-marker means', () => {
  const w = 13, h = 13, channels = Array.from({length: 5}, (_, i) => ({id: `C${i + 1}`, bitDepth: 16, data: new Uint16Array(w * h)}));
  for (let pattern = 0; pattern < 16; pattern++) {
    const x = 1 + (pattern % 4) * 3, y = 1 + Math.floor(pattern / 4) * 3, index = y * w + x;
    channels[0].data[index] = 2000;
    for (let marker = 0; marker < 4; marker++) channels[marker + 1].data[index] = pattern & (1 << (3 - marker)) ? 3000 : 1500;
  }
  const markerIds = ['C2', 'C3', 'C4', 'C5'];
  const result = m.countNuclei({w, h, channels}, 'C1', {x: 0, y: 0, w, h}, {nuclearThreshold: 1000, markerIds, backgrounds: Object.fromEntries(markerIds.map(id => [id, 500])), thresholds: Object.fromEntries(markerIds.map(id => [id, 1000]))});
  assert.equal(result.total, 16);
  assert.equal(result.patterns.length, 16);
  assert.equal(result.patterns.reduce((sum, pattern) => sum + pattern.count, 0), result.total);
  for (let pattern = 0; pattern < 16; pattern++) {
    const expected = pattern.toString(2).padStart(4, '0'), measured = result.patterns[pattern];
    assert.equal(measured.pattern, expected);
    assert.equal(measured.count, 1);
    assert.equal(measured.percent, 6.25);
    assert.deepEqual(measured.positiveIds, markerIds.filter((id, i) => expected[i] === '1'));
  }
  const allPositive = result.objects.find(object => object.pattern === '1111');
  assert.equal(allPositive.signals.C5.mean, 3000);
  assert.equal(allPositive.signals.C5.correctedMean, 2500);
  assert.equal(allPositive.signals.C5.ctcf, 2500);
  assert.equal(allPositive.signals.C5.positive, true);
  assert.equal(result.objects.find(object => object.pattern === '0000').signals.C5.positive, false, 'a corrected mean exactly at the threshold is negative');
});

test('nuclei use eight-connectivity, exclude ROI edges, and honor exclusions/area limits', () => {
  const w = 7, h = 5, nuclear = new Uint8Array(w * h), marker = new Uint8Array(w * h);
  for (const [x, y] of [[1, 1], [2, 2], [4, 1], [0, 4]]) {nuclear[y * w + x] = 200; marker[y * w + x] = 100;}
  const input = {w, h, channels: [{id: 'N', data: nuclear}, {id: 'M', data: marker}]};
  let result = m.countNuclei(input, 'N', {x: 0, y: 0, w, h}, {nuclearThreshold: 100, markerIds: ['M'], minArea: 2, maxArea: 2});
  assert.equal(result.total, 1);
  assert.equal(result.objects[0].area, 2);
  close(result.objects[0].x, 1.5);
  result = m.countNuclei(input, 'N', {x: 0, y: 0, w, h}, {nuclearThreshold: 100, markerIds: ['M'], excludeEdge: false, exclusions: [{x: 4, y: 1, w: 1, h: 1}]});
  assert.equal(result.total, 2);
  assert.equal(result.patterns[1].count, 2);
});

test('no nuclei yield empty objects and NA phenotype proportions, rather than zero percentages', () => {
  const result = m.countNuclei(dataset([[0, 0], [100, 100]], 8), 'C1', line(2), {nuclearThreshold: 20, markerIds: ['C2'], excludeEdge: false});
  assert.equal(result.total, 0);
  assert.deepEqual(result.objects, []);
  assert.equal(result.patterns.length, 2);
  assert.deepEqual(result.patterns.map(pattern => pattern.percent), [null, null]);
});

test('16-bit Otsu works on native 65536 bins, overlapping ROIs and exclusions', () => {
  const input = dataset([[0, 8000, 17000, 65535]]);
  assert.equal(m.otsuThreshold(input, 'C1', [line(3), line(1), line(1)]), 8000);
  assert.equal(m.otsuThreshold(input, 'C1', [line(4)], {exclusions: [{x: 2, y: 0, w: 2, h: 1}]}), 0);
  const twoLevels = dataset([[1000, 1000, 40000, 40000]]);
  assert.equal(m.otsuThreshold(twoLevels, 'C1', [line(4)]), 1000);
  assert.throws(() => m.otsuThreshold(dataset([[100, 100]]), 'C1', [line(2)]));
});

test('strict channel, native range, dimension and selection validation rejects ambiguous inputs', () => {
  const good = dataset([[1, 2], [3, 4]]);
  assert.throws(() => m.validateDataset({...good, channels: [...good.channels, good.channels[0]]}));
  assert.throws(() => m.validateDataset({...good, channels: [{id: 'a', data: [1, 2]}]}));
  assert.throws(() => m.validateDataset({...good, channels: [{id: 'a', bitDepth: 8, data: Uint16Array.from([1, 2])}]}));
  assert.throws(() => m.validateDataset({...good, channels: [{id: 'a', bitDepth: 16, maxValue: 65536, data: Uint16Array.from([1, 2])}]}));
  assert.throws(() => m.validateDataset({...good, w: 3}));
  assert.throws(() => m.measure(good, 'missing', line(2)));
  assert.throws(() => m.measure(good, 'C1', line(2), {background: 65536}));
  assert.throws(() => m.measure(good, 'C1', line(2), {minThr: 2, maxThr: 1}));
  assert.throws(() => m.measure(good, 'C1', line(2), {scale: 0}));
  assert.throws(() => m.colocalization(good, 'C1', 'C1', line(2)));
  assert.throws(() => m.combination(good, ['C1', 'C1'], line(2)));
  assert.throws(() => m.combination(good, [], line(2)));
  assert.throws(() => m.countNuclei(good, 'C1', line(2), {markerIds: ['C1']}));
  assert.throws(() => m.measure(good, 'C1', line(2), {exclusions: [line(2)]}));
});

test('watershed split separates two touching circular nuclei and preserves isolated nuclei', () => {
  const w = 60, h = 40, nuc = new Uint16Array(w * h), m1 = new Uint16Array(w * h);
  const drawDisk = (cx, cy, r, valN, valM) => {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r) { nuc[y * w + x] = valN; m1[y * w + x] = valM; }
    }
  };
  drawDisk(20, 20, 9, 10000, 8000);
  drawDisk(35, 20, 9, 10000, 100);
  const input = {w, h, channels: [{id: 'N', bitDepth: 16, data: nuc}, {id: 'M1', bitDepth: 16, data: m1}]};
  const merged = m.countNuclei(input, 'N', {x: 0, y: 0, w, h}, {nuclearThreshold: 2000, markerIds: ['M1'], thresholds: {M1: 2000}, split: false});
  assert.equal(merged.total, 1, 'touching nuclei form one component without split');
  const split = m.countNuclei(input, 'N', {x: 0, y: 0, w, h}, {nuclearThreshold: 2000, markerIds: ['M1'], thresholds: {M1: 2000}, split: true, seedDistance: 8});
  assert.equal(split.total, 2, 'watershed splits touching nuclei into two objects');
  assert.equal(split.objects.every(o => o.split), true);
  assert.equal(split.patterns.find(p => p.pattern === '1').count, 1);
  assert.equal(split.patterns.find(p => p.pattern === '0').count, 1);
});

test('cytoplasmic ring expansion classifies cytoplasmic vs nuclear markers per compartment', () => {
  const w = 40, h = 40, nuc = new Uint16Array(w * h), cytoMarker = new Uint16Array(w * h), nucMarker = new Uint16Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const d = Math.hypot(x - 20, y - 20);
    if (d <= 5) { nuc[y * w + x] = 10000; nucMarker[y * w + x] = 9000; }
    else if (d <= 9) { cytoMarker[y * w + x] = 8000; }
  }
  const input = {w, h, channels: [{id: 'N', bitDepth: 16, data: nuc}, {id: 'CY', bitDepth: 16, data: cytoMarker}, {id: 'NM', bitDepth: 16, data: nucMarker}]};
  assert.throws(() => m.countNuclei(input, 'N', {x: 0, y: 0, w, h}, {nuclearThreshold: 2000, markerIds: ['CY'], compartments: {CY: 'cytoplasm'}, expansion: 0}));
  const res = m.countNuclei(input, 'N', {x: 0, y: 0, w, h}, {nuclearThreshold: 2000, markerIds: ['CY', 'NM'], thresholds: {CY: 3000, NM: 3000}, compartments: {CY: 'cytoplasm', NM: 'nucleus'}, expansion: 4});
  assert.equal(res.total, 1);
  const obj = res.objects[0];
  assert.equal(obj.signals.CY.positive, true);
  assert.equal(obj.signals.CY.nucleusMean, 0);
  assert.ok(obj.signals.CY.cytoplasmMean > 7000);
  assert.equal(obj.signals.NM.positive, true);
  assert.equal(obj.pattern, '11');
});

test('polygon ROI rasterisation restricts measurement and exclusions to polygon interior', () => {
  const w = 10, h = 10, plane = new Uint8Array(w * h).fill(100);
  const input = {w, h, channels: [{id: 'C1', bitDepth: 8, data: plane}]};
  const rectPoly = {points: [{x: 0, y: 0}, {x: 6, y: 0}, {x: 6, y: 5}, {x: 0, y: 5}]};
  const rRect = m.measure(input, 'C1', rectPoly);
  assert.equal(rRect.roiShape, 'polygon');
  assert.equal(rRect.pixels, 30);
  // Right triangle (0,0)-(10,0)-(0,10): 45 pixel centers lie strictly inside (10 lie on the diagonal)
  const tri = {points: [{x: 0, y: 0}, {x: 10, y: 0}, {x: 0, y: 10}]};
  const r = m.measure(input, 'C1', tri);
  assert.equal(r.roiShape, 'polygon');
  assert.equal(r.pixels, 45);
  assert.equal(r.mean, 100);
});

test('suggestThreshold computes bg + k*SD and Otsu on background-corrected scale', () => {
  const w = 10, h = 2, plane = new Uint16Array(w * h);
  for (let i = 0; i < 10; i++) plane[i] = i % 2 === 0 ? 100 : 120; // bg row: mean=110, sd=sqrt(1000/9)
  for (let i = 10; i < 20; i++) plane[i] = 5000;
  const input = {w, h, channels: [{id: 'C1', bitDepth: 16, data: plane}]};
  const bg = m.backgroundStats(input, 'C1', [{x: 0, y: 0, w: 10, h: 1}]);
  const s1 = m.suggestThreshold(input, 'C1', 'bgsd', {backgrounds: [{x: 0, y: 0, w: 10, h: 1}], background: bg.mean, k: 3});
  close(s1.value, 3 * bg.sd, 1e-8);
  const s2 = m.suggestThreshold(input, 'C1', 'otsu', {rois: [{x: 0, y: 0, w: 10, h: 2}], background: bg.mean});
  close(s2.value, 120 - bg.mean, 1e-8);
});

test('Welch t-test, Welch ANOVA and Holm correction match analytical references', () => {
  const tRes = m.welchTest([10, 12, 11], [20, 22, 21]);
  close(tRes.t, -12.2474487139, 1e-6);
  assert.ok(tRes.p < 0.001 && tRes.p > 0);
  const small = m.welchTest([10], [20, 22]);
  assert.equal(small.p, null);
  const anova = m.welchAnova([[1, 2, 3], [10, 11, 12], [20, 22, 24]]);
  assert.ok(anova.F > 50 && anova.p < 0.001);
  assert.deepEqual(m.holm([0.01, 0.04, 0.03, null]), [0.03, 0.06, 0.06, null]);
});
