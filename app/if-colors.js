(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.BioQuantIFColors = api;
})(globalThis, () => {
  'use strict';

  // Detection describes the colors visible in a rendered image. It does not
  // reconstruct acquisition channels, fluorophores, or biological markers.
  const MAX_PIXELS = 25000000, BINS = 360, RAD = Math.PI / 180, EPS = 1e-10;
  const DEFAULT_HUE_RADIUS = 20, DEFAULT_PEAK_SEPARATION = 16, CLOSE_PEAK_SEPARATION = 24, SMOOTH_RADIUS = 5;
  const SIN = Float64Array.from({length: BINS}, (_, i) => Math.sin(i * RAD));
  const COS = Float64Array.from({length: BINS}, (_, i) => Math.cos(i * RAD));
  const WARNING = '自动识别的是合并图可见颜色，不能恢复或视为原始荧光标记；混色、串色、调色和饱和会影响结果。';
  const wrap = value => ((value % BINS) + BINS) % BINS;
  const distance = (a, b) => Math.min(Math.abs(a - b), BINS - Math.abs(a - b));

  function validateImage(image) {
    if (!image || !Number.isInteger(image.w) || !Number.isInteger(image.h) || image.w < 1 || image.h < 1 || !Number.isSafeInteger(image.w * image.h) || image.w * image.h > MAX_PIXELS) throw Error('合并图尺寸无效或超过 2500 万像素限制');
    if (!(image.rgba instanceof Uint8Array || image.rgba instanceof Uint8ClampedArray) || image.rgba.length !== image.w * image.h * 4) throw Error('颜色识别需要同尺寸的 8 位 RGBA 像素');
    return image;
  }

  function settingsFrom(options) {
    const {maxColors = 6, minSaturation = .25, minValue = 20, minFraction = .005, minPixels = 3,
      hueToleranceDeg = options?.toleranceDeg ?? DEFAULT_HUE_RADIUS, minPeakSeparationDeg = DEFAULT_PEAK_SEPARATION,
      minClosePeakRelativeSupport = .03} = options ?? {};
    if (!Number.isInteger(maxColors) || maxColors < 1 || maxColors > 12) throw Error('自动颜色数须为 1–12 的整数');
    if (!Number.isFinite(minSaturation) || minSaturation < 0 || minSaturation > 1) throw Error('最低饱和度须在 0–1 范围内');
    if (!Number.isFinite(minValue) || minValue < 0 || minValue > 255) throw Error('最低显示亮度须在 0–255 范围内');
    if (!Number.isFinite(minFraction) || minFraction < 0 || minFraction > 1) throw Error('最低颜色占比须在 0–1 范围内');
    if (!Number.isInteger(minPixels) || minPixels < 1) throw Error('最低颜色像素数须为正整数');
    if (!Number.isFinite(hueToleranceDeg) || hueToleranceDeg < 1 || hueToleranceDeg > 45) throw Error('色相容差须在 1–45 度范围内');
    if (!Number.isFinite(minPeakSeparationDeg) || minPeakSeparationDeg < 1 || minPeakSeparationDeg > 90) throw Error('色相峰最小间距须在 1–90 度范围内');
    if (!Number.isFinite(minClosePeakRelativeSupport) || minClosePeakRelativeSupport < 0 || minClosePeakRelativeSupport > 1) throw Error('相近色峰相对支持像素门槛须在 0–1 范围内');
    // Keep the extraction alias in the exported metadata: callers can pass
    // these same settings to merged-core.colorRegions without silently
    // falling back to its default 20-degree classification window.
    return {maxColors, minSaturation, minValue, minFraction, minPixels, hueToleranceDeg, toleranceDeg: hueToleranceDeg, histogramBinDegrees: 1, minPeakSeparationDeg, closePeakSeparationDeg: CLOSE_PEAK_SEPARATION, minClosePeakRelativeSupport};
  }

  function pixelHue(r, g, b, settings) {
    const max = Math.max(r, g, b), min = Math.min(r, g, b), delta = max - min;
    if (!delta || max < settings.minValue || delta / max + EPS < settings.minSaturation) return null;
    const raw = max === r ? 60 * ((g - b) / delta) : max === g ? 60 * (2 + (b - r) / delta) : 60 * (4 + (r - g) / delta);
    return wrap(raw);
  }

  function smoothHistogram(histogram) {
    const smoothed = new Float64Array(BINS);
    for (let i = 0; i < BINS; i++) for (let d = -SMOOTH_RADIUS; d <= SMOOTH_RADIUS; d++) smoothed[i] += histogram[wrap(i + d)] * (SMOOTH_RADIUS + 1 - Math.abs(d));
    return smoothed;
  }

  function findPeaks(histogram, settings) {
    const smoothed = smoothHistogram(histogram), candidates = [];
    for (let i = 0; i < BINS; i++) {
      const height = smoothed[i];
      if (!height) continue;
      // Require a local maximum and genuine prominence on both sides. This
      // avoids manufacturing discrete channels from a flat rainbow gradient.
      let maximum = true, differs = false;
      for (let d = -3; d <= 3; d++) if (d) {
        if (smoothed[wrap(i + d)] > height + EPS) maximum = false;
        if (smoothed[wrap(i + d)] < height - EPS) differs = true;
      }
      if (!maximum || !differs) continue;
      let left = Infinity, right = Infinity;
      for (let d = 8; d <= 20; d++) {
        left = Math.min(left, smoothed[wrap(i - d)]);
        right = Math.min(right, smoothed[wrap(i + d)]);
      }
      if (height <= Math.max(left, right) * 1.15 + EPS) continue;
      candidates.push({hue: i, height});
    }
    // Keep stronger, separated peaks. Tie resolution is deterministic; the
    // circular distance joins red on both sides of hue zero.
    candidates.sort((a, b) => b.height - a.height || a.hue - b.hue);
    const peaks = [];
    for (const candidate of candidates) {
      if (!peaks.every(p => distance(candidate.hue, p.hue) >= settings.minPeakSeparationDeg)) continue;
      // A smaller spacing threshold must not turn one noisy, broad color into
      // several names. For nearby candidates, retain both only if the shorter
      // circular arc contains a meaningful valley below the weaker peak.
      const distinct = peaks.every(peak => {
        const separation = distance(candidate.hue, peak.hue);
        if (separation > 2 * DEFAULT_HUE_RADIUS) return true;
        const signed = wrap(candidate.hue - peak.hue), direction = signed <= 180 ? 1 : -1;
        let valley = Infinity;
        for (let step = 1; step < separation; step++) valley = Math.min(valley, smoothed[wrap(peak.hue + direction * step)]);
        return valley <= .8 * Math.min(candidate.height, peak.height) + EPS;
      });
      if (distinct) peaks.push(candidate);
    }
    return peaks;
  }

  function histogramGroups(histogram, centers, settings) {
    const groups = centers.map(c => ({hue: c.hue, pixels: 0, x: 0, y: 0}));
    for (let hue = 0; hue < BINS; hue++) {
      const count = histogram[hue];
      if (!count) continue;
      let best = -1, bestDistance = Infinity;
      for (let i = 0; i < centers.length; i++) {
        const d = distance(hue, centers[i].hue);
        if (d <= settings.hueToleranceDeg + EPS && d < bestDistance - EPS) {best = i; bestDistance = d;}
      }
      if (best >= 0) {const group = groups[best]; group.pixels += count; group.x += COS[hue] * count; group.y += SIN[hue] * count;}
    }
    for (const group of groups) if (group.pixels) {
      group.hue = wrap(Math.atan2(group.y, group.x) / RAD);
      if (group.hue > BINS - EPS) group.hue = 0;
    }
    return groups;
  }

  function hueColor(hue) {
    const chroma = 255, sector = hue / 60, secondary = chroma * (1 - Math.abs(sector % 2 - 1));
    const rgb = sector < 1 ? [chroma, secondary, 0] : sector < 2 ? [secondary, chroma, 0] : sector < 3 ? [0, chroma, secondary] : sector < 4 ? [0, secondary, chroma] : sector < 5 ? [secondary, 0, chroma] : [chroma, 0, secondary];
    return '#' + rgb.map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
  }

  function colorHue(color) {
    const rgb = [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16));
    return pixelHue(...rgb, {minValue: 0, minSaturation: 0});
  }

  function colorName(hue) {
    return hue < 15 || hue >= 345 ? '红色' : hue < 45 ? '橙色' : hue < 80 ? '黄色' : hue < 165 ? '绿色' : hue < 200 ? '青色' : hue < 265 ? '蓝色' : hue < 290 ? '紫色' : '洋红色';
  }

  function countExact(image, centers, settings) {
    const groups = centers.map(c => ({...c, pixels: 0, sumR: 0, sumG: 0, sumB: 0}));
    for (let p = 0, i = 0; p < image.w * image.h; p++, i += 4) {
      const r = image.rgba[i], g = image.rgba[i + 1], b = image.rgba[i + 2], hue = pixelHue(r, g, b, settings);
      if (hue === null) continue;
      let best = -1, bestDistance = Infinity;
      for (let j = 0; j < groups.length; j++) {
        const d = distance(hue, groups[j].hue);
        if (d <= settings.hueToleranceDeg + EPS && d < bestDistance - EPS) {best = j; bestDistance = d;}
      }
      if (best >= 0) {const group = groups[best]; group.pixels++; group.sumR += r; group.sumG += g; group.sumB += b;}
    }
    return groups;
  }

  function detectColors(input, options = {}) {
    const image = validateImage(input), settings = settingsFrom(options), histogram = new Uint32Array(BINS), totalPixels = image.w * image.h;
    let coloredPixels = 0;
    for (let p = 0, i = 0; p < totalPixels; p++, i += 4) {
      if (image.rgba[i + 3] !== 255) throw Error('自动颜色识别不接受透明或半透明像素');
      const hue = pixelHue(image.rgba[i], image.rgba[i + 1], image.rgba[i + 2], settings);
      if (hue !== null) {histogram[wrap(Math.round(hue))]++; coloredPixels++;}
    }
    const warnings = [WARNING], minimumSupport = Math.max(settings.minPixels, Math.ceil(coloredPixels * settings.minFraction));
    let groups = histogramGroups(histogram, findPeaks(histogram, settings), settings);
    groups = histogramGroups(histogram, groups, settings).filter(g => g.pixels >= minimumSupport);
    // The extra sensitivity below the former 24-degree spacing can expose tiny
    // neighboring peaks from color interpolation/compression at image edges.
    // Require their own support relative to a nearby stronger color. This is
    // only an automatic-candidate rule: manual reference colors remain usable,
    // and rare colors at larger hue distances retain the global support gate.
    groups.sort((a, b) => b.pixels - a.pixels || a.hue - b.hue);
    const supported = [];
    let suppressedCloseColors = 0;
    for (const group of groups) {
      if (supported.some(stronger => distance(group.hue, stronger.hue) < CLOSE_PEAK_SEPARATION - EPS && group.pixels + EPS < stronger.pixels * settings.minClosePeakRelativeSupport)) suppressedCloseColors++;
      else supported.push(group);
    }
    groups = supported;
    // Candidate support determines which hues survive the cap. Only then do
    // we calculate exact pixel counts against the returned #RRGGBB targets.
    groups.sort((a, b) => b.pixels - a.pixels || a.hue - b.hue);
    const candidateColors = groups.length, truncated = candidateColors > settings.maxColors;
    let selected = groups.slice(0, settings.maxColors).map(g => {
      const color = hueColor(g.hue);
      return {color, hue: colorHue(color)};
    }).sort((a, b) => a.hue - b.hue);
    selected = countExact(image, selected, settings).filter(g => g.pixels >= minimumSupport);
    // Removing a sub-threshold peak must not leave counts computed against a
    // target which is absent from the final output.
    if (selected.length && selected.length < Math.min(candidateColors, settings.maxColors)) selected = countExact(image, selected, settings);
    const detected = selected.map((g, i) => ({
      id: 'D' + (i + 1), name: colorName(g.hue), color: g.color, hue: g.hue,
      pixels: g.pixels, percent: 100 * g.pixels / totalPixels, percentOfColored: coloredPixels ? 100 * g.pixels / coloredPixels : 0,
      meanRgb: [g.sumR, g.sumG, g.sumB].map(sum => g.pixels ? sum / g.pixels : null)
    }));
    const assignedPixels = detected.reduce((sum, c) => sum + c.pixels, 0), unclassifiedPixels = coloredPixels - assignedPixels;
    if (!coloredPixels) warnings.push('未检测到达到饱和度 / 亮度门槛的有色像素；灰、白、黑不作为独立颜色。');
    else if (!detected.length) warnings.push('未检测到达到支持像素数的稳定离散色相峰；请检查弱信号、连续色相或识别门槛。');
    if (truncated) warnings.push('检测到 ' + candidateColors + ' 种稳定可见颜色，仅保留像素最多的 ' + settings.maxColors + ' 种；其余颜色不代表不存在。');
    if (suppressedCloseColors) warnings.push('较强显示颜色附近的少量或弱相近色峰未自动成项；如需检查，请增加颜色并分别从图中取色。');
    if (detected.some((a, i) => detected.slice(i + 1).some(b => distance(a.hue, b.hue) <= 2 * settings.hueToleranceDeg))) warnings.push('存在相近但有分离色峰的显示颜色，已按最近色相分别归类；请核对预览，必要时分别从图中取色。');
    if (unclassifiedPixels) warnings.push(unclassifiedPixels + ' 个有色像素未归入保留的颜色；少量、弱信号或偏离色相中心的颜色可能未被自动识别。');
    return {colors: detected, coloredPixels, unclassifiedPixels, assignedPixels, backgroundPixels: totalPixels - coloredPixels, unassignedPixels: totalPixels - assignedPixels, candidateColors, suppressedCloseColors, truncated, minimumSupport, settings, warnings};
  }

  return {detectColors};
});
