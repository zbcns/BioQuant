const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const exporter = require('../app/if-roi-export.js');

function image(w = 160, h = 100) {
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < rgba.length; i += 4) rgba.set([i / 4 % 251, 73, 11, 255], i);
  return { w, h, rgba };
}
function mockCanvas() {
  const commands = [], copies = [], ctx = { font: '', fillStyle: '', strokeStyle: '', lineWidth: 1 };
  for (const method of ['save', 'restore', 'setLineDash', 'beginPath', 'moveTo', 'lineTo', 'arc', 'strokeRect', 'fillRect', 'fillText']) ctx[method] = (...args) => commands.push({ method, args, color: ctx.strokeStyle, fill: ctx.fillStyle, lineWidth: ctx.lineWidth });
  ctx.stroke = () => commands.push({ method: 'stroke', color: ctx.strokeStyle, lineWidth: ctx.lineWidth });
  ctx.fill = () => commands.push({ method: 'fill', fill: ctx.fillStyle });
  ctx.createImageData = (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) });
  ctx.putImageData = (bitmap, x, y) => copies.push({ width: bitmap.width, height: bitmap.height, data: bitmap.data.slice(), x, y });
  ctx.measureText = text => ({ width: Array.from(text).length * Number(/(\d+)px/.exec(ctx.font)?.[1] || 10) * .6 });
  return { canvas: { getContext: () => ctx }, commands, copies };
}

test('export keeps full source dimensions and exact imported RGB before annotating a copy', () => {
  const input = image(1600, 120), before = input.rgba.slice(), roi = { x0: 40, y0: 75, x1: 1520, y1: 75 }, mock = mockCanvas();
  const layout = exporter.draw(mock.canvas, { image: input, roi });
  assert.equal(mock.canvas.width, 1600); assert.equal(mock.canvas.height, 120);
  assert.equal(mock.copies.length, 1); assert.deepEqual(mock.copies[0].data, before); assert.deepEqual(input.rgba, before);
  assert.deepEqual(layout.roi, roi); assert.notEqual(layout.roi, roi);
  assert.ok(mock.commands.some(command => command.method === 'stroke' && command.color === '#00e5ff'));
  assert.ok(mock.commands.some(command => command.method === 'moveTo' && command.args[0] === 40 && command.args[1] === 75));
  assert.ok(mock.commands.some(command => command.method === 'lineTo' && command.args[0] === 1520 && command.args[1] === 75));
  assert.ok(mock.commands.filter(command => command.method === 'arc').length >= 4, 'Both line endpoints have contrasting source-coordinate markers');
});

test('horizontal, vertical, reversed and edge ROI coordinates remain valid with labels inside the bitmap', () => {
  const input = image();
  for (const roi of [
    { x0: 0, y0: 0, x1: 159, y1: 0 }, { x0: 159, y0: 0, x1: 159, y1: 99 },
    { x0: 159, y0: 99, x1: 0, y1: 0 }, { x0: 0, y0: 99, x1: 159, y1: 99 },
  ]) {
    const layout = exporter.draw(mockCanvas().canvas, { image: input, roi });
    assert.deepEqual(layout.roi, roi); assert.equal(layout.labels[0].text, 'ROI');
    for (const box of layout.labels) { assert.ok(box.x >= 0 && box.y >= 0); assert.ok(box.x + box.width <= input.w && box.y + box.height <= input.h); }
  }
});

test('optional scale and reversed background annotations preserve coordinates and physical length', () => {
  const input = image(), roi = { x0: 5, y0: 50, x1: 150, y1: 50 }, scaleLine = { x0: 20, y0: 80, x1: 120, y1: 80 }, backgroundRect = { x0: 100, y0: 40, x1: 50, y1: 10 }, mock = mockCanvas();
  const options = { image: input, roi, scaleLine, backgroundRect, knownLength: 20 }, before = JSON.stringify({ roi, scaleLine, backgroundRect });
  const layout = exporter.draw(mock.canvas, options);
  assert.deepEqual(layout.scaleLine, scaleLine); assert.deepEqual(layout.backgroundRect, backgroundRect); assert.equal(layout.knownLength, 20);
  assert.ok(layout.labels.some(label => label.text === '20 µm')); assert.ok(layout.labels.some(label => label.text === '背景'));
  assert.ok(mock.commands.some(command => command.method === 'stroke' && command.color === '#ffd000'));
  assert.ok(mock.commands.some(command => command.method === 'strokeRect' && command.color === '#39d353' && JSON.stringify(command.args) === '[50,10,50,30]'));
  assert.equal(JSON.stringify({ roi, scaleLine, backgroundRect }), before);
});

test('an uncalibrated or zero-length optional scale cannot produce a physical-length claim', () => {
  const input = image(), roi = { x0: 1, y0: 10, x1: 120, y1: 10 };
  const uncalibrated = exporter.draw(mockCanvas().canvas, { image: input, roi, scaleLine: { x0: 1, y0: 80, x1: 80, y1: 80 } });
  assert.equal(uncalibrated.knownLength, null); assert.ok(uncalibrated.labels.some(label => label.text === '标尺线')); assert.ok(uncalibrated.labels.every(label => !/µm/.test(label.text)));
  const zero = exporter.draw(mockCanvas().canvas, { image: input, roi, scaleLine: { x0: 3, y0: 3, x1: 3, y1: 3 }, knownLength: 20 });
  assert.equal(zero.scaleLine, null); assert.equal(zero.knownLength, null); assert.equal(zero.labels.length, 1);
});

test('very small images retain their original bitmap without overflowing text labels', () => {
  const input = image(2, 2), layout = exporter.draw(mockCanvas().canvas, { image: input, roi: { x0: 0, y0: 0, x1: 1, y1: 1 } });
  assert.equal(layout.width, 2); assert.equal(layout.height, 2); assert.equal(layout.labels.length, 0); assert.match(layout.warnings[0], /图像太小/);
});

test('high-resolution image overlays scale line width without changing image size', () => {
  const input = image(1200, 1200), layout = exporter.draw(mockCanvas().canvas, { image: input, roi: { x0: 10, y0: 100, x1: 1190, y1: 100 } });
  assert.equal(layout.lineWidth, 4); assert.equal(layout.width, 1200); assert.equal(layout.height, 1200);
});

test('missing, zero-length, nonfinite or out-of-bounds ROI must not silently export an unannotated image', () => {
  const input = image(), canvas = mockCanvas().canvas;
  for (const roi of [null, {}, { x0: 1, y0: 1, x1: 1, y1: 1 }, { x0: NaN, y0: 1, x1: 4, y1: 4 }, { x0: -1, y0: 1, x1: 4, y1: 4 }, { x0: 1, y0: 1, x1: 160, y1: 4 }, { x0: 1, y0: 1, x1: 4, y1: Infinity }]) assert.throws(() => exporter.draw(canvas, { image: input, roi }), /ROI|坐标/);
  assert.throws(() => exporter.draw(canvas, { image: input, roi: { x0: 1, y0: 1, x1: 4, y1: 4 }, backgroundRect: { x0: 0, y0: 1, x1: 4, y1: 1 } }), /有效面积/);
});

test('malformed image ranges, transparency and invalid physical lengths fail explicitly', () => {
  const input = image(), roi = { x0: 1, y0: 1, x1: 4, y1: 4 }, canvas = mockCanvas().canvas;
  for (const invalid of [null, { ...input, w: 0 }, { ...input, h: 1.5 }, { w: 5001, h: 5001 }, { ...input, rgba: Array.from(input.rgba) }, { ...input, rgba: input.rgba.slice(4) }]) assert.throws(() => exporter.draw(canvas, { image: invalid, roi }), /尺寸|RGBA|像素/);
  const transparent = image(); transparent.rgba[3] = 0; assert.throws(() => exporter.draw(canvas, { image: transparent, roi }), /透明/);
  for (const knownLength of [0, -1, NaN, Infinity, '20']) assert.throws(() => exporter.draw(canvas, { image: input, roi, knownLength }), /已知长度/);
  assert.throws(() => exporter.draw(null, { image: input, roi }), /画布/);
});

test('browser UMD is standalone and offers the same drawing contract', () => {
  const sandbox = vm.createContext({ Uint8Array, Uint8ClampedArray });
  vm.runInContext(fs.readFileSync(require.resolve('../app/if-roi-export.js'), 'utf8'), sandbox);
  assert.equal(typeof sandbox.BioQuantIFROIExport.draw, 'function');
  const layout = sandbox.BioQuantIFROIExport.draw(mockCanvas().canvas, { image: image(), roi: { x0: 1, y0: 1, x1: 40, y1: 1 } });
  assert.equal(layout.width, 160); assert.equal(layout.labels[0].text, 'ROI');
});
