(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.BioQuantIFROIExport = api;
})(globalThis, () => {
  'use strict';

  const MAX_PIXELS = 25000000;
  const COLORS = Object.freeze({ roi: '#00e5ff', scale: '#ffd000', background: '#39d353' });

  function imageFrom(image) {
    if (!image || !Number.isInteger(image.w) || !Number.isInteger(image.h) || image.w < 1 || image.h < 1 || !Number.isSafeInteger(image.w * image.h) || image.w * image.h > MAX_PIXELS) throw Error('导出图像尺寸无效或超过 2500 万像素');
    if (!(image.rgba instanceof Uint8Array || image.rgba instanceof Uint8ClampedArray) || image.rgba.length !== image.w * image.h * 4) throw Error('导出需要同尺寸的 8 位 RGBA 原图像素');
    for (let i = 3; i < image.rgba.length; i += 4) if (image.rgba[i] !== 255) throw Error('带 ROI 的原图导出不接受透明或半透明像素');
    return image;
  }

  function lineFrom(line, image, label, required = false) {
    if (line == null) {
      if (required) throw Error('请先在合并图上画 ROI 分析线');
      return null;
    }
    const result = {};
    for (const key of ['x0', 'y0', 'x1', 'y1']) {
      const value = line[key], maximum = key[0] === 'x' ? image.w - 1 : image.h - 1;
      if (!Number.isFinite(value) || value < 0 || value > maximum) throw Error(label + '坐标须在原图像素范围内');
      result[key] = value;
    }
    if (result.x0 === result.x1 && result.y0 === result.y1) {
      if (required) throw Error('ROI 分析线长度须大于零，请重新画线');
      return null;
    }
    return result;
  }

  const intersects = (a, b) => a.x < b.x + b.width + 3 && a.x + a.width + 3 > b.x && a.y < b.y + b.height + 3 && a.y + a.height + 3 > b.y;
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

  function draw(canvas, options = {}) {
    if (!canvas || typeof canvas.getContext !== 'function') throw Error('缺少 ROI 导出画布');
    const image = imageFrom(options.image), roi = lineFrom(options.roi, image, 'ROI 分析线', true);
    const scaleLine = lineFrom(options.scaleLine, image, '标尺线');
    const backgroundRect = lineFrom(options.backgroundRect, image, '背景框');
    const knownLength = options.knownLength == null ? null : options.knownLength;
    if (knownLength !== null && (!Number.isFinite(knownLength) || knownLength <= 0)) throw Error('标尺已知长度须为大于零的有限数值，或留空');
    if (backgroundRect && (backgroundRect.x0 === backgroundRect.x1 || backgroundRect.y0 === backgroundRect.y1)) throw Error('背景框须有有效面积');
    let ctx = canvas.getContext('2d');
    if (!ctx || typeof ctx.createImageData !== 'function' || typeof ctx.putImageData !== 'function') throw Error('无法创建 ROI 图像绘制上下文');

    // A new bitmap at the source dimensions avoids screen zoom / preview
    // resampling. All annotation is added to this copy, never to image.rgba.
    canvas.width = image.w; canvas.height = image.h;
    ctx = canvas.getContext('2d');
    const bitmap = ctx.createImageData(image.w, image.h);
    bitmap.data.set(image.rgba); ctx.putImageData(bitmap, 0, 0);

    const lineWidth = Math.max(2, Math.min(image.w, image.h) / 300);
    const fontSize = Math.max(10, Math.round(Math.min(image.w, image.h) / 80));
    const markerRadius = Math.max(3, lineWidth * 1.5), labels = [], warnings = [];
    const layout = { width: image.w, height: image.h, roi, scaleLine, backgroundRect, knownLength: scaleLine ? knownLength : null, lineWidth, markerRadius, colors: { ...COLORS }, labels, warnings };

    function strokeLine(line, color, endpoints = false) {
      ctx.save(); ctx.lineCap = 'round'; ctx.setLineDash([]);
      for (const [stroke, width] of [['#000000', lineWidth + 2], [color, lineWidth]]) {
        ctx.strokeStyle = stroke; ctx.lineWidth = width; ctx.beginPath(); ctx.moveTo(line.x0, line.y0); ctx.lineTo(line.x1, line.y1); ctx.stroke();
      }
      if (endpoints) for (const [x, y] of [[line.x0, line.y0], [line.x1, line.y1]]) {
        for (const [fill, radius] of [['#000000', markerRadius + 1], [color, markerRadius]]) {
          ctx.fillStyle = fill; ctx.beginPath(); ctx.arc(x, y, radius, 0, Math.PI * 2); ctx.fill();
        }
      }
      ctx.restore();
    }

    function label(text, line, color) {
      const padding = 3; let size = fontSize;
      ctx.save();
      ctx.font = 'bold ' + size + 'px sans-serif';
      while (size > 6 && (ctx.measureText(text).width + padding * 2 > image.w || size + padding * 2 > image.h)) {
        size--; ctx.font = 'bold ' + size + 'px sans-serif';
      }
      const width = Math.ceil(ctx.measureText(text).width) + padding * 2, height = size + padding * 2;
      if (width > image.w || height > image.h) {
        warnings.push('图像太小，未绘制“' + text + '”标签'); ctx.restore(); return;
      }
      const mx = (line.x0 + line.x1) / 2, my = (line.y0 + line.y1) / 2;
      const positions = [[mx + markerRadius + 2, my - height - markerRadius - 2], [mx + markerRadius + 2, my + markerRadius + 2], [mx - width - markerRadius - 2, my - height - markerRadius - 2], [mx - width - markerRadius - 2, my + markerRadius + 2]].map(([x, y]) => ({ x: clamp(x, 0, image.w - width), y: clamp(y, 0, image.h - height), width, height }));
      const box = positions.find(candidate => labels.every(existing => !intersects(candidate, existing))) || positions[0];
      ctx.fillStyle = 'rgba(0,0,0,0.75)'; ctx.fillRect(box.x, box.y, box.width, box.height);
      ctx.fillStyle = color; ctx.textAlign = 'left'; ctx.textBaseline = 'top'; ctx.fillText(text, box.x + padding, box.y + padding);
      labels.push({ text, color, ...box }); ctx.restore();
    }

    if (backgroundRect) {
      const x = Math.min(backgroundRect.x0, backgroundRect.x1), y = Math.min(backgroundRect.y0, backgroundRect.y1), width = Math.abs(backgroundRect.x1 - backgroundRect.x0), height = Math.abs(backgroundRect.y1 - backgroundRect.y0);
      ctx.save(); ctx.strokeStyle = '#000000'; ctx.lineWidth = lineWidth + 2; ctx.setLineDash([lineWidth * 3, lineWidth * 2]); ctx.strokeRect(x, y, width, height);
      ctx.strokeStyle = COLORS.background; ctx.lineWidth = lineWidth; ctx.strokeRect(x, y, width, height); ctx.restore();
    }
    if (scaleLine) strokeLine(scaleLine, COLORS.scale);
    strokeLine(roi, COLORS.roi, true);
    label('ROI', roi, COLORS.roi);
    if (scaleLine) label(knownLength === null ? '标尺线' : String(knownLength) + ' µm', scaleLine, COLORS.scale);
    if (backgroundRect) label('背景', backgroundRect, COLORS.background);
    return layout;
  }

  return { draw };
});
