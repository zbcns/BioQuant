(function (root, factory) {
  const api = factory(typeof module === 'object' && module.exports ? require('./multiplex-core.js') : root.BioQuantMultiplex);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.BioQuantMerged = api;
})(globalThis, multiplex => {
  'use strict';

  // These are exclusive DISPLAY-COLOR regions of an already rendered RGB
  // image. They are never reconstructed fluorophore acquisition channels.
  const MAX_PIXELS = 25000000, MAX_TARGETS = 12, EPS = 1e-10;
  const WARNING = '显示颜色分类不能还原原始荧光标记；混色、串色、饱和和显示调色均可能改变分类。';

  function validateMerged(image) {
    if (!image || !Number.isInteger(image.w) || !Number.isInteger(image.h) || image.w < 1 || image.h < 1 || !Number.isSafeInteger(image.w * image.h) || image.w * image.h > MAX_PIXELS) throw Error('合并图尺寸无效或超过 2500 万像素限制');
    if (!(image.rgba instanceof Uint8Array || image.rgba instanceof Uint8ClampedArray) || image.rgba.length !== image.w * image.h * 4) throw Error('合并图需要同尺寸的 8 位 RGBA 显示像素');
    for (let i = 3; i < image.rgba.length; i += 4) if (image.rgba[i] !== 255) throw Error('颜色区域分析不接受透明或半透明像素');
    return image;
  }

  function rgbToHsv(r, g, b) {
    if (![r, g, b].every(value => Number.isFinite(value) && value >= 0 && value <= 255)) throw Error('RGB 值须在 0–255 范围内');
    const v = Math.max(r, g, b), min = Math.min(r, g, b), d = v - min;
    let h = null;
    if (d) {
      h = v === r ? 60 * ((g - b) / d) : v === g ? 60 * (2 + (b - r) / d) : 60 * (4 + (r - g) / d);
      h = (h + 360) % 360;
    }
    return { h, s: v ? d / v : 0, v };
  }

  function hueDistance(a, b) {
    const distance = Math.abs(a - b);
    return Math.min(distance, 360 - distance);
  }

  function settingsFrom(options) {
    const { toleranceDeg = 20, minSaturation = .25, minValue = 20 } = options ?? {};
    if (!Number.isFinite(toleranceDeg) || toleranceDeg < 0 || toleranceDeg > 180) throw Error('色相容差须在 0–180 度范围内');
    if (!Number.isFinite(minSaturation) || minSaturation < 0 || minSaturation > 1) throw Error('最低饱和度须在 0–1 范围内');
    if (!Number.isFinite(minValue) || minValue < 0 || minValue > 255) throw Error('最低显示亮度须在 0–255 范围内');
    return { toleranceDeg, minSaturation, minValue };
  }

  function targetsFrom(targets) {
    if (!Array.isArray(targets) || targets.length > MAX_TARGETS) throw Error('显示颜色目标须为列表，最多 12 种');
    const ids = new Set(), prepared = [];
    for (const target of targets) {
      if (!target || typeof target.id !== 'string' || !target.id.trim() || ids.has(target.id)) throw Error('颜色目标 ID 必须为非空且唯一的字符串');
      if (target.name !== undefined && typeof target.name !== 'string') throw Error('颜色目标名称须为文本');
      if (typeof target.color !== 'string' || !/^#[0-9a-f]{6}$/i.test(target.color)) throw Error('目标颜色须为 #RRGGBB');
      const color = target.color.toLowerCase(), rgb = [1, 3, 5].map(index => parseInt(color.slice(index, index + 2), 16));
      const { h } = rgbToHsv(...rgb);
      if (h === null) throw Error('灰 / 白 / 黑没有可匹配的色相，请选择有彩色目标');
      if (prepared.some(other => hueDistance(other.hue, h) < EPS)) throw Error('不同颜色目标不能使用完全相同的色相；明暗变化不能作为独立荧光标记');
      ids.add(target.id);
      prepared.push({ id: target.id, name: target.name?.trim() || target.id, color, hue: h, colorIndex: prepared.length + 1 });
    }
    return prepared;
  }

  // Index zero means unassigned. Gate boundaries are inclusive. Gray / white /
  // black remain unassigned even when the minimum saturation is set to zero.
  // Equal hue distances are resolved by target order, so no pixel is counted
  // in more than one display-color area.
  function colorIndex(r, g, b, targets, settings) {
    const max = Math.max(r, g, b), min = Math.min(r, g, b), delta = max - min;
    if (!delta || max < settings.minValue || delta / max + EPS < settings.minSaturation) return 0;
    let hue = max === r ? 60 * ((g - b) / delta) : max === g ? 60 * (2 + (b - r) / delta) : 60 * (4 + (r - g) / delta);
    hue = (hue + 360) % 360;
    let best = 0, distance = Infinity;
    for (let i = 0; i < targets.length; i++) {
      const difference = hueDistance(hue, targets[i].hue);
      if (difference <= settings.toleranceDeg + EPS && difference < distance - EPS) { best = i + 1; distance = difference; }
    }
    return best;
  }

  function colorRegions(input, targets, options = {}) {
    const image = validateMerged(input), settings = settingsFrom(options), prepared = targetsFrom(targets);
    const assignments = new Uint8Array(image.w * image.h);
    const channels = prepared.map(target => ({
      ...target, data: new Uint8Array(assignments.length), bitDepth: 8, maxValue: 255,
      source: { kind: 'display-color', sourceName: image.source?.name ?? null, color: target.color, hue: target.hue, settings: { ...settings }, method: 'HSV nearest hue, exclusive assignment', warnings: [WARNING] }
    }));
    if (channels.length) for (let p = 0, i = 0; p < assignments.length; p++, i += 4) {
      const target = colorIndex(image.rgba[i], image.rgba[i + 1], image.rgba[i + 2], prepared, settings);
      assignments[p] = target;
      if (target) channels[target - 1].data[p] = Math.max(image.rgba[i], image.rgba[i + 1], image.rgba[i + 2]);
    }
    return { w: image.w, h: image.h, channels, assignments, settings, targets: prepared.map(target => ({ ...target })), sourceKind: 'display-color', warnings: [WARNING] };
  }

  function measureColors(input, targets, roi, options = {}) {
    const image = validateMerged(input), settings = settingsFrom(options), prepared = targetsFrom(targets);
    const { exclusions = [], scale = null } = options ?? {};
    if (!multiplex || typeof multiplex.rectangle !== 'function' || typeof multiplex.regionMask !== 'function' || typeof multiplex.areaTester !== 'function') throw Error('选区计算模块尚未加载');
    if (!Array.isArray(exclusions)) throw Error('排除区须为列表');
    if (scale !== null && (!Number.isFinite(scale) || scale <= 0)) throw Error('像素尺寸须为正数');
    const region = multiplex.rectangle(roi, image.w, image.h), mask = multiplex.regionMask(region);
    const excluded = multiplex.areaTester(exclusions.map(value => multiplex.rectangle(value, image.w, image.h)));
    const counts = new Uint32Array(prepared.length), sums = new Float64Array(prepared.length), mins = new Float64Array(prepared.length).fill(Infinity), maxes = new Float64Array(prepared.length).fill(-Infinity), saturated = new Uint32Array(prepared.length);
    let pixels = 0, assigned = 0;
    for (let y = region.y; y < region.y + region.h; y++) for (let x = region.x; x < region.x + region.w; x++) {
      if (mask && !mask[(y - region.y) * region.w + x - region.x] || excluded(x, y)) continue;
      pixels++;
      const i = (y * image.w + x) * 4, target = colorIndex(image.rgba[i], image.rgba[i + 1], image.rgba[i + 2], prepared, settings);
      if (!target) continue;
      const index = target - 1, value = Math.max(image.rgba[i], image.rgba[i + 1], image.rgba[i + 2]);
      assigned++; counts[index]++; sums[index] += value; mins[index] = Math.min(mins[index], value); maxes[index] = Math.max(maxes[index], value);
      if (value === 255) saturated[index]++;
    }
    if (!pixels) throw Error('ROI 全部被排除');
    const pixelArea = scale === null ? 1 : scale ** 2;
    return prepared.map((target, i) => ({
      id: target.id, name: target.name, color: target.color, hue: target.hue, colorIndex: target.colorIndex,
      roi: region, roiShape: region.points ? 'polygon' : 'rectangle', pixels, colorPixels: counts[i], colorPercent: 100 * counts[i] / pixels,
      colorArea: counts[i] * pixelArea, areaUnit: scale === null ? 'px²' : 'µm²', scale,
      displayMean: counts[i] ? sums[i] / counts[i] : null, displayIntegrated: sums[i], displayMin: counts[i] ? mins[i] : null, displayMax: counts[i] ? maxes[i] : null,
      displaySaturatedPixels: saturated[i], displaySaturatedPercent: counts[i] ? 100 * saturated[i] / counts[i] : null,
      unassignedPixels: pixels - assigned, sourceKind: 'display-color', intensityDefinition: 'HSV V = max(R,G,B), matched display-color pixels only', settings: { ...settings }, warnings: [WARNING]
    }));
  }

  return { MAX_PIXELS, MAX_TARGETS, validateMerged, rgbToHsv, colorRegions, measureColors };
});
