const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const plot = require('../app/if-profile-plot.js');

test('all four, five, six and twelve Y columns retain their names, order and numbers', () => {
  for (const count of [4, 5, 6, 12]) {
    const names = Array.from({ length: count }, (_, i) => '通道 ' + (i + 1));
    const table = [['Distance (µm)', ...names], [0, ...names.map((_, i) => i + .25)], [3.5, ...names.map((_, i) => i + 20)]].map(row => row.join('\t')).join('\n');
    const parsed = plot.parseTable(table);
    assert.deepEqual(parsed.x, [0, 3.5]); assert.equal(parsed.xTitle, 'Distance (µm)'); assert.deepEqual(parsed.series.map(item => item.name), names);
    assert.deepEqual(parsed.series.map(item => item.arr), names.map((_, i) => [i + .25, i + 20]));
  }
});

test('CSV quotes, embedded commas, escaped quotes, Unicode and CRLF are preserved', () => {
  const parsed = plot.parseTable('\uFEFF"距离, µm","红色 ""A""","紫色"\r\n0,1.25,-2\r\n1e-2,3.4e+2,0\r\n');
  assert.equal(parsed.xTitle, '距离, µm'); assert.deepEqual(parsed.series.map(item => item.name), ['红色 "A"', '紫色']);
  assert.deepEqual(parsed.x, [0, .01]); assert.deepEqual(parsed.series.map(item => item.arr), [[1.25, 340], [-2, 0]]);
  const multiline = plot.parseTable('X,"first\nsecond",B\n0,1,2');
  assert.equal(multiline.series[0].name, 'first\nsecond');
});

test('single and repeated whitespace delimiters work with optional quoted headers or no header', () => {
  for (const separator of [' ', '   ', '\t']) {
    const result = plot.parseTable('0' + separator + '1' + separator + '2\n3' + separator + '4' + separator + '5');
    assert.deepEqual(result.x, [0, 3]); assert.deepEqual(result.series.map(item => item.arr), [[1, 4], [2, 5]]);
  }
  assert.deepEqual(plot.parseTable('"Distance µm" "Red marker" "Purple marker"\n0 12 13').series.map(item => item.name), ['Red marker', 'Purple marker']);
  assert.deepEqual(plot.parseTable(' \r\n\t '), { x: [], series: [], xTitle: 'X' });
});

test('missing, extra and empty cells fail with the actual row and table column rather than zero filling or shifting', () => {
  for (const [text, expected] of [
    ['X,A,B\n0,1,2\n1,3', /第 3 行第 3 列.*列数/],
    ['X,A,B\n0,1,2\n1,3,4,5', /第 3 行第 4 列.*列数/],
    ['X,A,B\n0,,2', /第 2 行第 2 列.*为空/],
    ['X\tA\tB\n0\t\t2', /第 2 行第 2 列.*为空/],
    ['X,A,B\n0,1,', /第 2 行第 3 列.*为空/],
    ['X,"",B\n0,1,2', /第 1 行第 2 列.*为空/],
    ['X,A\n\n0,1\n2,', /第 4 行第 2 列.*为空/],
  ]) assert.throws(() => plot.parseTable(text), expected);
});

test('partial numbers and nonfinite values are rejected in every numeric position', () => {
  for (const value of ['12foo', 'Infinity', '-Infinity', 'NaN', '1e999', '1,2']) {
    const token = value.includes(',') ? '"' + value + '"' : value;
    assert.throws(() => plot.parseTable('X,A\n0,' + token), /第 2 行第 2 列.*有限数值/);
  }
  assert.throws(() => plot.parseTable('12foo,2\n3,4'), /第 1 行第 1 列.*有限数值/);
  assert.throws(() => plot.parseTable('Infinity,2\n3,4'), /第 1 行第 1 列.*有限数值/);
});

test('invalid quotation, missing Y, header-only tables and over twelve series fail clearly', () => {
  assert.throws(() => plot.parseTable('X,"A\n0,1'), /第 1 行第 2 列.*未闭合/);
  assert.throws(() => plot.parseTable('X,"A"oops\n0,1'), /第 1 行第 2 列.*引号结束/);
  assert.throws(() => plot.parseTable('X,A"bad\n0,1'), /第 1 行第 2 列.*双引号/);
  assert.throws(() => plot.parseTable('1\n2'), /第 1 行第 2 列.*一列 X 和一列 Y/);
  assert.throws(() => plot.parseTable('X,A'), /第 2 行第 1 列.*没有数值/);
  assert.throws(() => plot.parseTable(Array.from({ length: 14 }, (_, i) => i).join(',')), /第 1 行第 14 列.*12/);
});

function mockCanvas(width) {
  const commands = [], texts = [], ctx = { font: '', strokeStyle: '', fillStyle: '', lineWidth: 1 };
  for (const method of ['setTransform', 'fillRect', 'strokeRect', 'beginPath', 'moveTo', 'lineTo', 'save', 'restore', 'translate', 'rotate', 'rect', 'clip', 'setLineDash', 'arc', 'fill']) ctx[method] = (...args) => {
    for (const arg of args) if (typeof arg === 'number') assert.ok(Number.isFinite(arg), method + ' received a finite coordinate');
    commands.push({ method, args });
  };
  ctx.stroke = () => commands.push({ method: 'stroke', color: ctx.strokeStyle, lineWidth: ctx.lineWidth });
  ctx.measureText = text => ({ width: Array.from(String(text)).length * 6 });
  ctx.fillText = (text, x, y, maxWidth) => { assert.ok(Number.isFinite(x) && Number.isFinite(y)); texts.push({ text, x, y, maxWidth, font: ctx.font }); };
  const canvas = { clientWidth: width, style: {}, getContext: () => ctx };
  return { canvas, commands, texts };
}
const colors = ['#ff0000', '#8000ff', '#00aa00', '#0044ff', '#ff9900', '#00bbbb', '#bb00bb', '#777777', '#334455', '#aa3300', '#333333', '#aabbcc'];
const input = count => ({ x: [0, 1, 2], series: Array.from({ length: count }, (_, i) => ({ name: 'Marker ' + (i + 1), color: colors[i], arr: [i, i + 3, i + 1] })), xTitle: 'Distance (µm)', yTitle: 'Intensity' });

test('all 4/5/6/12 series are drawn with complete right or bottom legends and export dimensions', () => {
  for (const count of [4, 5, 6, 12]) for (const legendPosition of ['right', 'bottom']) {
    const { canvas, commands } = mockCanvas(340), data = input(count), layout = plot.draw(canvas, { ...data, legend: true, legendPosition });
    assert.equal(layout.seriesCount, count); assert.equal(layout.legendItems.length, count);
    assert.deepEqual(layout.legendItems.map(item => item.name), data.series.map(item => item.name));
    for (const color of colors.slice(0, count)) assert.ok(commands.some(command => command.method === 'stroke' && command.color === color));
    assert.equal(canvas.width, layout.width * 2); assert.equal(canvas.height, layout.height * 2); assert.equal(canvas.style.height, Math.round(layout.height * 340 / layout.width) + 'px');
    assert.equal(layout.legendPosition, legendPosition);
    for (const item of layout.legendItems) { assert.ok(item.x >= 0 && item.x + item.width <= layout.width); assert.ok(legendPosition === 'bottom' ? item.y > layout.plot.top + layout.plot.height : item.x > layout.plot.left + layout.plot.width); assert.ok(item.y + item.height < layout.height); }
  }
});

test('narrow and long-label legends wrap outside the plot without truncating names', () => {
  const { canvas } = mockCanvas(220), data = input(6);
  data.series.forEach((item, i) => item.name = '很长的通道名称 ' + (i + 1) + ' – red/purple fluorescence intensity');
  const layout = plot.draw(canvas, { ...data, legend: true });
  assert.ok(layout.legendRows >= 6);
  layout.legendItems.forEach((item, i) => { assert.equal(item.lines.join(''), data.series[i].name); assert.ok(item.lines.length > 1); });
});

test('smoothing and drawing do not alter measured arrays; hidden legends and single-point inputs still render', () => {
  const data = input(4), before = JSON.stringify(data), mock = mockCanvas(500);
  const layout = plot.draw(mock.canvas, { ...data, smoothing: 2, legend: false, style: 'dash', markers: true });
  assert.equal(JSON.stringify(data), before); assert.equal(layout.legendRows, 0);
  const one = mockCanvas(300); plot.draw(one.canvas, { x: [7], series: [{ name: 'one', color: '#ff0000', arr: [0] }] });
  assert.ok(one.commands.some(command => command.method === 'arc'), 'One data point remains visible without requiring the markers setting');
});

test('constant, negative and very large finite values produce finite drawing coordinates', () => {
  for (const data of [
    { x: [0, 0], series: [{ arr: [0, 0] }] },
    { x: [-1, 1], series: [{ arr: [-100, -20] }] },
    { x: [-1e308, 1e308], series: [{ arr: [-1e308, 1e308] }] },
  ]) plot.draw(mockCanvas(400).canvas, { ...data, smoothing: 1 });
});

test('malformed plot data fail instead of silently losing channels', () => {
  const canvas = mockCanvas(300).canvas;
  for (const data of [
    { x: [0], series: [{ arr: [1, 2] }] }, { x: [NaN], series: [{ arr: [1] }] },
    { x: [0], series: [{ arr: [Infinity] }] }, { x: [], series: [{ arr: [] }] },
    { ...input(4), smoothing: -1 }, { ...input(4), style: 'unknown' }, input(13),
  ]) assert.throws(() => plot.draw(canvas, data));
  assert.equal(plot.draw(canvas, { x: [], series: [] }).seriesCount, 0);
});

test('browser UMD exposes the same standalone parse and drawing API', () => {
  const sandbox = vm.createContext({}); vm.runInContext(fs.readFileSync(require.resolve('../app/if-profile-plot.js'), 'utf8'), sandbox);
  assert.equal(typeof sandbox.BioQuantIFPlot.parseTable, 'function'); assert.equal(typeof sandbox.BioQuantIFPlot.draw, 'function');
  assert.equal(sandbox.BioQuantIFPlot.parseTable('0,1,2,3,4').series.length, 4);
});

test('axis-title positions move along their respective axes and retain their default placement', () => {
  const data = { ...input(4), xTitle: 'X', yTitle: 'Y', legendPosition: 'bottom' };
  const initial = plot.draw(mockCanvas(500).canvas, data);
  assert.equal(initial.axisTitles.xAlong, 50); assert.equal(initial.axisTitles.yAlong, 50);
  assert.equal(initial.axisTitles.x.y, initial.plot.top + initial.plot.height + 34);
  assert.equal(initial.axisTitles.y.x, 15);
  const moved = plot.draw(mockCanvas(500).canvas, { ...data, axisTitles: { xAlong: 25, xGap: 70, yAlong: 75, yGap: 80 } });
  assert.equal(moved.axisTitles.x.x, moved.plot.left + moved.plot.width * .25);
  assert.equal(moved.axisTitles.x.y, moved.plot.top + moved.plot.height + 70);
  assert.equal(moved.axisTitles.y.y, moved.plot.top + moved.plot.height * .25);
  assert.equal(moved.axisTitles.y.x, moved.plot.left - 80);
  assert.ok(moved.plot.left > initial.plot.left, 'The canvas reserves room for the larger Y-title gap');
  assert.ok(moved.legendItems.every(item => item.y > moved.axisTitles.x.y + 14), 'The legend follows the X-title instead of overlapping it');
  assert.ok(moved.height > initial.height);
});

test('extreme title positions and long labels stay inside a narrow exported canvas', () => {
  for (const along of [0, 100]) {
    const data = input(6); data.xTitle = '很长的横坐标标题 / distance'; data.yTitle = '很长的纵坐标标题 / fluorescence brightness';
    const { canvas } = mockCanvas(180), layout = plot.draw(canvas, { ...data, axisTitles: { xAlong: along, yAlong: along, xGap: 100, yGap: 120 } });
    const xHalfWidth = Math.min(layout.plot.width, Array.from(data.xTitle).length * 6) / 2;
    const yHalfWidth = Math.min(layout.plot.height, Array.from(data.yTitle).length * 6) / 2;
    assert.ok(layout.axisTitles.x.x - xHalfWidth >= 0 && layout.axisTitles.x.x + xHalfWidth <= layout.width);
    assert.ok(layout.axisTitles.y.x >= 6 && layout.axisTitles.y.y - yHalfWidth >= 0);
    assert.ok(layout.axisTitles.y.y + yHalfWidth < layout.axisTitles.x.y);
    assert.ok(layout.legendItems.every(item => item.y + item.height < layout.height));
    assert.equal(canvas.height, layout.height * 2, 'PNG dimensions contain the shifted title and all legend rows');
  }
});

test('manual ranges change only the visible coordinate system and clip out-of-range curves', () => {
  const data = { x: [-2, 0, 1, 3], series: [{ name: 'signal', color: '#ff0000', arr: [-5, 3, 12, 20] }] }, before = JSON.stringify(data);
  const { canvas, commands } = mockCanvas(500), ranges = { xMin: 0, xMax: 1, yMin: 0, yMax: 10 };
  const layout = plot.draw(canvas, { ...data, ranges, smoothing: 1 });
  assert.deepEqual(layout.ranges, ranges);
  assert.equal(JSON.stringify(data), before, 'Display ranges and smoothing must not rewrite measured samples');
  assert.ok(commands.some(command => command.method === 'clip'), 'Line data are drawn through a plot-area clip');
  assert.ok(commands.some(command => command.method === 'rect' && command.args[0] === layout.plot.left && command.args[2] === layout.plot.width));
});

test('partial automatic ranges preserve signed values and handle single-position data', () => {
  const layout = plot.draw(mockCanvas(400).canvas, { x: [7], series: [{ arr: [-5] }], ranges: { xMin: null, yMax: 10 } });
  assert.ok(layout.ranges.xMin < 7 && layout.ranges.xMax > 7);
  assert.deepEqual([layout.ranges.yMin, layout.ranges.yMax], [-5, 10]);
  const empty = plot.draw(mockCanvas(300).canvas, { x: [], series: [], ranges: {} });
  assert.deepEqual(empty.ranges, { xMin: 0, xMax: 1, yMin: 0, yMax: 1 });
});

test('invalid title positions or ranges fail before clearing the previous chart', () => {
  const { canvas, commands } = mockCanvas(400), data = input(4);
  plot.draw(canvas, data); const original = { width: canvas.width, height: canvas.height, commands: commands.length };
  for (const settings of [
    { axisTitles: { xAlong: -1 } }, { axisTitles: { yAlong: 101 } }, { axisTitles: { xGap: 19 } }, { axisTitles: { yGap: 121 } }, { axisTitles: { xGap: NaN } },
    { ranges: { xMin: 2, xMax: 2 } }, { ranges: { xMin: 3 } }, { ranges: { yMin: 9, yMax: 2 } }, { ranges: { yMax: Infinity } }, { ranges: { xMin: '0' } },
  ]) {
    assert.throws(() => plot.draw(canvas, { ...data, ...settings }));
    assert.equal(canvas.width, original.width); assert.equal(canvas.height, original.height); assert.equal(commands.length, original.commands);
  }
});

test('explicitly empty axis titles remain hidden while null titles use defaults', () => {
  const hidden = mockCanvas(400); plot.draw(hidden.canvas, { ...input(4), xTitle: '', yTitle: '' });
  assert.ok(!hidden.texts.some(item => item.text === 'X' || item.text === 'Y'));
  const automatic = mockCanvas(400); plot.draw(automatic.canvas, { ...input(4), xTitle: null, yTitle: undefined });
  assert.ok(automatic.texts.some(item => item.text === 'X')); assert.ok(automatic.texts.some(item => item.text === 'Y'));
});

test('reference style has only left/bottom axes with outward ticks and no box or grid', () => {
  const { canvas, commands, texts } = mockCanvas(760), layout = plot.draw(canvas, input(2));
  assert.ok(!commands.some(command => command.method === 'strokeRect'), 'No square plot border is drawn');
  assert.ok(!commands.some(command => command.color === '#eef1f5'), 'No grid-line strokes are drawn');
  const axisStroke = commands.findIndex(command => command.method === 'stroke' && command.color === '#000000');
  assert.deepEqual(commands.slice(axisStroke - 3, axisStroke).map(command => [command.method, ...command.args]), [
    ['moveTo', layout.plot.left, layout.plot.top],
    ['lineTo', layout.plot.left, layout.plot.top + layout.plot.height],
    ['lineTo', layout.plot.left + layout.plot.width, layout.plot.top + layout.plot.height],
  ]);
  const blackStrokes = commands.filter(command => command.method === 'stroke' && command.color === '#000000');
  assert.equal(blackStrokes.length, 1 + layout.xTicks.length + layout.yTicks.length, 'Only axes and short exterior ticks use black strokes');
  assert.ok(blackStrokes.every(command => command.lineWidth >= 2));
  assert.ok(texts.filter(item => item.text === 'Distance (µm)' || item.text === 'Intensity').every(item => item.font.includes('bold')));
});

test('editable group heading stays above the plot and never replaces channel legends', () => {
  const data = input(2); data.series[0].name = 'Red'; data.series[1].name = 'Green';
  const before = JSON.stringify(data), mock = mockCanvas(760), layout = plot.draw(mock.canvas, { ...data, groupTitle: 'BA' });
  assert.equal(layout.groupTitle.text, 'BA'); assert.deepEqual(layout.groupTitle.lines, ['BA']);
  assert.equal(layout.groupTitle.x, layout.plot.left + layout.plot.width / 2);
  assert.ok(layout.groupTitle.y + layout.groupTitle.height < layout.plot.top);
  assert.deepEqual(layout.legendItems.map(item => item.name), ['Red', 'Green']);
  assert.ok(mock.texts.some(item => item.text === 'BA' && item.font.includes('bold')));
  assert.equal(JSON.stringify(data), before, 'Group heading is a figure label, not a data-series mutation');
  const hidden = plot.draw(mockCanvas(760).canvas, { ...data, groupTitle: '  ' });
  assert.equal(hidden.groupTitle.height, 0); assert.equal(hidden.groupTitle.text, '');
});

test('narrow previews keep export resolution and long headings and right legends remain complete', () => {
  const data = input(6), mock = mockCanvas(220);
  const title = 'BA — treatment group / comparison across multiple channels';
  data.series.forEach((item, i) => item.name = 'Marker ' + (i + 1) + ' fluorescence channel with full name');
  const layout = plot.draw(mock.canvas, { ...data, groupTitle: title });
  assert.equal(layout.width, 600); assert.equal(mock.canvas.width, 1200);
  assert.equal(mock.canvas.style.height, Math.round(layout.height * 220 / 600) + 'px');
  assert.equal(layout.groupTitle.lines.join(''), title);
  for (const item of layout.legendItems) {
    assert.equal(item.lines.join(''), data.series[layout.legendItems.indexOf(item)].name);
    assert.ok(item.x > layout.plot.left + layout.plot.width);
    assert.ok(item.x + item.width <= layout.width); assert.ok(item.y + item.height < layout.height);
  }
});

test('automatic neat ranges contain all observations while requested ranges keep exact endpoints', () => {
  const data = { x: [0, 175], series: [{ name: 'Red', color: '#ff0000', arr: [0, 215] }] }, before = JSON.stringify(data);
  const automatic = plot.draw(mockCanvas(760).canvas, data);
  assert.equal(automatic.ranges.xMax, 200); assert.equal(automatic.ranges.yMax, 250);
  assert.deepEqual(automatic.xTicks, [0, 50, 100, 150, 200]);
  assert.deepEqual(automatic.yTicks, [0, 50, 100, 150, 200, 250]);
  const requested = { xMin: 12.5, xMax: 167, yMin: -3.5, yMax: 213 };
  const manual = plot.draw(mockCanvas(760).canvas, { ...data, ranges: requested });
  assert.deepEqual(manual.ranges, requested);
  assert.equal(manual.xTicks[0], requested.xMin); assert.equal(manual.xTicks.at(-1), requested.xMax);
  assert.equal(manual.yTicks[0], requested.yMin); assert.equal(manual.yTicks.at(-1), requested.yMax);
  assert.equal(JSON.stringify(data), before);
});

test('invalid reference layout choices are rejected without clearing the prior chart', () => {
  const mock = mockCanvas(600), data = input(2); plot.draw(mock.canvas, data); const count = mock.commands.length;
  for (const settings of [{ legendPosition: 'overlap' }, { groupTitle: 12 }]) {
    assert.throws(() => plot.draw(mock.canvas, { ...data, ...settings }));
    assert.equal(mock.commands.length, count);
  }
});
