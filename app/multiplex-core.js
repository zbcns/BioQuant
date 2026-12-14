(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.BioQuantMultiplex = api;
})(globalThis, () => {
  'use strict';

  // Each channel is an independent acquisition plane. Display RGB never enters
  // these calculations. maxValue is the declared detector/effective ceiling;
  // data above that ceiling is preserved and flagged as saturated.
  function validateDataset(dataset) {
    if (!dataset || !Number.isInteger(dataset.w) || !Number.isInteger(dataset.h) || dataset.w < 1 || dataset.h < 1 || !Number.isSafeInteger(dataset.w * dataset.h)) throw Error('通道图像尺寸无效');
    if (!Array.isArray(dataset.channels) || !dataset.channels.length || dataset.channels.length > 12) throw Error('独立通道数须为 1–12');
    const ids = new Set();
    const channels = dataset.channels.map(channel => {
      if (!channel || typeof channel.id !== 'string' || !channel.id.trim() || ids.has(channel.id)) throw Error('通道 ID 必须是非空且唯一的字符串');
      ids.add(channel.id);
      const data = channel.data;
      if (!(data instanceof Uint8Array || data instanceof Uint8ClampedArray || data instanceof Uint16Array) || data.length !== dataset.w * dataset.h) throw Error('每个通道必须为同尺寸的无符号 8 / 16 位独立像素平面');
      const bitDepth = channel.bitDepth ?? (data instanceof Uint16Array ? 16 : 8);
      if (![8, 16].includes(bitDepth) || (bitDepth === 16) !== (data instanceof Uint16Array)) throw Error('通道位深与像素数据类型不一致');
      const fileMax = 2 ** bitDepth - 1, maxValue = channel.maxValue ?? fileMax;
      if (!Number.isInteger(maxValue) || maxValue < 1 || maxValue > fileMax) throw Error('通道有效饱和上限超出原位深范围');
      return { ...channel, bitDepth, fileMax, maxValue };
    });
    return { ...dataset, channels };
  }

  function channelFrom(dataset, id) {
    const channel = dataset.channels.find(candidate => candidate.id === id);
    if (!channel) throw Error('未找到独立通道：' + String(id));
    return channel;
  }

  // Regions are axis-aligned rectangles, optionally carrying a closed polygon
  // (`points`, image coordinates). A pixel belongs to a polygon when its centre
  // (x + 0.5, y + 0.5) is inside by the even-odd rule.
  function rectangle(region, width, height) {
    if (!region || !Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) throw Error('选区坐标或图像尺寸无效');
    if (region.points !== undefined && region.points !== null) {
      const raw = region.points;
      if (!Array.isArray(raw) || raw.length < 3 || raw.length > 5000 || !raw.every(p => p && Number.isFinite(p.x) && Number.isFinite(p.y))) throw Error('多边形选区至少需要 3 个有效顶点');
      const points = raw.map(p => ({ x: Math.max(0, Math.min(width, p.x)), y: Math.max(0, Math.min(height, p.y)) }));
      const xs = points.map(p => p.x), ys = points.map(p => p.y);
      const x = Math.max(0, Math.floor(Math.min(...xs))), y = Math.max(0, Math.floor(Math.min(...ys)));
      const right = Math.min(width, Math.ceil(Math.max(...xs))), bottom = Math.min(height, Math.ceil(Math.max(...ys)));
      if (right <= x || bottom <= y) throw Error('选区必须位于图像内，且至少包含一个像素');
      const result = { x, y, w: right - x, h: bottom - y, points };
      const mask = regionMask(result);
      if (!mask.some(Boolean)) throw Error('多边形选区未覆盖任何像素中心');
      return result;
    }
    if (![region.x, region.y, region.w, region.h].every(Number.isFinite)) throw Error('选区坐标或图像尺寸无效');
    const x = Math.max(0, Math.floor(Math.min(region.x, region.x + region.w))), y = Math.max(0, Math.floor(Math.min(region.y, region.y + region.h)));
    const right = Math.min(width, Math.ceil(Math.max(region.x, region.x + region.w))), bottom = Math.min(height, Math.ceil(Math.max(region.y, region.y + region.h)));
    if (right <= x || bottom <= y) throw Error('选区必须位于图像内，且至少包含一个像素');
    return { x, y, w: right - x, h: bottom - y };
  }

  // Scan-line rasterisation of a polygon region into a bounding-box mask.
  function regionMask(region) {
    if (!region.points) return null;
    const { x: ox, y: oy, w, h, points } = region, mask = new Uint8Array(w * h), crossings = [];
    for (let row = 0; row < h; row++) {
      const yc = oy + row + 0.5;
      crossings.length = 0;
      for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
        const a = points[i], b = points[j];
        if ((a.y <= yc) !== (b.y <= yc)) crossings.push(a.x + (yc - a.y) * (b.x - a.x) / (b.y - a.y));
      }
      crossings.sort((p, q) => p - q);
      for (let k = 0; k + 1 < crossings.length; k += 2) {
        const from = Math.max(0, Math.ceil(crossings[k] - 0.5 - ox)), to = Math.min(w - 1, Math.ceil(crossings[k + 1] - 0.5 - ox) - 1);
        for (let col = from; col <= to; col++) mask[row * w + col] = 1;
      }
    }
    return mask;
  }

  function regionsFrom(regions, dataset) {
    if (!Array.isArray(regions)) throw Error('选区列表无效');
    return regions.map(region => rectangle(region, dataset.w, dataset.h));
  }

  // Returns (x, y) => true when the pixel lies inside any of the regions.
  function areaTester(regions) {
    const items = regions.map(region => ({ region, mask: regionMask(region) }));
    if (!items.length) return () => false;
    return (x, y) => items.some(({ region: r, mask }) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h && (!mask || mask[(y - r.y) * r.w + x - r.x] === 1));
  }

  function inside(region, mask, x, y) { return !mask || mask[(y - region.y) * region.w + x - region.x] === 1; }

  function intensity(value, channel, label) {
    if (!Number.isFinite(value) || value < 0 || value > channel.fileMax) throw Error((label || '强度参数') + ' 须在 0–' + channel.fileMax + ' 范围内');
    return value;
  }

  function scaleFrom(scale) {
    if (scale !== null && (!Number.isFinite(scale) || scale <= 0)) throw Error('像素尺寸必须为正数');
    return scale;
  }

  function mapValue(map, id, fallback = 0) {
    if (map instanceof Map) return map.has(id) ? map.get(id) : fallback;
    if (!map || typeof map !== 'object' || Array.isArray(map)) throw Error('通道参数必须按通道 ID 提供');
    return Object.hasOwn(map, id) ? map[id] : fallback;
  }

  function selectedChannels(dataset, ids, maximum = 12) {
    if (!Array.isArray(ids) || ids.length > maximum || new Set(ids).size !== ids.length) throw Error('选择的通道不能为空、重复或超出数量限制');
    return ids.map(id => channelFrom(dataset, id));
  }

  function sdFrom(m2, n) { return n > 1 ? Math.sqrt(Math.max(0, m2) / (n - 1)) : null; }

  function backgroundStats(input, channelId, regions, exclusions = []) {
    const dataset = validateDataset(input), channel = channelFrom(dataset, channelId);
    const selected = regionsFrom(regions, dataset), excluded = areaTester(regionsFrom(exclusions, dataset));
    if (!selected.length) throw Error('请先添加背景区');
    const seen = new Uint8Array(dataset.w * dataset.h);
    let n = 0, sum = 0, mean = 0, m2 = 0, min = Infinity, max = -Infinity, saturatedPixels = 0;
    for (const region of selected) {
      const mask = regionMask(region);
      for (let y = region.y; y < region.y + region.h; y++) for (let x = region.x; x < region.x + region.w; x++) {
        const index = y * dataset.w + x;
        if (seen[index] || !inside(region, mask, x, y) || excluded(x, y)) continue;
        seen[index] = 1;
        const value = channel.data[index], delta = value - mean;
        n++; sum += value; mean += delta / n; m2 += delta * (value - mean);
        min = Math.min(min, value); max = Math.max(max, value);
        if (value >= channel.maxValue) saturatedPixels++;
      }
    }
    if (!n) throw Error('背景区全部被排除');
    return { channelId, bitDepth: channel.bitDepth, nativeMax: channel.maxValue, pixels: n, mean: sum / n, sd: sdFrom(m2, n), min, max, saturatedPixels, saturatedPercent: 100 * saturatedPixels / n };
  }

  function measure(input, channelId, roi, options = {}) {
    const dataset = validateDataset(input), channel = channelFrom(dataset, channelId), region = rectangle(roi, dataset.w, dataset.h), mask = regionMask(region);
    const { background = 0, minThr = 0, maxThr = channel.maxValue, positiveThreshold = 0, scale = null, exclusions = [], thresholdSource = 'raw', onPositive } = options;
    intensity(background, channel, '背景'); intensity(minThr, channel, '阈值下限'); intensity(maxThr, channel, '阈值上限'); intensity(positiveThreshold, channel, '阳性阈值'); scaleFrom(scale);
    if (minThr > maxThr || !['raw', 'corrected'].includes(thresholdSource)) throw Error('阈值范围或强度来源无效');
    if (onPositive !== undefined && typeof onPositive !== 'function') throw Error('掩膜回调无效');
    const excluded = areaTester(regionsFrom(exclusions, dataset));
    let n = 0, sum = 0, min = Infinity, max = -Infinity, mean = 0, m2 = 0, zero = 0, saturated = 0, positive = 0, clipped = 0;
    let selected = 0, selectedSum = 0, selectedMin = Infinity, selectedMax = -Infinity;
    for (let y = region.y; y < region.y + region.h; y++) for (let x = region.x; x < region.x + region.w; x++) {
      if (!inside(region, mask, x, y) || excluded(x, y)) continue;
      const index = y * dataset.w + x, value = channel.data[index], corrected = value - background, source = thresholdSource === 'corrected' ? corrected : value;
      n++; sum += value;
      const delta = value - mean; mean += delta / n; m2 += delta * (value - mean);
      min = Math.min(min, value); max = Math.max(max, value);
      if (value === 0) zero++;
      if (value >= channel.maxValue) saturated++;
      if (corrected > positiveThreshold) positive++;
      clipped += Math.max(0, corrected);
      if (source >= minThr && source <= maxThr) {
        selected++; selectedSum += source; selectedMin = Math.min(selectedMin, source); selectedMax = Math.max(selectedMax, source);
        onPositive?.(index);
      }
    }
    if (!n) throw Error('ROI 全部被排除');
    const pixelArea = scale === null ? 1 : scale * scale;
    return { channelId, bitDepth: channel.bitDepth, nativeMax: channel.maxValue, roi: region, roiShape: region.points ? 'polygon' : 'rectangle', pixels: n, mean: sum / n, min, max, sd: sdFrom(m2, n), zeroPercent: 100 * zero / n, integrated: sum, intDen: sum * pixelArea, background, correctedMean: sum / n - background, ctcf: sum - n * background, clippedIntegrated: clipped, threshold: positiveThreshold, positiveThreshold, positivePixels: positive, positivePercent: 100 * positive / n, saturatedPixels: saturated, saturatedPercent: 100 * saturated / n, area: scale === null ? null : n * pixelArea, positiveArea: scale === null ? null : positive * pixelArea, minThr, maxThr, thresholdSource, thresholdPixels: selected, thresholdArea: selected * pixelArea, thresholdAreaUnit: scale === null ? 'px²' : 'µm²', thresholdMean: selected ? selectedSum / selected : null, thresholdMin: selected ? selectedMin : null, thresholdMax: selected ? selectedMax : null, thresholdRawIntDen: selectedSum, thresholdIntDen: selectedSum * pixelArea, thresholdPercent: 100 * selected / n };
  }

  function colocalization(input, channelAId, channelBId, roi, options = {}) {
    const dataset = validateDataset(input), channelA = channelFrom(dataset, channelAId), channelB = channelFrom(dataset, channelBId);
    if (channelAId === channelBId) throw Error('共定位需选择两个不同的独立通道');
    const { backgroundA = 0, backgroundB = 0, thresholdA = 0, thresholdB = 0, exclusions = [] } = options;
    intensity(backgroundA, channelA, 'A 背景'); intensity(backgroundB, channelB, 'B 背景'); intensity(thresholdA, channelA, 'A 阳性阈值'); intensity(thresholdB, channelB, 'B 阳性阈值');
    const region = rectangle(roi, dataset.w, dataset.h), mask = regionMask(region), excluded = areaTester(regionsFrom(exclusions, dataset));
    let n = 0, meanA = 0, meanB = 0, m2A = 0, m2B = 0, covariance = 0, sumA = 0, sumB = 0, sharedA = 0, sharedB = 0;
    let positivePixelsA = 0, positivePixelsB = 0, overlapPixels = 0, saturatedA = 0, saturatedB = 0;
    for (let y = region.y; y < region.y + region.h; y++) for (let x = region.x; x < region.x + region.w; x++) {
      if (!inside(region, mask, x, y) || excluded(x, y)) continue;
      const index = y * dataset.w + x, rawA = channelA.data[index], rawB = channelB.data[index], a = rawA - backgroundA, b = rawB - backgroundB;
      n++;
      const da = a - meanA, db = b - meanB; meanA += da / n; meanB += db / n;
      m2A += da * (a - meanA); m2B += db * (b - meanB); covariance += da * (b - meanB);
      const positiveA = a > thresholdA, positiveB = b > thresholdB;
      if (positiveA) { positivePixelsA++; sumA += Math.max(0, a); }
      if (positiveB) { positivePixelsB++; sumB += Math.max(0, b); }
      if (positiveA && positiveB) { overlapPixels++; sharedA += Math.max(0, a); sharedB += Math.max(0, b); }
      if (rawA >= channelA.maxValue) saturatedA++;
      if (rawB >= channelB.maxValue) saturatedB++;
    }
    if (!n) throw Error('ROI 全部被排除');
    return { channelAId, channelBId, pixels: n, pearsonR: m2A > 0 && m2B > 0 ? Math.max(-1, Math.min(1, covariance / Math.sqrt(m2A * m2B))) : null, tM1: sumA ? sharedA / sumA : null, tM2: sumB ? sharedB / sumB : null, positivePixelsA, positivePixelsB, positivePercentA: 100 * positivePixelsA / n, positivePercentB: 100 * positivePixelsB / n, overlapPixels, overlapPercent: 100 * overlapPixels / n, saturatedPercentA: 100 * saturatedA / n, saturatedPercentB: 100 * saturatedB / n, backgroundA, backgroundB, thresholdA, thresholdB };
  }

  function combination(input, channelIds, roi, options = {}) {
    const dataset = validateDataset(input), channels = selectedChannels(dataset, channelIds);
    if (!channels.length) throw Error('组合阳性分析至少选择一个通道');
    const { backgrounds = {}, thresholds = {}, exclusions = [], scale = null } = options;
    scaleFrom(scale);
    const parameters = channels.map(channel => ({ channel, background: intensity(mapValue(backgrounds, channel.id), channel, '背景'), threshold: intensity(mapValue(thresholds, channel.id), channel, '阳性阈值') }));
    const region = rectangle(roi, dataset.w, dataset.h), mask = regionMask(region), excluded = areaTester(regionsFrom(exclusions, dataset));
    let pixels = 0, positivePixels = 0;
    for (let y = region.y; y < region.y + region.h; y++) for (let x = region.x; x < region.x + region.w; x++) {
      if (!inside(region, mask, x, y) || excluded(x, y)) continue;
      pixels++;
      const index = y * dataset.w + x;
      if (parameters.every(({ channel, background, threshold }) => channel.data[index] - background > threshold)) positivePixels++;
    }
    if (!pixels) throw Error('ROI 全部被排除');
    const pixelArea = scale === null ? 1 : scale * scale;
    return { channelIds: channelIds.slice(), roi: region, pixels, positivePixels, positivePercent: 100 * positivePixels / pixels, area: pixels * pixelArea, positiveArea: positivePixels * pixelArea, areaUnit: scale === null ? 'px²' : 'µm²', backgrounds: Object.fromEntries(parameters.map(p => [p.channel.id, p.background])), thresholds: Object.fromEntries(parameters.map(p => [p.channel.id, p.threshold])) };
  }

  // Minimal binary heap ordered by (priority asc, insertion order asc).
  function makeHeap() {
    const pri = [], ord = [], val = [];
    let counter = 0;
    const less = (i, j) => pri[i] < pri[j] || (pri[i] === pri[j] && ord[i] < ord[j]);
    const swap = (i, j) => { [pri[i], pri[j]] = [pri[j], pri[i]]; [ord[i], ord[j]] = [ord[j], ord[i]]; [val[i], val[j]] = [val[j], val[i]]; };
    return {
      get size() { return pri.length; },
      push(priority, value) {
        pri.push(priority); ord.push(counter++); val.push(value);
        let i = pri.length - 1;
        while (i > 0) { const p = (i - 1) >> 1; if (!less(i, p)) break; swap(i, p); i = p; }
      },
      pop() {
        const top = { priority: pri[0], value: val[0] }, last = pri.length - 1;
        swap(0, last); pri.pop(); ord.pop(); val.pop();
        let i = 0;
        for (;;) {
          const l = 2 * i + 1, r = l + 1;
          let m = i;
          if (l < pri.length && less(l, m)) m = l;
          if (r < pri.length && less(r, m)) m = r;
          if (m === i) break;
          swap(i, m); i = m;
        }
        return top;
      }
    };
  }

  // Exact Euclidean distance transform (Felzenszwalb & Huttenlocher 2012) of a
  // binary foreground: distance from each foreground pixel to the nearest
  // background pixel. Pixels outside the array are not treated as background.
  function distanceTransform(foreground, w, h) {
    const INF = 1e20, f = new Float64Array(Math.max(w, h)), d = new Float64Array(Math.max(w, h)), v = new Int32Array(Math.max(w, h)), z = new Float64Array(Math.max(w, h) + 1);
    const grid = new Float64Array(w * h);
    for (let i = 0; i < grid.length; i++) grid[i] = foreground[i] ? INF : 0;
    const pass = (n, get, set) => {
      for (let q = 0; q < n; q++) f[q] = get(q);
      let k = 0; v[0] = 0; z[0] = -INF; z[1] = INF;
      for (let q = 1; q < n; q++) {
        let s;
        for (;;) {
          const p = v[k];
          s = ((f[q] + q * q) - (f[p] + p * p)) / (2 * q - 2 * p);
          if (s <= z[k] && k > 0) k--; else break;
        }
        if (s <= z[k]) { v[0] = q; z[0] = -INF; z[1] = INF; k = 0; continue; }
        k++; v[k] = q; z[k] = s; z[k + 1] = INF;
      }
      k = 0;
      for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; const p = v[k]; d[q] = (q - p) * (q - p) + f[p]; }
      for (let q = 0; q < n; q++) set(q, d[q]);
    };
    for (let x = 0; x < w; x++) pass(h, y => grid[y * w + x], (y, value) => { grid[y * w + x] = value; });
    for (let y = 0; y < h; y++) pass(w, x => grid[y * w + x], (x, value) => { grid[y * w + x] = value; });
    const cap = (w + h) * (w + h);
    for (let i = 0; i < grid.length; i++) grid[i] = Math.sqrt(Math.min(grid[i], cap));
    return grid;
  }

  // Marker-controlled watershed on the inverted distance map, restricted to each
  // connected component. Seeds are distance-map local maxima, accepted greedily
  // from the highest distance, with a minimum spacing (`seedDistance`) between
  // seeds of the same component (analogous to peak_local_max(min_distance)).
  function watershedSplit(foreground, components, componentCount, w, h, seedDistance) {
    const dist = distanceTransform(foreground, w, h), candidates = [];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!foreground[i]) continue;
      let peak = true;
      for (let dy = -1; dy <= 1 && peak; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const j = ny * w + nx;
        if (foreground[j] && dist[j] > dist[i]) { peak = false; break; }
      }
      if (peak) candidates.push(i);
    }
    candidates.sort((a, b) => dist[b] - dist[a] || a - b);
    const seedsByComponent = Array.from({ length: componentCount + 1 }, () => []), labels = new Int32Array(w * h), heap = makeHeap();
    let label = 0;
    for (const i of candidates) {
      const c = components[i], x = i % w, y = (i - x) / w, accepted = seedsByComponent[c];
      if (accepted.some(([sx, sy]) => Math.hypot(sx - x, sy - y) < seedDistance)) continue;
      accepted.push([x, y]);
      labels[i] = ++label;
      heap.push(-dist[i], i);
    }
    const seedCount = new Int32Array(componentCount + 1);
    for (let c = 1; c <= componentCount; c++) seedCount[c] = seedsByComponent[c].length;
    while (heap.size) {
      const { value: i } = heap.pop(), x = i % w, y = (i - x) / w, own = labels[i];
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const j = ny * w + nx;
        if (!foreground[j] || labels[j] || components[j] !== components[i]) continue;
        labels[j] = own;
        heap.push(-dist[j], j);
      }
    }
    return { labels, count: label, seedCount };
  }

  const COMPARTMENTS = ['nucleus', 'cytoplasm', 'cell'];

  function countNuclei(input, nuclearId, roi, options = {}) {
    const dataset = validateDataset(input), nuclear = channelFrom(dataset, nuclearId);
    const { nuclearThreshold = 0, minArea = 1, maxArea = dataset.w * dataset.h, excludeEdge = true, exclusions = [], markerIds = [], backgrounds = {}, thresholds = {}, compartments = {}, split = false, seedDistance = 6, expansion = 0 } = options;
    intensity(nuclearThreshold, nuclear, '核阈值');
    if (!Number.isInteger(minArea) || !Number.isInteger(maxArea) || minArea < 1 || maxArea < minArea || typeof excludeEdge !== 'boolean') throw Error('核对象面积或触边条件无效');
    if (typeof split !== 'boolean' || !Number.isFinite(seedDistance) || seedDistance < 1 || seedDistance > 500) throw Error('粘连核拆分参数无效：种子最小间距须为 1–500 px');
    if (!Number.isFinite(expansion) || expansion < 0 || expansion > 200) throw Error('核周扩展距离须为 0–200 px');
    const markers = selectedChannels(dataset, markerIds, 8);
    if (markerIds.includes(nuclearId)) throw Error('核分割通道不能同时作为表型标记通道');
    const parameters = markers.map(channel => {
      const compartment = mapValue(compartments, channel.id, 'nucleus');
      if (!COMPARTMENTS.includes(compartment)) throw Error('判定区室须为 nucleus / cytoplasm / cell');
      if (compartment !== 'nucleus' && expansion <= 0) throw Error('胞质环 / 全细胞判定需要大于 0 的核周扩展距离');
      return { channel, compartment, background: intensity(mapValue(backgrounds, channel.id), channel, '背景'), threshold: intensity(mapValue(thresholds, channel.id), channel, '阳性阈值') };
    });
    const region = rectangle(roi, dataset.w, dataset.h), mask = regionMask(region), excluded = areaTester(regionsFrom(exclusions, dataset));
    const W = region.w, H = region.h, N = W * H, inRoi = new Uint8Array(N), valid = new Uint8Array(N), foreground = new Uint8Array(N);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x, ix = x + region.x, iy = y + region.y;
      if (!inside(region, mask, ix, iy)) continue;
      inRoi[i] = 1;
      if (excluded(ix, iy)) continue;
      valid[i] = 1;
      if (nuclear.data[iy * dataset.w + ix] > nuclearThreshold) foreground[i] = 1;
    }
    // 8-connected components of the thresholded nuclear mask.
    const components = new Int32Array(N), stack = [];
    let componentCount = 0;
    for (let start = 0; start < N; start++) {
      if (!foreground[start] || components[start]) continue;
      components[start] = ++componentCount; stack.push(start);
      while (stack.length) {
        const i = stack.pop(), x = i % W, y = (i - x) / W;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx, ny = y + dy;
          if ((!dx && !dy) || nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
          const j = ny * W + nx;
          if (foreground[j] && !components[j]) { components[j] = componentCount; stack.push(j); }
        }
      }
    }
    let labels = components, labelCount = componentCount, seedCount = null;
    if (split && componentCount) ({ labels, count: labelCount, seedCount } = watershedSplit(foreground, components, componentCount, W, H, seedDistance));
    // Geometric cell expansion: each non-nuclear valid pixel within `expansion`
    // px of a nucleus is assigned to the nearest nucleus (vector-propagated
    // Euclidean distance), never crossing another nucleus.
    let cellLabels = null;
    if (expansion > 0 && labelCount) {
      cellLabels = Int32Array.from(labels);
      const best = new Float64Array(N).fill(Infinity), srcX = new Int32Array(N), srcY = new Int32Array(N), heap = makeHeap();
      for (let i = 0; i < N; i++) if (labels[i]) { best[i] = 0; srcX[i] = i % W; srcY[i] = (i - i % W) / W; heap.push(0, i); }
      while (heap.size) {
        const { priority, value: i } = heap.pop();
        if (priority > best[i]) continue;
        const x = i % W, y = (i - x) / W;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx, ny = y + dy;
          if ((!dx && !dy) || nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
          const j = ny * W + nx;
          if (!valid[j] || labels[j]) continue;
          const d = Math.hypot(nx - srcX[i], ny - srcY[i]);
          if (d > expansion || d >= best[j]) continue;
          best[j] = d; srcX[j] = srcX[i]; srcY[j] = srcY[i]; cellLabels[j] = cellLabels[i];
          heap.push(d, j);
        }
      }
    }
    // Per-label accumulation.
    const L = labelCount + 1, M = markers.length;
    const area = new Float64Array(L), sumX = new Float64Array(L), sumY = new Float64Array(L), nuclearSum = new Float64Array(L), edge = new Uint8Array(L), component = new Int32Array(L), firstSeen = new Float64Array(L).fill(Infinity);
    const nucleusSums = new Float64Array(L * M), cytoplasmSums = new Float64Array(L * M), cytoplasmArea = new Float64Array(L);
    for (let i = 0; i < N; i++) {
      const x = i % W, y = (i - x) / W, index = (y + region.y) * dataset.w + x + region.x, lab = labels[i];
      if (lab) {
        area[lab]++; sumX[lab] += x + region.x; sumY[lab] += y + region.y; nuclearSum[lab] += nuclear.data[index]; component[lab] = components[i];
        if (i < firstSeen[lab]) firstSeen[lab] = i;
        for (let m = 0; m < M; m++) nucleusSums[lab * M + m] += markers[m].data[index];
        if (!edge[lab]) for (let dy = -1; dy <= 1 && !edge[lab]; dy++) for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx, ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= W || ny >= H || !inRoi[ny * W + nx]) { edge[lab] = 1; break; }
        }
      } else if (cellLabels && cellLabels[i]) {
        const owner = cellLabels[i];
        cytoplasmArea[owner]++;
        for (let m = 0; m < M; m++) cytoplasmSums[owner * M + m] += markers[m].data[index];
      }
    }
    const patterns = Array.from({ length: 2 ** M }, (_, number) => {
      const pattern = M ? number.toString(2).padStart(M, '0') : '';
      return { pattern, positiveIds: markerIds.filter((id, i) => pattern[i] === '1'), count: 0, percent: null };
    });
    const order = Array.from({ length: labelCount }, (_, i) => i + 1).sort((a, b) => firstSeen[a] - firstSeen[b]);
    const objects = [], rejected = { area: 0, edge: 0 };
    for (const lab of order) {
      const a = area[lab];
      if (!a) continue;
      if (a < minArea || a > maxArea) { rejected.area++; continue; }
      if (excludeEdge && edge[lab]) { rejected.edge++; continue; }
      const cyto = cytoplasmArea[lab];
      const signals = Object.fromEntries(parameters.map(({ channel, background, threshold, compartment }, m) => {
        const nucleusSum = nucleusSums[lab * M + m], cytoSum = cytoplasmSums[lab * M + m], cellSum = nucleusSum + cytoSum, cellArea = a + cyto;
        const pick = compartment === 'nucleus' ? [nucleusSum, a] : compartment === 'cytoplasm' ? [cytoSum, cyto] : [cellSum, cellArea];
        const mean = pick[1] ? pick[0] / pick[1] : null, correctedMean = mean === null ? null : mean - background;
        return [channel.id, {
          compartment, mean, correctedMean, integrated: pick[0], ctcf: pick[1] ? pick[0] - pick[1] * background : null, positive: correctedMean !== null && correctedMean > threshold,
          nucleusMean: nucleusSum / a, nucleusCorrectedMean: nucleusSum / a - background,
          cytoplasmMean: cellLabels ? (cyto ? cytoSum / cyto : null) : null, cytoplasmCorrectedMean: cellLabels && cyto ? cytoSum / cyto - background : null,
          cellMean: cellLabels ? cellSum / cellArea : null, cellCorrectedMean: cellLabels ? cellSum / cellArea - background : null
        }];
      }));
      const positiveIds = markerIds.filter(id => signals[id].positive), pattern = markerIds.map(id => signals[id].positive ? '1' : '0').join('');
      patterns[pattern ? parseInt(pattern, 2) : 0].count++;
      const object = { x: sumX[lab] / a, y: sumY[lab] / a, area: a, nuclearMean: nuclearSum[lab] / a, signals, positiveIds, pattern };
      if (split) object.split = seedCount[component[lab]] > 1;
      if (cellLabels) { object.cytoplasmArea = cyto; object.cellArea = a + cyto; }
      Object.defineProperty(object, 'label', { value: lab, enumerable: false });
      objects.push(object);
    }
    const total = objects.length;
    for (const pattern of patterns) pattern.percent = total ? 100 * pattern.count / total : null;
    const result = { nuclearId, markerIds: markerIds.slice(), objects, total, patterns, nuclearThreshold, minArea, maxArea, excludeEdge, split, seedDistance, expansion, compartments: Object.fromEntries(parameters.map(p => [p.channel.id, p.compartment])), thresholds: Object.fromEntries(parameters.map(p => [p.channel.id, p.threshold])), backgrounds: Object.fromEntries(parameters.map(p => [p.channel.id, p.background])), rejected, componentCount };
    // Label images for drawing outlines; non-enumerable so snapshots stay small.
    Object.defineProperty(result, 'labelImage', { value: { x: region.x, y: region.y, w: W, h: H, nucleus: labels, cell: cellLabels }, enumerable: false });
    return result;
  }

  function otsuThreshold(input, channelId, rois, options = {}) {
    const dataset = validateDataset(input), channel = channelFrom(dataset, channelId), selected = regionsFrom(rois, dataset), excluded = areaTester(regionsFrom(options.exclusions ?? [], dataset));
    if (!selected.length) throw Error('请先选择 ROI');
    const histogram = new Uint32Array(channel.fileMax + 1), seen = new Uint8Array(dataset.w * dataset.h);
    let total = 0, sum = 0;
    for (const region of selected) {
      const mask = regionMask(region);
      for (let y = region.y; y < region.y + region.h; y++) for (let x = region.x; x < region.x + region.w; x++) {
        const index = y * dataset.w + x;
        if (seen[index] || !inside(region, mask, x, y) || excluded(x, y)) continue;
        seen[index] = 1;
        const value = channel.data[index]; histogram[value]++; total++; sum += value;
      }
    }
    let left = 0, leftSum = 0, best = 0, threshold = null;
    for (let value = 0; value < histogram.length - 1; value++) {
      left += histogram[value]; leftSum += value * histogram[value];
      if (!left || left === total) continue;
      const right = total - left, score = left * right * (leftSum / left - (sum - leftSum) / right) ** 2;
      if (score > best) { best = score; threshold = value; }
    }
    if (threshold === null) throw Error('所选通道没有足够强度差异，无法估算 Otsu 阈值');
    return threshold;
  }

  // Positive-threshold suggestions on the background-corrected scale (I − b > T).
  // 'bgsd': T = k × SD(background pixels), i.e. raw cut-off = mean_bg + k·SD.
  // 'otsu': T = Otsu(raw ROI histogram) − b, clipped at 0.
  function suggestThreshold(input, channelId, method, options = {}) {
    const dataset = validateDataset(input), channel = channelFrom(dataset, channelId);
    const { rois = [], backgrounds = [], exclusions = [], background = 0, k = 3 } = options;
    intensity(background, channel, '背景');
    if (method === 'bgsd') {
      if (!Number.isFinite(k) || k < 0 || k > 20) throw Error('k 须为 0–20');
      const stats = backgroundStats(dataset, channelId, backgrounds, exclusions);
      if (stats.sd === null) throw Error('背景区像素不足，无法计算 SD');
      // Raw cut-off mean_bg + k·SD expressed on the corrected scale actually used
      // by the channel (I − b), so manual / no background modes stay consistent.
      const rawCutoff = stats.mean + k * stats.sd;
      return { method, k, value: Math.min(channel.fileMax, Math.max(0, rawCutoff - background)), backgroundMean: stats.mean, backgroundSd: stats.sd, backgroundPixels: stats.pixels, rawCutoff, background };
    }
    if (method === 'otsu') {
      const raw = otsuThreshold(dataset, channelId, rois, { exclusions });
      return { method, raw, value: Math.max(0, raw - background), background };
    }
    throw Error('未知阈值估算方法');
  }

  // ---------- Statistics on biological-sample means ----------
  function logGamma(x) {
    const c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
    let y = x, tmp = x + 5.5; tmp -= (x + 0.5) * Math.log(tmp);
    let ser = 1.000000000190015;
    for (const value of c) ser += value / ++y;
    return -tmp + Math.log(2.5066282746310005 * ser / x);
  }
  function betaContinuedFraction(a, b, x) {
    const MAXIT = 300, EPS = 3e-16, FPMIN = 1e-300;
    let qab = a + b, qap = a + 1, qam = a - 1, c = 1, d = 1 - qab * x / qap;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    d = 1 / d; let h = d;
    for (let m = 1; m <= MAXIT; m++) {
      const m2 = 2 * m;
      let aa = m * (b - m) * x / ((qam + m2) * (a + m2));
      d = 1 + aa * d; if (Math.abs(d) < FPMIN) d = FPMIN; c = 1 + aa / c; if (Math.abs(c) < FPMIN) c = FPMIN; d = 1 / d; h *= d * c;
      aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2));
      d = 1 + aa * d; if (Math.abs(d) < FPMIN) d = FPMIN; c = 1 + aa / c; if (Math.abs(c) < FPMIN) c = FPMIN; d = 1 / d;
      const del = d * c; h *= del;
      if (Math.abs(del - 1) < EPS) break;
    }
    return h;
  }
  // Regularized incomplete beta I_x(a, b).
  function incompleteBeta(x, a, b) {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    const front = Math.exp(logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x));
    return x < (a + 1) / (a + b + 2) ? front * betaContinuedFraction(a, b, x) / a : 1 - front * betaContinuedFraction(b, a, 1 - x) / b;
  }
  function tTwoSidedP(t, df) { return Math.min(1, incompleteBeta(df / (df + t * t), df / 2, 0.5)); }
  function fUpperP(F, df1, df2) { return F <= 0 ? 1 : Math.min(1, incompleteBeta(df2 / (df2 + df1 * F), df2 / 2, df1 / 2)); }
  function describe(values) {
    if (!Array.isArray(values) || !values.every(Number.isFinite)) throw Error('检验数据须为有限数值');
    const n = values.length, mean = values.reduce((a, b) => a + b, 0) / n, variance = n > 1 ? values.reduce((a, b) => a + (b - mean) ** 2, 0) / (n - 1) : null;
    return { n, mean, variance };
  }
  // Welch (1947) unequal-variance t test, two-sided.
  function welchTest(a, b) {
    const A = describe(a), B = describe(b);
    if (A.n < 2 || B.n < 2) return { test: 'Welch t', t: null, df: null, p: null, note: '每组至少需要 2 个生物学样本' };
    const va = A.variance / A.n, vb = B.variance / B.n, se2 = va + vb;
    if (!(se2 > 0)) return { test: 'Welch t', t: null, df: null, p: null, note: '两组均无变异，检验无定义' };
    const t = (A.mean - B.mean) / Math.sqrt(se2), df = se2 * se2 / ((va * va) / (A.n - 1) + (vb * vb) / (B.n - 1));
    return { test: 'Welch t', t, df, p: tTwoSidedP(t, df), meanDifference: A.mean - B.mean, note: '' };
  }
  // Welch (1951) heteroscedastic one-way ANOVA.
  function welchAnova(groups) {
    const stats = groups.map(describe);
    if (stats.length < 3) throw Error('Welch ANOVA 至少需要 3 组');
    if (stats.some(s => s.n < 2)) return { test: 'Welch ANOVA', F: null, df1: null, df2: null, p: null, note: '每组至少需要 2 个生物学样本' };
    if (stats.some(s => !(s.variance > 0))) return { test: 'Welch ANOVA', F: null, df1: null, df2: null, p: null, note: '存在组内无变异的组，Welch ANOVA 无定义' };
    const k = stats.length, w = stats.map(s => s.n / s.variance), W = w.reduce((a, b) => a + b, 0), mean = stats.reduce((acc, s, i) => acc + w[i] * s.mean, 0) / W;
    const A = stats.reduce((acc, s, i) => acc + w[i] * (s.mean - mean) ** 2, 0) / (k - 1);
    const tmp = stats.reduce((acc, s, i) => acc + (1 - w[i] / W) ** 2 / (s.n - 1), 0);
    const B = 1 + 2 * (k - 2) / (k * k - 1) * tmp, F = A / B, df1 = k - 1, df2 = (k * k - 1) / (3 * tmp);
    return { test: 'Welch ANOVA', F, df1, df2, p: fUpperP(F, df1, df2), note: '' };
  }
  // Holm (1979) step-down adjustment; null p-values stay null.
  function holm(pValues) {
    const indexed = pValues.map((p, i) => ({ p, i })).filter(item => Number.isFinite(item.p)).sort((a, b) => a.p - b.p);
    const adjusted = pValues.map(() => null), m = indexed.length;
    let running = 0;
    indexed.forEach((item, rank) => { running = Math.max(running, Math.min(1, (m - rank) * item.p)); adjusted[item.i] = running; });
    return adjusted;
  }

  return { rectangle, regionMask, areaTester, validateDataset, backgroundStats, measure, colocalization, combination, countNuclei, distanceTransform, otsuThreshold, suggestThreshold, welchTest, welchAnova, holm, tTwoSidedP, fUpperP };
});
