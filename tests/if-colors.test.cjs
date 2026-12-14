const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const detector = require('../app/if-colors.js');
const merged = require('../app/merged-core.js');

const image = pixels => ({w: pixels.length, h: 1, rgba: Uint8ClampedArray.from(pixels.flatMap(rgb => [...rgb, 255]))});
const repeat = (rgb, n) => Array.from({length: n}, () => rgb);
const close = (actual, expected, tolerance = 1e-9) => assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} != ${expected}`);
function hsv(hue, s = 1, v = 255) {
  const c = v * s, x = c * (1 - Math.abs(hue / 60 % 2 - 1)), m = v - c;
  const rgb = hue < 60 ? [c,x,0] : hue < 120 ? [x,c,0] : hue < 180 ? [0,c,x] : hue < 240 ? [0,x,c] : hue < 300 ? [x,0,c] : [c,0,x];
  return rgb.map(n => Math.round(n + m));
}

test('a five-color merged image automatically exposes all five visible colors without changing pixels', () => {
  const input = image([[255,0,0],[255,255,0],[0,255,0],[0,0,255],[255,0,255]].flatMap(rgb => repeat(rgb, 20)).concat(repeat([0,0,0], 30)));
  const before = Uint8ClampedArray.from(input.rgba), result = detector.detectColors(input);
  assert.deepEqual(result.colors.map(c => c.name), ['红色','黄色','绿色','蓝色','洋红色']);
  assert.deepEqual(result.colors.map(c => c.color), ['#ff0000','#ffff00','#00ff00','#0000ff','#ff00ff']);
  assert.deepEqual(result.colors.map(c => c.id), ['D1','D2','D3','D4','D5']);
  assert.deepEqual(result.colors.map(c => c.pixels), [20,20,20,20,20]);
  result.colors.forEach(c => close(c.percent, 100 * 20 / 130));
  assert.equal(result.coloredPixels, 100); assert.equal(result.backgroundPixels, 30); assert.equal(result.unclassifiedPixels, 0);
  assert.equal(result.truncated, false); assert.match(result.warnings[0], /不能恢复/);
  assert.deepEqual(input.rgba, before);
  const planes = merged.colorRegions(input, result.colors, result.settings);
  assert.equal(planes.channels.length, 5);
  assert.equal([...planes.assignments].filter(Boolean).length, 100, 'Targets are directly usable by the existing color profile extractor');
});

test('a two-color image does not pad its output with missing RGB or five-color slots', () => {
  const result = detector.detectColors(image([...repeat([0,210,0], 12), ...repeat([0,0,90], 6)]));
  assert.deepEqual(result.colors.map(c => c.name), ['绿色','蓝色']);
  assert.deepEqual(result.colors.map(c => c.pixels), [12,6]);
});

test('gray, black, white text, and below-threshold values do not become automatic color channels', () => {
  const result = detector.detectColors(image([[0,0,0],[90,90,90],[255,255,255],[250,245,245],[10,0,0]].flatMap(rgb => repeat(rgb, 10))));
  assert.deepEqual(result.colors, []); assert.equal(result.coloredPixels, 0); assert.equal(result.unclassifiedPixels, 0);
  assert.equal(result.backgroundPixels, 50); assert.match(result.warnings.join(' '), /灰、白、黑/);
});

test('red wraparound and JPEG-like hue noise form one red channel rather than two edge peaks', () => {
  const pixels = [];
  for (let i = 0; i < 90; i++) pixels.push(hsv((358 + i % 5) % 360, .8 + i % 3 * .05, 160 + i % 20));
  pixels.push(...repeat([0,230,0], 20));
  const result = detector.detectColors(image(pixels));
  assert.equal(result.colors.length, 2);
  const red = result.colors.find(c => c.name === '红色');
  assert.ok(red); assert.equal(red.pixels, 90); assert.ok(red.hue < 5 || red.hue > 355);
  assert.equal(result.unclassifiedPixels, 0);
});

test('separate red and violet regions remain two colors with independently counted pixels', () => {
  const result = detector.detectColors(image([...repeat(hsv(0), 80), ...repeat(hsv(280), 120)]));
  assert.equal(result.colors.length, 2);
  assert.deepEqual(result.colors.map(c => c.name), ['红色', '紫色']);
  assert.deepEqual(result.colors.map(c => c.pixels), [80, 120]);
  close(result.colors[0].hue, 0); close(result.colors[1].hue, 280);
  assert.equal(result.unclassifiedPixels, 0);
});

test('a red peak and nearby purple-red peak are not averaged into one magenta item', () => {
  for (const hues of [[310, 350], [330, 350], [320, 340]]) {
    const input = image([...repeat(hsv(hues[0]), 60), ...repeat(hsv(hues[1]), 100)]);
    const result = detector.detectColors(input);
    assert.equal(result.colors.length, 2, `Two distinct hue regions ${hues} remain separate`);
    assert.deepEqual(result.colors.map(c => c.pixels), [60, 100]);
    // Targets are serialized as 8-bit #RRGGBB. Hue 310, for example, cannot
    // round-trip through integer RGB exactly; allow one color-step of error.
    result.colors.forEach((c, i) => close(c.hue, hues[i], .25));
    assert.equal(result.unclassifiedPixels, 0);
    assert.match(result.warnings.join(' '), /相近.*分别归类/);
    const extracted = merged.colorRegions(input, result.colors, result.settings);
    assert.deepEqual(extracted.channels.map(c => [...c.data].filter(Boolean).length), [60, 100]);
  }
});

test('the user-facing red and purple example is separated and named from its actual RGB hue', () => {
  const input = image([...repeat([255, 0, 60], 90), ...repeat([200, 0, 255], 110)]);
  const result = detector.detectColors(input);
  assert.equal(result.colors.length, 2);
  assert.deepEqual(result.colors.map(c => c.name), ['紫色', '红色']);
  assert.deepEqual(result.colors.map(c => c.pixels), [110, 90]);
  const planes = merged.colorRegions(input, result.colors, result.settings);
  assert.deepEqual(planes.channels.map(c => [...c.data].filter(Boolean).length), [110, 90]);
  assert.equal(result.unclassifiedPixels, 0);
});

test('two close peaks with JPEG-like hue variation retain independent support and extraction masks', () => {
  const pixels = [];
  for (const center of [330, 350]) for (let offset = -3; offset <= 3; offset++) {
    for (let i = 0; i < (8 - Math.abs(offset)) * 5; i++) pixels.push(hsv(center + offset, .85 + i % 3 * .03, 170 + i % 35));
  }
  const input = image(pixels), result = detector.detectColors(input);
  assert.equal(result.colors.length, 2);
  assert.deepEqual(result.colors.map(c => c.pixels), [220, 220]);
  assert.ok(result.colors[0].hue >= 329 && result.colors[0].hue <= 331);
  assert.ok(result.colors[1].hue >= 349 && result.colors[1].hue <= 351);
  const planes = merged.colorRegions(input, result.colors, result.settings);
  assert.deepEqual(planes.channels.map(c => [...c.data].filter(Boolean).length), [220, 220]);
  assert.equal(result.assignedPixels, pixels.length);
});

test('one noisy magenta peak and a continuous red-purple ramp do not fabricate two channels', () => {
  const magenta = [];
  for (let offset = -12; offset <= 12; offset++) {
    for (let i = 0; i < 14 - Math.abs(offset); i++) magenta.push(hsv(300 + offset, .8 + i % 3 * .03, 160 + i % 20));
  }
  const single = detector.detectColors(image(magenta));
  assert.equal(single.colors.length, 1); assert.equal(single.colors[0].name, '洋红色');
  assert.equal(single.colors[0].pixels, magenta.length);
  for (const [first, last] of [[315, 355], [325, 355], [330, 350]]) {
    const continuous = image(Array.from({length: last - first + 1}, (_, i) => hsv(first + i)).flatMap(rgb => repeat(rgb, 20)));
    const result = detector.detectColors(continuous);
    assert.ok(result.colors.length <= 1, `A continuous hue ramp ${first}–${last} has no two discrete peaks`);
    assert.equal(result.assignedPixels + result.unclassifiedPixels, result.coloredPixels);
  }
});

test('a small nearby shoulder is conservative automatically but remains measurable by manual references', () => {
  const input = image([...repeat(hsv(330), 1000), ...repeat(hsv(350), 20)]);
  const automatic = detector.detectColors(input);
  assert.equal(automatic.colors.length, 1, 'A 2% nearby color does not automatically become a separate channel');
  assert.equal(automatic.suppressedCloseColors, 1);
  assert.equal(automatic.settings.minClosePeakRelativeSupport, .03);
  assert.equal(automatic.settings.closePeakSeparationDeg, 24);
  assert.match(automatic.warnings.join(' '), /弱相近色峰.*图中取色/);
  const manualTargets = [{id:'purple',color:'#ff0080'}, {id:'red',color:'#ff002b'}];
  const extracted = merged.colorRegions(input, manualTargets, automatic.settings);
  assert.deepEqual(extracted.channels.map(c => [...c.data].filter(Boolean).length), [1000, 20], 'Manual references do not inherit automatic peak suppression');
  const sensitive = detector.detectColors(input, {minClosePeakRelativeSupport: 0});
  assert.equal(sensitive.colors.length, 2); assert.equal(sensitive.suppressedCloseColors, 0);
  const stronger = detector.detectColors(image([...repeat(hsv(330), 1000), ...repeat(hsv(350), 50)]));
  assert.equal(stronger.colors.length, 2, 'A 5% neighboring region with a genuine valley survives');
  assert.deepEqual(stronger.colors.map(c => c.pixels), [1000, 50]);
  const far = detector.detectColors(image([...repeat(hsv(120), 1000), ...repeat(hsv(240), 20)]));
  assert.equal(far.colors.length, 2, 'The relative gate does not suppress distant rare colors');
});

test('the observed JPEG green-edge histogram does not manufacture an extra green channel', () => {
  // Actual Edge canvas JPEG (.94) hue counts from two blue/green regions.
  // Compression introduces a small H140 shoulder next to the H120 signal.
  const histogram = {118:1,119:10,120:2801,121:257,123:1,136:2,138:1,139:3,140:37,141:5,142:1,145:1,222:2,225:2,227:40,228:6,237:1,238:3,239:118,240:2988,241:68,242:9,244:1};
  const pixels = Object.entries(histogram).flatMap(([h, count]) => repeat(hsv(Number(h)), count));
  const result = detector.detectColors(image(pixels));
  assert.equal(result.colors.length, 2);
  assert.deepEqual(result.colors.map(c => c.name), ['绿色', '蓝色']);
  assert.equal(result.suppressedCloseColors, 1);
  assert.equal(result.assignedPixels + result.unclassifiedPixels, pixels.length);
});

test('peak separation is configurable and an explicit coarse setting can still merge close peaks', () => {
  const input = image([...repeat(hsv(330), 60), ...repeat(hsv(350), 100)]);
  const normal = detector.detectColors(input);
  assert.equal(normal.settings.minPeakSeparationDeg, 16);
  assert.equal(normal.colors.length, 2);
  const coarse = detector.detectColors(input, {minPeakSeparationDeg: 24});
  assert.equal(coarse.settings.minPeakSeparationDeg, 24);
  assert.equal(coarse.colors.length, 1);
  assert.equal(coarse.colors[0].pixels, 160);
  assert.ok(coarse.colors[0].hue > 330 && coarse.colors[0].hue < 350);
});

test('hue tolerance controls the measured coverage and exported extraction settings', () => {
  const input = image([...repeat(hsv(0), 100), ...repeat(hsv(12), 5)]);
  const narrow = detector.detectColors(input, {hueToleranceDeg: 5});
  const wide = detector.detectColors(input, {hueToleranceDeg: 20});
  assert.equal(narrow.colors.length, 1); assert.equal(wide.colors.length, 1);
  assert.equal(narrow.settings.hueToleranceDeg, 5); assert.equal(narrow.settings.toleranceDeg, 5);
  assert.equal(narrow.colors[0].pixels, 100); assert.equal(narrow.unclassifiedPixels, 5);
  assert.equal(wide.colors[0].pixels, 105); assert.equal(wide.unclassifiedPixels, 0);
  assert.equal([...merged.colorRegions(input, narrow.colors, narrow.settings).assignments].filter(Boolean).length, narrow.assignedPixels);
  assert.equal([...merged.colorRegions(input, wide.colors, wide.settings).assignments].filter(Boolean).length, wide.assignedPixels);
  assert.deepEqual(detector.detectColors(input, {toleranceDeg: 5}), narrow, 'The extraction option name is an accepted alias');
});

test('one magenta or noisy broad red region never becomes a fabricated red-purple pair', () => {
  const magenta = detector.detectColors(image(repeat([255, 0, 255], 200)));
  assert.equal(magenta.colors.length, 1); assert.equal(magenta.colors[0].name, '洋红色');
  assert.equal(magenta.colors[0].pixels, 200);
  const broad = [];
  for (let hue = -12; hue <= 12; hue++) broad.push(...repeat(hsv((hue + 360) % 360, .8, 180), 14 - Math.abs(hue)));
  const result = detector.detectColors(image(broad));
  assert.equal(result.colors.length, 1); assert.equal(result.colors[0].name, '红色');
  assert.equal(result.colors[0].pixels, broad.length);
});

test('weak, low-saturation, or rare red beside a strong purple follows explicit gates', () => {
  const purple = repeat(hsv(300), 1000);
  const weak = image([...purple, ...repeat(hsv(0, 1, 10), 20)]);
  assert.equal(detector.detectColors(weak).colors.length, 1);
  const visible = detector.detectColors(weak, {minValue: 5});
  assert.deepEqual(visible.colors.map(c => c.name), ['红色', '洋红色']);
  assert.deepEqual(visible.colors.map(c => c.pixels), [20, 1000]);
  const lowSaturation = image([...purple, ...repeat(hsv(0, .15), 20)]);
  assert.equal(detector.detectColors(lowSaturation).colors.length, 1);
  assert.equal(detector.detectColors(lowSaturation, {minSaturation: .1}).colors.length, 2);
  const rare = image([...purple, ...repeat(hsv(0), 4)]);
  assert.equal(detector.detectColors(rare).colors.length, 1);
  assert.equal(detector.detectColors(rare, {minFraction: 0}).colors.length, 2);
});

test('rare and weak visible colors obey explicit support and intensity gates', () => {
  const input = image([...repeat([255,0,0], 1000), ...repeat([0,255,0], 4), ...repeat([0,0,10], 20)]);
  const standard = detector.detectColors(input);
  assert.equal(standard.minimumSupport, 6); assert.equal(standard.coloredPixels, 1004);
  assert.deepEqual(standard.colors.map(c => c.name), ['红色']); assert.equal(standard.unclassifiedPixels, 4);
  assert.match(standard.warnings.join(' '), /未归入/);
  const sensitive = detector.detectColors(input, {minFraction: 0, minPixels: 1, minValue: 0});
  assert.deepEqual(sensitive.colors.map(c => c.name), ['红色','绿色','蓝色']);
  assert.deepEqual(sensitive.colors.map(c => c.pixels), [1000,4,20]);
});

test('a uniform hue gradient is reported as continuous color rather than manufactured discrete peaks', () => {
  // HSV->RGB integer rounding slightly changes exact hues; repeat identical
  // hue-bin representatives so the histogram itself is deterministically flat.
  const input = image(Array.from({length: 360}, (_, h) => hsv(h)).flatMap(rgb => repeat(rgb, 10)));
  const result = detector.detectColors(input);
  assert.equal(result.colors.length, 0);
  assert.equal(result.unclassifiedPixels, 3600); assert.match(result.warnings.join(' '), /连续色相|稳定离散/);
});

test('the color cap retains the largest stable colors and reports unclassified surplus', () => {
  const hues = [0,30,60,100,140,180,220,260,300,330];
  const input = image(hues.flatMap((h, i) => repeat(hsv(h), 10 + i * 5)));
  const result = detector.detectColors(input, {maxColors: 6});
  assert.equal(result.colors.length, 6); assert.equal(result.truncated, true); assert.equal(result.candidateColors, 10);
  assert.equal(result.colors.reduce((sum,c) => sum + c.pixels, 0) + result.unclassifiedPixels, result.coloredPixels);
  assert.ok(result.unclassifiedPixels > 0); assert.match(result.warnings.join(' '), /仅保留/);
  assert.deepEqual(result.colors.map(c => c.hue), result.colors.map(c => c.hue).slice().sort((a,b) => a-b));
  const all = detector.detectColors(input, {maxColors: 12});
  assert.equal(all.colors.length, 10); assert.equal(all.unclassifiedPixels, 0); assert.equal(all.truncated, false);
  assert.deepEqual(detector.detectColors(input, {maxColors: 6}), result, 'Results and IDs are deterministic');
});

test('automatic color settings, dimensions, typed pixels, and transparency are validated', () => {
  const input = image(repeat([255,0,0], 5));
  for (const options of [{maxColors:0},{maxColors:13},{maxColors:1.5},{minSaturation:-1},{minSaturation:2},{minValue:256},{minFraction:NaN},{minFraction:-.1},{minFraction:2},{minPixels:0},{minPixels:1.1},{hueToleranceDeg:0},{hueToleranceDeg:46},{hueToleranceDeg:NaN},{minPeakSeparationDeg:0},{minPeakSeparationDeg:91},{minPeakSeparationDeg:NaN},{minClosePeakRelativeSupport:-.1},{minClosePeakRelativeSupport:1.1},{minClosePeakRelativeSupport:NaN}]) assert.throws(() => detector.detectColors(input, options));
  assert.throws(() => detector.detectColors({...input, w: 2}));
  assert.throws(() => detector.detectColors({...input, rgba: Array.from(input.rgba)}));
  const transparent = image(repeat([255,0,0],5)); transparent.rgba[3] = 128;
  assert.throws(() => detector.detectColors(transparent), /透明/);
});

test('browser UMD is standalone and exposes the same automatic detection contract', () => {
  const context = vm.createContext({Uint8Array, Uint8ClampedArray});
  vm.runInContext(fs.readFileSync(require.resolve('../app/if-colors.js'),'utf8'), context);
  assert.equal(typeof context.BioQuantIFColors.detectColors, 'function');
  const result = context.BioQuantIFColors.detectColors(image(repeat([255,0,0], 8)));
  assert.equal(result.colors.length, 1); assert.equal(result.colors[0].name, '红色'); assert.equal(result.colors[0].pixels, 8);
});
