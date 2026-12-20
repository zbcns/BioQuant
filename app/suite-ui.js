/* BioQuant Suite UI — 工作台 + 新增工具模块（动态注册页签，低侵入） */
(() => {
  'use strict';
  const S = window.BioQuantSuite;
  if (!S) return;
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const f = (v, d) => S.fmt(v, d);
  // ---------------- 通用：下载 / Prism 对话框 ----------------
  function download(name, text, mime) {
    const blob = new Blob(['\ufeff' + text], { type: mime || 'text/plain;charset=utf-8' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 3000);
  }
  function prismDialog(text, filename, note) {
    let box = $('suitePrismBox');
    if (!box) {
      box = document.createElement('div'); box.id = 'suitePrismBox'; box.className = 'suite-modal';
      box.innerHTML = '<div class="suite-modal-inner"><h3>导出 GraphPad Prism 数据</h3><p class="fmt" id="suitePrismNote"></p><textarea id="suitePrismText" rows="14" style="width:100%;font-family:monospace;font-size:12px"></textarea><div class="row"><button class="primary" id="suitePrismCopy">复制到剪贴板</button><button id="suitePrismDl">下载 TXT</button><button id="suitePrismClose">关闭</button></div><p class="fmt">制表符分隔：在 Prism 新建对应数据表后，直接粘贴首行（组名 / X 标题）即可；也可用「文件 → 导入」读取 TXT。</p></div>';
      document.body.appendChild(box);
      $('suitePrismCopy').onclick = () => { const t = $('suitePrismText'); t.select(); try { document.execCommand('copy'); } catch (e) { if (navigator.clipboard) navigator.clipboard.writeText(t.value); } $('suitePrismCopy').textContent = '已复制'; };
      $('suitePrismClose').onclick = () => { box.style.display = 'none'; };
      $('suitePrismDl').onclick = () => download(($('suitePrismDl').dataset.name || 'prism_data') + '.txt', $('suitePrismText').value);
    }
    $('suitePrismNote').textContent = note || '';
    $('suitePrismText').value = text;
    $('suitePrismCopy').textContent = '复制到剪贴板';
    $('suitePrismDl').dataset.name = filename || 'prism_data';
    box.style.display = 'flex';
  }
  function csvRows(rows) { return rows.map(r => r.map(v => { const s = String(v == null ? '' : v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }).join(',')).join('\n'); }
  function table(head, rows, cls) {
    return '<table class="' + (cls || '') + '"><thead><tr>' + head.map(h => '<th>' + esc(h) + '</th>').join('') + '</tr></thead><tbody>' +
      rows.map(r => '<tr>' + r.map(c => '<td>' + c + '</td>').join('') + '</tr>').join('') + '</tbody></table>';
  }
  function status(el, html, good) { if (el) { el.innerHTML = html; el.className = good ? 'pill val-good' : 'pill'; } }
  function guard(fn) { return function () { try { fn.apply(this, arguments); } catch (e) { alert('操作失败：' + (e && e.message ? e.message : e)); } }; }

  // ---------------- 页签注册与原有页签协调 ----------------
  const tabsBar = document.querySelector('.tabs');
  if (!tabsBar) return;
  const panels = [];
  const style = document.createElement('style');
  style.textContent = [
    '.suite-panel{grid-column:2;grid-row:2;min-width:0;min-height:0;overflow:auto;padding:10px;scrollbar-gutter:stable}',
    '.suite-panel .grid{display:grid;grid-template-columns:minmax(0,1fr) minmax(250px,29%);gap:10px;align-items:start}',
    '.suite-panel .card{background:#fff;border:1px solid var(--line);border-radius:10px;padding:14px;margin-bottom:12px}',
    '.suite-panel .card h2{margin:0 0 10px;font-size:14px;display:flex;align-items:center;gap:8px}',
    '.suite-panel .sub{font-size:12px;color:var(--muted);margin:0 0 8px}',
    '.suite-panel .row{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:8px 0}',
    '.suite-panel label{font-size:12.5px;color:var(--muted);display:flex;align-items:center;gap:4px}',
    '.suite-panel input[type=number],.suite-panel input[type=text],.suite-panel select{padding:5px 7px;border:1px solid var(--line);border-radius:6px;font-size:13px;background:#fff;color:var(--ink)}',
    '.suite-panel input[type=number]{width:96px}',
    '.suite-panel .mod .ico{width:30px;height:30px;border-radius:8px;display:flex;align-items:center;justify-content:center;font-weight:700;color:#fff;font-size:12px}',
    '.suite-panel .mod h3{margin:2px 0;font-size:13.5px}',
    '.suite-panel .mod p{margin:0;font-size:11.5px;color:var(--muted);line-height:1.5;flex:1}',
    '.suite-panel .mod .st{font-size:11px;color:var(--brand);font-weight:600}',
    '.suite-panel .kpi{display:grid;grid-template-columns:repeat(auto-fill,minmax(140px,1fr));gap:8px;margin:8px 0}',
    '.suite-panel .recipe{background:#f6f8fb;border:1px dashed var(--line);border-radius:8px;padding:10px;font-size:12px;line-height:1.9;white-space:pre-wrap}',
    '.suite-panel .warn{color:var(--warn);font-size:12px}',
    '.suite-modal{position:fixed;inset:0;background:rgba(15,23,42,.45);display:flex;align-items:center;justify-content:center;z-index:9999}',
    '.suite-modal-inner{background:#fff;border-radius:12px;padding:18px;width:min(680px,92vw);box-shadow:0 20px 60px rgba(0,0,0,.25)}',
    '.suite-modal-inner h3{margin:0 0 6px;font-size:15px}',
    '@media(max-width:700px){.suite-panel .grid{grid-template-columns:1fr}}'
  ].join('\n');
  document.head.appendChild(style);

  function register(id, label, html, onShow) {
    const tab = document.createElement('button'); tab.className = 'tab'; tab.textContent = label; tab.dataset.suiteTab = id;
    tabsBar.appendChild(tab);
    const panel = document.createElement('section'); panel.id = id; panel.className = 'suite-panel'; panel.style.display = 'none';
    panel.innerHTML = html; document.body.appendChild(panel);
    const rec = { id, tab, panel, onShow }; panels.push(rec);
    tab.addEventListener('click', () => activate(id));
    return panel;
  }
  function activate(id) {
    ['wbWrap', 'ifWrap', 'qpcrWrap', 'quantWrap', 'plotWrap'].forEach(x => { const e = $(x); if (e) e.style.display = 'none'; });
    panels.forEach(p => { p.panel.style.display = p.id === id ? '' : 'none'; });
    document.querySelectorAll('.tabs .tab').forEach(b => b.classList.remove('on'));
    const p = panels.find(x => x.id === id);
    if (p) { p.tab.classList.add('on'); if (p.onShow) guard(p.onShow)(); }
    document.dispatchEvent(new CustomEvent('desk:navigate',{detail:id}));
  }
  function openNative(id) { const b = $(id); if (b) b.click(); }
  window.BioQuantSuiteOpen = activate;

  register('suiteHome','工作台','');
  register('suiteLibrary','项目管理','');
  register('suiteAbs','绝对定量','');
  register('suitePlan','孔板日程','');
  const png = (cv, name) => { const a = document.createElement('a'); a.href = cv.toDataURL('image/png'); a.download = name; a.click(); };
  // ================= qPCR Studio =================
  const studioHtml = '<div class="grid"><div>' +
    '<div class="card"><h2><span class="tag qpcrtag">Studio</span> qPCR 板位规划</h2>' +
    '<div class="row"><label>基因（逗号分隔）</label><input id="stGenes" type="text" value="GAPDH, GeneA, GeneB" style="width:240px">' +
    '<label>样本（逗号分隔）</label><input id="stSamples" type="text" value="Control, Treatment" style="width:220px"></div>' +
    '<div class="row"><label>技术重复</label><input id="stReps" type="number" value="3" min="1">' +
    '<label>板型</label><select id="stPlate"><option value="96">96 孔 (8×12)</option><option value="384">384 孔 (16×24)</option></select>' +
    '<label>排布</label><select id="stBy"><option value="sample">按样本 → 基因</option><option value="gene">按基因 → 样本</option></select>' +
    '<label><input id="stNtc" type="checkbox" checked> 加 NTC</label></div>' +
    '<div class="row"><button class="primary" id="stBuild">生成板位</button><button id="stCsv">导出板位 CSV</button><button id="stPrism">Prism 分组模板</button></div>' +
    '<div id="stStatus" class="sub"></div><div id="stPlateView" style="overflow:auto"></div></div>' +
    '<div class="card"><h2>仪器 Ct 表整理</h2><p class="sub">粘贴「孔位, Ct」（或「样本, 基因, Ct」），一键整理成相对定量所需格式（首行样本名、首列基因名、单元格内逗号分隔重复）。</p>' +
    '<textarea id="stRaw" rows="5" placeholder="A1, 20.1\nA2, 20.3\nA3, 20.0"></textarea>' +
    '<div class="row"><button id="stConvert">整理为 Ct 表</button><button id="stSend">送到相对定量</button></div>' +
    '<textarea id="stOut" rows="6" readonly></textarea></div>' +
    '</div><aside>' +
    '<div class="card"><h2>用途</h2><p class="sub">规划 96 / 384 孔板的基因 × 样本 × 技术重复布局，含 NTC 阴性对照；生成可直接打印带上机台的板位表与 CSV。</p><p class="sub">整理后的 Ct 表可一键填入 QRT-PCR 数据分析，完成 ΔΔCt 相对定量；也可用于绝对定量的样本录入。</p></div>' +
    '<div class="card"><h2>板位统计</h2><div id="stStat"></div></div>' +
    '</aside></div>';
  let stLast = null;
  const stPanel = register('suiteStudio', 'Studio · 仪器数据', studioHtml);
  function stRun() {
    stLast=null; $('stPlateView').replaceChildren();$('stStat').replaceChildren();$('stStatus').textContent='';
    const genes = $('stGenes').value.split(/[,，;；]+/).map(s => s.trim()).filter(Boolean);
    const samples = $('stSamples').value.split(/[,，;；]+/).map(s => s.trim()).filter(Boolean);
    if(new Set(genes).size!==genes.length||new Set(samples).size!==samples.length)throw Error('基因和样本名称不能重复');
    const res = S.plateLayout({ genes, samples, reps: $('stReps').value, plate: $('stPlate').value, ntc: $('stNtc').checked, byGene: $('stBy').value === 'gene' });
    stLast = { ...res, genes, samples };
    status($('stStatus'), '已用 ' + res.used + ' / ' + res.capacity + ' 孔' + (res.full ? '（已排满）' : ''), !res.full);
    const ROW = res.plate === 384 ? 'ABCDEFGHIJKLMNOP' : 'ABCDEFGH';
    let html = '<table><thead><tr><th></th>'; for (let c = 0; c < res.cols; c++) html += '<th>' + (c + 1) + '</th>'; html += '</tr></thead><tbody>';
    for (let r = 0; r < res.rows; r++) {
      html += '<tr><th>' + ROW[r] + '</th>';
      for (let c = 0; c < res.cols; c++) {
        const w = res.wells.find(x => x.row === r && x.col === c);
        html += '<td style="font-size:10px;' + (w ? 'background:' + (w.type === 'ntc' ? '#fff1e6' : '#eaf1ff') + ';color:#1f2329' : 'color:#c9ced6') + '">' +
          (w ? esc(w.gene) + '<br>' + esc(w.sample) + ' · R' + w.rep : '·') + '</td>';
      }
      html += '</tr>';
    }
    $('stPlateView').innerHTML = html + '</tbody></table>';
    $('stStat').innerHTML = '<div class="kpi"><div><b>' + genes.length + '</b><span>基因</span></div><div><b>' + samples.length + '</b><span>样本</span></div><div><b>' + res.used + '</b><span>已用孔</span></div><div><b>' + f(res.used / res.capacity * 100, 3) + '%</b><span>板位占用</span></div></div>';
  }
  $('stBuild').onclick = guard(stRun);
  $('stCsv').onclick = guard(() => { if (!stLast) { alert('请先生成板位。'); return; } download('qpcr_plate.csv', csvRows([['well', 'row', 'col', 'sample', 'gene', 'replicate', 'type']].concat(stLast.wells.map(w => [w.pos, w.row + 1, w.col + 1, w.sample, w.gene, w.rep, w.type]))), 'text/csv;charset=utf-8'); });
  $('stPrism').onclick = guard(() => { if (!stLast) { alert('请先生成板位。'); return; } prismDialog(S.prismColumn(stLast.genes.flatMap(g=>stLast.samples.map(sample=>({name:sample+' / '+g,values:Array.from({length:Number($('stReps').value)},()=>null)})))), 'qpcr_plate_prism', 'Prism Column 模板：列 = 基因，行 = 技术重复，粘贴 Ct 值后即可作图'); });
  // ================= 图片排版 / 覆盖率分析 =================
  const layoutHtml = '<div class="grid"><div>' +
    '<div class="card"><h2><span class="tag">排版</span> WB / IF 出版级图片排版</h2>' +
    '<p class="sub">对应 WB 灰度分析第 3 步「图片排版」：导入多张条带 / 荧光图，统一尺寸、加标签、拼版并导出 PNG。</p>' +
    '<div class="row"><label>导入多张图片</label><input type="file" id="lyFiles" accept="image/*" multiple><button id="lyDemo">示例色块</button></div>' +
    '<div class="row"><label>列数</label><input id="lyCols" type="number" value="2" min="1">' +
    '<label>单元宽 px</label><input id="lyW" type="number" value="300">' +
    '<label>单元高 px</label><input id="lyH" type="number" value="220">' +
    '<label>间距 px</label><input id="lyGap" type="number" value="12"></div>' +
    '<div class="row"><label>标签（每行一个，对应图片顺序）</label></div><textarea id="lyLabels" rows="4" placeholder="Target / GAPDH / Control / Treatment"></textarea>' +
    '<div class="row"><button class="primary" id="lyDraw">生成排版</button><button id="lyPng">导出 PNG</button><button id="lyCsv">导出覆盖率 CSV</button></div>' +
    '<div id="lyStatus" class="sub">尚未导入图片。</div>' +
    '<canvas id="lyCanvas" style="width:100%;max-width:100%;background:#fff;border:1px solid var(--line);border-radius:6px"></canvas></div>' +
    '</div><aside>' +
    '<div class="card"><h2>覆盖率 / 版面统计</h2><div id="lyStat"></div></div>' +
    '<div class="card"><h2>说明</h2><p class="sub">覆盖率 = 所有图像单元面积 ÷ 版面总面积，反映图片与标签 / 留白的占比；导出 PNG 可选 1–4 倍像素，可直接放入论文图版。</p><p class="sub">排版仅改变显示与拼版，不修改原始图像或任何测量数据。建议先完成条带识别、归一化与 Prism 作图，再做最终拼版。</p></div>' +
    '</aside></div>';
  let lyImages = [], lyLast = null;
  const lyPanel = register('suiteLayout', '图片排版', layoutHtml);
  function lyDraw() {
    BQ.listImages();
    const imgs = lyImages.filter(Boolean);
    const labels = $('lyLabels').value.split(/\r?\n/).map(s => s.trim());
    for(const id of ['lyCols','lyW','lyH','lyGap']){
      const n=Number($(id).value);
      if(!Number.isInteger(n)||n<(id==='lyGap'?0:id==='lyCols'?1:20))throw Error('请检查列数、尺寸和间距。单元尺寸最小为 20 px');
    }
    const geo = S.layoutGeometry({ count: Math.max(1, imgs.length), cols: $('lyCols').value, cellW: $('lyW').value, cellH: $('lyH').value, gap: $('lyGap').value, labelH: 26, pad: $('lyTop').value ? 30 : 16 });
    const cv = $('lyCanvas'), scale = Number($('lyScale').value);
    if(!scale||geo.W*geo.H*scale*scale>42000000 || Math.max(geo.W,geo.H)*scale>16000)throw Error('图片过大，请调小尺寸或倍率');
    cv.width = geo.W * scale; cv.height = geo.H * scale;
    const c = cv.getContext('2d'); c.scale(scale, scale);
    if(!imgs.length)geo.coverage=0;
    if($('lyColor').value==='white'){c.fillStyle = '#fff'; c.fillRect(0, 0, geo.W, geo.H)}
    const top=$('lyTop').value.split(/[,，]/);
    const font=Math.max(8,Math.min(20,Number($('lyFont').value)));
    c.fillStyle='#1f2329';c.font=font+'px sans-serif';c.textAlign='center';
    top.forEach((v,i)=>c.fillText(v,geo.pad+(i+.5)*(geo.W-2*geo.pad)/top.length,geo.pad-5,(geo.W-2*geo.pad)/top.length));

    imgs.forEach((it, k) => {
      const cell = geo.cells[k]; if (!cell) return;
      c.save(); c.beginPath(); c.rect(cell.x, cell.y, cell.w, cell.h); c.clip();
      const im = it.img, ar = im.width / im.height, cr = cell.w / cell.h;
      let sw = im.width, sh = im.height, sx = 0, sy = 0;
      if (ar > cr) { sw = im.height * cr; sx = (im.width - sw) / 2; } else { sh = im.width / cr; sy = (im.height - sh) / 2; }
      if($('lyFit').value==='contain'){
        const k=Math.min(cell.w/im.width,cell.h/im.height);
        c.drawImage(im,cell.x+(cell.w-im.width*k)/2,cell.y+(cell.h-im.height*k)/2,im.width*k,im.height*k);
      }else c.drawImage(im, sx, sy, sw, sh, cell.x, cell.y, cell.w, cell.h);
      c.restore();
      c.strokeStyle = '#1f2329'; c.lineWidth = 1; if($('lyBorder').checked)c.strokeRect(cell.x + .5, cell.y + .5, cell.w - 1, cell.h - 1);
      c.fillStyle = '#1f2329'; c.font = font+'px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'top';
      c.fillText(labels[k] || it.name, cell.x + cell.w / 2, cell.labelY,cell.w);
    });
    if (!imgs.length) { c.fillStyle = '#6b7280'; c.font = '13px sans-serif'; c.textAlign = 'left'; c.fillText('请导入图片，或点击「示例色块」查看排版效果。', 20, 30); }
    lyLast = { geo, imgs: imgs.length, labels };
    status($('lyStatus'), imgs.length + ' 张图片，版面 ' + geo.W + ' × ' + geo.H + ' px（' + geo.rows + ' 行 × ' + geo.cols + ' 列）。', imgs.length > 0);
    $('lyStat').innerHTML = '<div class="kpi"><div><b>' + f(geo.coverage * 100, 3) + '%</b><span>图像覆盖率</span></div><div><b>' + imgs.length + '</b><span>图片数</span></div><div><b>' + geo.W + '×' + geo.H + '</b><span>版面 px</span></div><div><b>' + f((1 - geo.coverage) * 100, 3) + '%</b><span>标签 / 留白</span></div></div>' +
      table(['序号', '文件', '原始尺寸', '标签', '单元位置'], imgs.map((it, k) => [k + 1, esc(it.name), it.img.width + '×' + it.img.height, esc(labels[k] || '—'), '(' + geo.cells[k].x + ', ' + geo.cells[k].y + ')']));
  }

  $('lyDemo').onclick = () => {
    lyImages = [0, 1, 2, 3].map(i => {
      const cv = document.createElement('canvas'); cv.width = 320; cv.height = 200;
      const c = cv.getContext('2d'); c.fillStyle = '#111827'; c.fillRect(0, 0, 320, 200);
      for (let k = 0; k < 6; k++) { c.fillStyle = 'rgba(255,255,255,' + (0.25 + (k % 3) * 0.2) + ')'; c.fillRect(20 + k * 48, 70, 30, 60); }
      const im = new Image(); im.src = cv.toDataURL();
      return { name: '示例条带 ' + (i + 1), img: im };
    });
    $('lyLabels').value = 'Target protein\nLoading control\nControl group\nTreatment group';
    Promise.all(lyImages.map(it=>it.img.decode())).then(lyDraw).catch(e=>alert(e.message));
  };
  $('lyDraw').onclick = guard(lyDraw);
  $('lyPng').onclick = guard(() => { lyDraw(); if (!lyLast || !lyLast.imgs) { alert('请先生成排版。'); return; } png($('lyCanvas'), 'bioquant_layout.png'); });
  $('lyCsv').onclick = guard(() => { lyDraw(); if (!lyLast?.imgs) { alert('请先生成排版。'); return; } const g = lyLast.geo; download('layout_coverage.csv', csvRows([['images', 'cols', 'rows', 'canvas_w', 'canvas_h', 'cell_w', 'cell_h', 'coverage_pct']].concat([[lyLast.imgs, g.cols, g.rows, g.W, g.H, g.cellW, g.cellH, g.coverage * 100]])), 'text/csv;charset=utf-8'); });
  // ================= 为现有页签注入 Prism 导出 =================
  function addPrismButton(siblingId, label, getText, name, note) {
    const sib = $(siblingId); if (!sib || !sib.parentNode) return;
    const b = document.createElement('button'); b.className = 'ghost'; b.textContent = label;
    b.addEventListener('click', () => { try { const t = getText(); if (!t) { alert('暂无可导出的数据，请先完成分析。'); return; } prismDialog(t, name, note); } catch (e) { alert('导出失败：' + e.message); } });
    sib.parentNode.appendChild(b);
  }
  function injectPrism() {
    // ③ 免疫荧光：剖面多序列折线（X–Y）
    addPrismButton('lpPng', '导出 Prism 数据', () => {
      const v = $('lpData') ? $('lpData').value : '';
      if (!v.trim()) return '';
      const lines = v.split(/\r?\n/).filter(l => l.trim());
      const head = lines[0].split(/[\t,]+|\s{2,}/).map(s => s.trim()).filter(Boolean);
      const data = lines.slice(1).map(l => l.split(/[\t,]+|\s{2,}/).map(s => s.trim()).filter(Boolean).map(S.parseSci));
      const valid = data;
      return S.prismXY(valid.map(r => r[0]), head.slice(1).map((h, j) => ({ name: h, y: valid.map(r => r[j + 1]) })));
    }, 'if_profile_prism', 'IF 沿线强度剖面（Prism XY 表：X = Distance，Y = 各通道强度）');
    // ⑤ IF 合并图定量
    addPrismButton('qSampleCsv', '导出 Prism 数据', () => S.prismColumn(window.mergedProjects.columns()), 'merged_prism', '合并图样本 / 分组结果（Prism Column 表）');
  }
  injectPrism();

  // 原有页签被点击时隐藏本套件的面板
  document.querySelectorAll('.tabs .tab').forEach(b => {
    if (b.dataset.suiteTab) return;
    b.addEventListener('click', () => panels.forEach(p => { p.panel.style.display = 'none'; p.tab.classList.remove('on'); }));
  });


  window.BQ={download, csvRows, esc, f, table, prismDialog, guard, activate, panels, stRun,
    invalidatePlate:()=>{stLast=null},plate:()=>stLast, layout:()=>lyImages, drawLayout:lyDraw, setLayout:imgs=>{lyImages=imgs;lyDraw();}};
})();