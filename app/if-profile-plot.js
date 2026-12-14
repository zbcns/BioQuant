(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.BioQuantIFPlot = api;
})(globalThis, () => {
  'use strict';

  const MAX_SERIES = 12;
  const PALETTE = ['#e5484d', '#16a34a', '#2563eb', '#d97706', '#8b5cf6', '#0891b2', '#db2777', '#0d9488', '#9333ea', '#64748b', '#a16207', '#0284c7'];
  const tableError = (row, col, message) => Error('第 ' + row + ' 行第 ' + col + ' 列：' + message);

  function delimiterFor(text) {
    let quoted = false, tabs = 0, commas = 0, touched = false;
    for (let i = 0; i < text.length; i++) {
      const char = text[i];
      if (char === '"') {
        touched = true;
        if (quoted && text[i + 1] === '"') i++;
        else quoted = !quoted;
      } else if (!quoted) {
        if (char === '\t') tabs++;
        else if (char === ',') commas++;
        if (char === '\n' || char === '\r') {
          if (touched) break;
          tabs = 0; commas = 0;
        } else if (char.trim()) touched = true;
      }
    }
    return tabs ? '\t' : commas ? ',' : null;
  }

  // Delimited cells keep their positions, including empty cells. Whitespace
  // separators form a single boundary; quoted labels can contain spaces.
  function readRows(text, delimiter) {
    const rows = [];
    let cells = [], value = '', active = false, quoted = false, closed = false;
    let line = 1, rowLine = 1, quoteLine = 1, touched = false;
    const finishCell = () => { cells.push(value.trim()); value = ''; active = false; closed = false; };
    const finishRow = () => {
      if (delimiter !== null ? touched || cells.length || active : active) finishCell();
      if (cells.length) rows.push({ line: rowLine, cells });
      cells = []; value = ''; active = false; closed = false; touched = false;
    };
    for (let i = 0; i < text.length; i++) {
      const char = text[i], newline = char === '\r' || char === '\n';
      if (quoted) {
        if (char === '"') {
          if (text[i + 1] === '"') { value += '"'; i++; }
          else { quoted = false; closed = true; }
        } else if (newline) {
          value += '\n'; if (char === '\r' && text[i + 1] === '\n') i++; line++;
        } else value += char;
        continue;
      }
      const separator = delimiter === null ? !newline && /\s/.test(char) : char === delimiter;
      if (newline) {
        finishRow(); if (char === '\r' && text[i + 1] === '\n') i++; line++; rowLine = line;
      } else if (separator) {
        if (delimiter !== null) { finishCell(); touched = true; }
        else if (active) finishCell();
      } else if (closed) {
        if (char.trim()) throw tableError(line, cells.length + 1, '引号结束后只能使用分隔符或换行');
      } else if (char === '"') {
        if (value.trim()) throw tableError(line, cells.length + 1, '文本中的双引号须用两个双引号转义，并用双引号包围整个单元格');
        value = ''; active = true; touched = true; quoted = true; quoteLine = line;
      } else {
        value += char;
        if (char.trim()) { active = true; touched = true; }
      }
    }
    if (quoted) throw tableError(quoteLine, cells.length + 1, '双引号未闭合');
    finishRow();
    return rows;
  }

  function parseTable(text) {
    if (typeof text !== 'string') throw tableError(1, 1, '请粘贴文本表格');
    text = text.replace(/^\uFEFF/, '');
    if (!text.trim()) return { x: [], series: [], xTitle: 'X' };
    const rows = readRows(text, delimiterFor(text));
    if (!rows.length) return { x: [], series: [], xTitle: 'X' };
    const width = rows[0].cells.length;
    if (width < 2) throw tableError(rows[0].line, 2, '至少需要一列 X 和一列 Y；可用 Tab、逗号或空格分隔');
    if (width - 1 > MAX_SERIES) throw tableError(rows[0].line, MAX_SERIES + 2, '最多支持 12 个 Y 系列');
    for (const row of rows) {
      if (row.cells.length !== width) throw tableError(row.line, Math.min(row.cells.length, width) + 1, '列数不一致：应为 ' + width + ' 列，实际为 ' + row.cells.length + ' 列');
      row.cells.forEach((cell, i) => { if (!cell) throw tableError(row.line, i + 1, '单元格为空；请填写数值，不会自动补零'); });
    }
    const first = rows[0].cells[0];
    // A numeric-looking malformed first token must not silently become a
    // header and cause the first measurement row to disappear.
    const header = !Number.isFinite(Number(first)) && !/^[+-]?(?:\d|\.\d)/.test(first) && !/^[+-]?(?:infinity|nan)$/i.test(first);
    if (header && rows.length === 1) throw tableError(rows[0].line + 1, 1, '表头后没有数值数据');
    const names = header ? rows[0].cells.slice(1) : Array.from({ length: width - 1 }, (_, i) => '系列 ' + (i + 1));
    const x = [], series = names.map(name => ({ name, arr: [] }));
    for (const row of rows.slice(header ? 1 : 0)) {
      const values = row.cells.map((cell, i) => {
        const value = Number(cell);
        if (!Number.isFinite(value)) throw tableError(row.line, i + 1, '“' + cell + '”不是完整的有限数值');
        return value;
      });
      x.push(values[0]); series.forEach((item, i) => item.arr.push(values[i + 1]));
    }
    return { x, series, xTitle: header ? first : 'X' };
  }

  const arrayLike = value => Array.isArray(value) || ArrayBuffer.isView(value) && typeof value.length === 'number';
  function checkedData(options) {
    if (!arrayLike(options.x) || !Array.isArray(options.series)) throw Error('绘图需要 X 数组及系列列表');
    const x = Array.from(options.x);
    if (options.series.length > MAX_SERIES) throw Error('最多绘制 12 个系列');
    x.forEach((value, i) => { if (!Number.isFinite(value)) throw Error('X 第 ' + (i + 1) + ' 项不是有限数值'); });
    const series = options.series.map((item, i) => {
      if (!item || !arrayLike(item.arr) || item.arr.length !== x.length) throw Error('系列 ' + (i + 1) + ' 的数据长度与 X 不一致');
      const arr = Array.from(item.arr);
      arr.forEach((value, j) => { if (!Number.isFinite(value)) throw Error('系列 ' + (i + 1) + ' 第 ' + (j + 1) + ' 项不是有限数值'); });
      const color = item.color ?? PALETTE[i];
      if (!/^#[0-9a-f]{6}$/i.test(color)) throw Error('系列 ' + (i + 1) + ' 颜色须为 #RRGGBB');
      return { name: String(item.name ?? '系列 ' + (i + 1)).trim() || '系列 ' + (i + 1), color, arr };
    });
    if (series.length && !x.length) throw Error('系列没有可绘制的数据');
    return { x, series };
  }

  function smooth(values, radius) {
    if (!radius) return values.slice();
    return values.map((_value, i) => {
      const first = Math.max(0, i - radius), last = Math.min(values.length - 1, i + radius), count = last - first + 1;
      let mean = 0; for (let j = first; j <= last; j++) mean += values[j] / count;
      return mean;
    });
  }
  function unit(value, min, max) {
    if (min === max) return .5;
    const range = max - min;
    if (Number.isFinite(range)) return (value - min) / range;
    const magnitude = Math.max(Math.abs(min), Math.abs(max));
    return (value / magnitude - min / magnitude) / (max / magnitude - min / magnitude);
  }
  const interpolate = (min, max, part) => min * (1 - part) + max * part;
  function tick(value) {
    if (Object.is(value, -0)) value = 0;
    const absolute = Math.abs(value);
    if (!absolute) return '0';
    return absolute >= 1e6 || absolute < .001 ? value.toExponential(2) : String(Number(value.toFixed(6)));
  }
  function wrapLabel(ctx, text, maxWidth) {
    const lines = []; let line = '';
    for (const char of Array.from(text)) {
      if (char === '\n') { lines.push(line); line = ''; continue; }
      if (line && ctx.measureText(line + char).width > maxWidth) { lines.push(line); line = char; }
      else line += char;
    }
    lines.push(line); return lines;
  }
  function legendLayout(ctx, series, left, top, width) {
    const rows = [], items = []; let cursor = 0, row = { y: top, height: 24, items: [] };
    for (const entry of series) {
      const lines = wrapLabel(ctx, entry.name, Math.max(12, width - 34));
      const itemWidth = Math.min(width, Math.max(...lines.map(line => ctx.measureText(line).width)) + 34), height = Math.max(24, lines.length * 19);
      if (cursor && cursor + itemWidth > width) { rows.push(row); row = { y: row.y + row.height + 6, height: 24, items: [] }; cursor = 0; }
      const item = { name: entry.name, color: entry.color, lines, x: left + cursor, y: row.y, width: itemWidth, height };
      items.push(item); row.items.push(item); row.height = Math.max(row.height, height); cursor += itemWidth;
    }
    if (row.items.length) rows.push(row);
    return { rows, items, bottom: rows.length ? rows[rows.length - 1].y + rows[rows.length - 1].height : top };
  }

  function titleSettings(options) {
    const settings = options.axisTitles ?? {};
    if (typeof settings !== 'object' || Array.isArray(settings)) throw Error('坐标标题位置须为设置对象');
    const result = {};
    for (const [key, initial, min, max, label] of [
      ['xAlong', 50, 0, 100, '横轴标题左右位置'], ['xGap', 34, 20, 100, '横轴标题与坐标轴间距'],
      ['yAlong', 50, 0, 100, '纵轴标题上下位置'], ['yGap', 47, 30, 120, '纵轴标题与坐标轴间距'],
    ]) {
      const value = settings[key] ?? initial;
      if (!Number.isFinite(value) || value < min || value > max) throw Error(label + '须在 ' + min + '–' + max + ' 范围内');
      result[key] = value;
    }
    return result;
  }
  function expandedRange(min, max, fallbackMin, fallbackMax) {
    if (!Number.isFinite(min) || !Number.isFinite(max)) return [fallbackMin, fallbackMax];
    if (min !== max) return [min, max];
    const delta = Math.abs(min) * .05 || .5;
    const lower = min - delta, upper = max + delta;
    return [Number.isFinite(lower) ? lower : min, Number.isFinite(upper) ? upper : max];
  }
  function rangesFrom(options, automatic) {
    const settings = options.ranges ?? {};
    if (typeof settings !== 'object' || Array.isArray(settings)) throw Error('坐标范围须为设置对象');
    const result = {};
    for (const key of ['xMin', 'xMax', 'yMin', 'yMax']) {
      const value = settings[key];
      if (value !== null && value !== undefined && !Number.isFinite(value)) throw Error((key[0] === 'x' ? '横轴' : '纵轴') + (key.endsWith('Min') ? '最小值' : '最大值') + '须为有限数值或留空自动');
      result[key] = value ?? automatic[key];
    }
    if (!(result.xMin < result.xMax)) throw Error('横轴最小值必须小于最大值');
    if (!(result.yMin < result.yMax)) throw Error('纵轴最小值必须小于最大值');
    return result;
  }

  function niceStep(min, max) {
    const raw = max / 5 - min / 5;
    if (!(raw > 0) || !Number.isFinite(raw)) return 1;
    const magnitude = 10 ** Math.floor(Math.log10(raw));
    if (!magnitude) return raw;
    const fraction = raw / magnitude;
    const chosen = fraction <= 1.5 ? 1 : fraction <= 2.25 ? 2 : fraction <= 3 ? 2.5 : fraction <= 7.5 ? 5 : 10;
    return chosen * magnitude || raw;
  }
  function automaticRange(min, max) {
    const step = niceStep(min, max), lower = Math.floor(min / step) * step, upper = Math.ceil(max / step) * step;
    return [Number.isFinite(lower) ? lower : min, Number.isFinite(upper) ? upper : max];
  }
  function axisTicks(min, max) {
    const step = niceStep(min, max), values = [min];
    const first = Math.ceil(min / step);
    for (let i = 0; i < 12; i++) {
      const value = (first + i) * step;
      if (!Number.isFinite(value) || value >= max) break;
      if (value > min && Math.abs(value - min) > Math.abs(step) * 1e-8) values.push(value);
    }
    if (values[values.length - 1] !== max) values.push(max);
    return values;
  }
  function rightLegend(ctx, series, left, top, width) {
    let y = top;
    const items = series.map(entry => {
      const lines = wrapLabel(ctx, entry.name, Math.max(12, width - 38));
      const height = Math.max(24, lines.length * 19);
      const item = { name: entry.name, color: entry.color, lines, x: left, y, width, height };
      y += height + 9; return item;
    });
    return { items, rows: items.map(item => ({ y: item.y, height: item.height })), bottom: items.length ? y - 9 : top };
  }

  function draw(canvas, options = {}) {
    if (!canvas || typeof canvas.getContext !== 'function') throw Error('缺少绘图画布');
    const { x, series: source } = checkedData(options), radius = options.smoothing ?? 0;
    if (!Number.isInteger(radius) || radius < 0 || radius > 50) throw Error('平滑半径须为 0–50 的整数');
    const style = options.style ?? 'solid';
    if (!['dot', 'solid', 'dash'].includes(style)) throw Error('不支持的曲线线型');
    const legendPosition = options.legendPosition ?? 'right';
    if (!['right', 'bottom'].includes(legendPosition)) throw Error('图例位置须为 right 或 bottom');
    if (options.groupTitle != null && typeof options.groupTitle !== 'string') throw Error('组别标题须为文本');
    const groupText = (options.groupTitle ?? '').trim();
    const titles = titleSettings(options), series = source.map(item => ({ ...item, arr: smooth(item.arr, radius) }));
    // Export at a readable figure size; a narrow app panel scales the same
    // bitmap proportionally instead of squeezing axes and legend together.
    const displayWidth = Math.max(1, Math.round(canvas.clientWidth || 760));
    const width = Math.max(600, Math.min(1600, displayWidth)), pixelRatio = 2;
    let ctx = canvas.getContext('2d'); if (!ctx) throw Error('无法创建绘图上下文');
    ctx.font = 'bold 14px Arial, sans-serif';
    let xmin = Infinity, xmax = -Infinity, ymin = 0, ymax = 0;
    for (const value of x) { xmin = Math.min(xmin, value); xmax = Math.max(xmax, value); }
    for (const item of series) for (const value of item.arr) { ymin = Math.min(ymin, value); ymax = Math.max(ymax, value); }
    [xmin, xmax] = expandedRange(xmin, xmax, 0, 1);
    if (ymin === ymax) ymax = ymin + 1;
    [xmin, xmax] = automaticRange(xmin, xmax); [ymin, ymax] = automaticRange(ymin, ymax);
    const ranges = rangesFrom(options, { xMin: xmin, xMax: xmax, yMin: ymin, yMax: ymax });
    ({ xMin: xmin, xMax: xmax, yMin: ymin, yMax: ymax } = ranges);
    const yTicks = axisTicks(ymin, ymax), xTicks = axisTicks(xmin, xmax);
    const left = Math.max(62, Math.max(...yTicks.map(value => ctx.measureText(tick(value)).width)) + 35, titles.yGap + 15);
    const legendEnabled = options.legend !== false && source.length > 0;
    const legendWidth = legendEnabled && legendPosition === 'right' ? Math.max(132, Math.min(240, width * .25)) : 0;
    const right = legendWidth ? legendWidth + 32 : 20;
    const plotWidth = width - left - right;
    ctx.font = 'bold 22px Arial, sans-serif';
    const groupLines = groupText ? wrapLabel(ctx, groupText, plotWidth) : [];
    const group = { text: groupText, lines: groupLines, x: left + plotWidth / 2, y: 10, width: plotWidth, height: groupLines.length * 27 };
    const top = groupLines.length ? 22 + group.height : 24;
    const plotHeight = Math.max(236, Math.min(360, Math.round(plotWidth * .66))), plotBottom = top + plotHeight;
    const xTitle = String(options.xTitle ?? 'X'), yTitle = String(options.yTitle ?? 'Y');
    ctx.font = 'bold 16px Arial, sans-serif';
    const xTitleWidth = Math.min(plotWidth, ctx.measureText(xTitle).width), yTitleWidth = Math.min(plotHeight, ctx.measureText(yTitle).width);
    const xTitlePosition = { x: Math.max(8 + xTitleWidth / 2, Math.min(width - 8 - xTitleWidth / 2, left + plotWidth * titles.xAlong / 100)), y: plotBottom + titles.xGap };
    const yTitlePosition = { x: Math.max(15, left - titles.yGap), y: Math.max(top + yTitleWidth / 2, Math.min(plotBottom - yTitleWidth / 2, plotBottom - plotHeight * titles.yAlong / 100)) };
    ctx.font = '16px Arial, sans-serif';
    const legendTop = legendPosition === 'right' ? top + 3 : plotBottom + titles.xGap + 34;
    const legend = !legendEnabled ? { rows: [], items: [], bottom: 0 } : legendPosition === 'right' ? rightLegend(ctx, series, left + plotWidth + 24, legendTop, legendWidth) : legendLayout(ctx, series, left, legendTop, plotWidth);
    const height = Math.ceil(Math.max(plotBottom + titles.xGap + 34, legend.bottom + 16));
    canvas.width = width * pixelRatio; canvas.height = height * pixelRatio;
    if (canvas.style) { canvas.style.width = '100%'; canvas.style.height = Math.round(height * Math.min(1, displayWidth / width)) + 'px'; }
    ctx = canvas.getContext('2d'); ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, width, height);
    const layout = { width, height, pixelRatio, displayWidth, seriesCount: source.length, legendPosition, legendRows: legend.rows.length, legendItems: legend.items, groupTitle: group, plot: { left, top, width: plotWidth, height: plotHeight }, ranges, xTicks, yTicks, axisTitles: { ...titles, x: xTitlePosition, y: yTitlePosition } };
    if (!source.length) {
      ctx.fillStyle = '#6b7280'; ctx.font = '16px Arial, sans-serif'; ctx.fillText('提取当前剖面，或粘贴 X–Y 数据后绘图。', 16, 30, width - 32);
      return layout;
    }
    const X = value => left + unit(value, xmin, xmax) * plotWidth;
    const Y = value => top + (1 - unit(value, ymin, ymax)) * plotHeight;
    // The reference style has only left and bottom axes: no outer rectangle,
    // top/right spines, or grid lines.
    ctx.strokeStyle = '#000000'; ctx.lineWidth = 2.2; ctx.setLineDash([]);
    ctx.beginPath(); ctx.moveTo(left, top); ctx.lineTo(left, plotBottom); ctx.lineTo(left + plotWidth, plotBottom); ctx.stroke();
    ctx.font = 'bold 14px Arial, sans-serif'; ctx.fillStyle = '#000000'; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    for (const value of yTicks) { const y = Y(value); ctx.beginPath(); ctx.moveTo(left, y); ctx.lineTo(left - 7, y); ctx.stroke(); ctx.fillText(tick(value), left - 11, y); }
    ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    for (const value of xTicks) { const xpos = X(value); ctx.beginPath(); ctx.moveTo(xpos, plotBottom); ctx.lineTo(xpos, plotBottom + 7); ctx.stroke(); ctx.fillText(tick(value), xpos, plotBottom + 12); }
    ctx.font = 'bold 16px Arial, sans-serif'; ctx.fillText(xTitle, xTitlePosition.x, xTitlePosition.y, plotWidth);
    ctx.save(); ctx.translate(yTitlePosition.x, yTitlePosition.y); ctx.rotate(-Math.PI / 2); ctx.textBaseline = 'middle'; ctx.fillText(yTitle, 0, 0, plotHeight); ctx.restore();
    ctx.save(); ctx.beginPath(); ctx.rect(left, top, plotWidth, plotHeight); ctx.clip();
    const dash = style === 'dot' ? [2, 3] : style === 'dash' ? [6, 4] : [];
    for (const item of series) {
      ctx.strokeStyle = item.color; ctx.lineWidth = 1.9; ctx.setLineDash(dash); ctx.beginPath();
      x.forEach((value, i) => { if (i) ctx.lineTo(X(value), Y(item.arr[i])); else ctx.moveTo(X(value), Y(item.arr[i])); });
      ctx.stroke(); ctx.setLineDash([]);
      if (options.markers || x.length === 1) { ctx.fillStyle = item.color; x.forEach((value, i) => { ctx.beginPath(); ctx.arc(X(value), Y(item.arr[i]), 2.5, 0, Math.PI * 2); ctx.fill(); }); }
    }
    ctx.restore(); ctx.font = '16px Arial, sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
    for (const item of legend.items) {
      ctx.strokeStyle = item.color; ctx.lineWidth = 1.9; ctx.beginPath(); ctx.moveTo(item.x, item.y + 9); ctx.lineTo(item.x + 20, item.y + 9); ctx.stroke();
      ctx.fillStyle = '#000000'; item.lines.forEach((line, i) => ctx.fillText(line, item.x + 28, item.y + i * 19));
    }
    if (groupText) { ctx.fillStyle = '#000000'; ctx.font = 'bold 22px Arial, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'top'; groupLines.forEach((line, i) => ctx.fillText(line, group.x, group.y + i * 27)); }
    return layout;
  }

  return { parseTable, draw };
});
