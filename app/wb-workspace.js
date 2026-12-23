"use strict";
/* ---------- 全局状态 ---------- */
let mode = "ctrl";                 // "ctrl" 内参 | "tgt" 目标
let imgEl = null, imgW = 0, imgH = 0;
let grayCache = null, bgCache = null;
let sig = null;                    // 信号图：条带为正值，背景≈0（自动判断深浅底）
let scale = 1;
let boxes = [];                    // [{x,y,w,h}] 每泳道一个框（原图像素坐标）
let drawing = false, dragStart = null, dragCur = null;
let draggingBox = -1, dragLast = null;
let darkBands = null;              // true=深条带浅底

let ctrlAreas = [];
let ctrlFactor = [];
let tgtAreas = [];                               // 目标蛋白各泳道 area
let loadOrig = [], loadAdj = [];                 // 原始上样量 / 建议调整后上样量
// 每个模式一套完整独立状态（图片/选区/参数/结果），切换时保存与恢复
const S = { ctrl:{}, tgt:{} };
let groupStats = null;                           // 分组定量结果缓存

const $ = id => document.getElementById(id);
const main = $("mainCanvas"), mctx = main.getContext("2d");
const prof = $("profileCanvas"), pctx = prof.getContext("2d");
const chart = $("chartCanvas"), cctx = chart.getContext("2d");

const clamp = (v,a,b)=>v<a?a:(v>b?b:v);

/* ---------- 图像基础 ---------- */
function toGray8(imageData){
  const d = imageData.data, n = d.length/4, out = new Uint8ClampedArray(n);
  for(let i=0;i<n;i++){
    out[i] = (0.299*d[i*4] + 0.587*d[i*4+1] + 0.114*d[i*4+2]) | 0;
  }
  return out;
}

// 可分离盒式模糊（近似 rolling ball 背景）
function boxBlur(src,w,h,r){
  r = Math.max(1, r|0);
  const tmp = new Float32Array(w*h), out = new Float32Array(w*h), win = 2*r+1;
  for(let y=0;y<h;y++){
    let s=0;
    for(let i=-r;i<=r;i++) s += src[y*w+clamp(i,0,w-1)];
    for(let x=0;x<w;x++){
      tmp[y*w+x] = s/win;
      s += src[y*w+clamp(x+r+1,0,w-1)] - src[y*w+clamp(x-r,0,w-1)];
    }
  }
  for(let x=0;x<w;x++){
    let s=0;
    for(let i=-r;i<=r;i++) s += tmp[clamp(i,0,h-1)*w+x];
    for(let y=0;y<h;y++){
      out[y*w+x] = s/win;
      s += tmp[clamp(y+r+1,0,h-1)*w+x] - tmp[clamp(y-r,0,h-1)*w+x];
    }
  }
  return out;
}

function buildImage(){
  if(!imgEl) return;
  const c = document.createElement("canvas");
  c.width = imgW; c.height = imgH;
  const ctx = c.getContext("2d");
  ctx.drawImage(imgEl,0,0);
  const id = ctx.getImageData(0,0,imgW,imgH);
  grayCache = toGray8(id);
  bgCache = boxBlur(grayCache, imgW, imgH, +$("bgRadius").value);
  computeSignal();
}

// 极性判断：优先用第一个框（框内均值 vs 框周围均值）；无框时用全图中位数
function decidePolarity(){
  if(boxes.length){
    const b = boxes[0];
    let s1=0,n1=0;
    for(let y=b.y;y<b.y+b.h;y++) for(let x=b.x;x<b.x+b.w;x++){ s1+=grayCache[y*imgW+x]; n1++; }
    const m = Math.max(6, b.h);
    const x0=clamp(b.x-m,0,imgW-1), x1=clamp(b.x+b.w+m,1,imgW);
    const y0=clamp(b.y-m,0,imgH-1), y1=clamp(b.y+b.h+m,1,imgH);
    let s2=0,n2=0;
    for(let y=y0;y<y1;y++) for(let x=x0;x<x1;x++){
      if(x>=b.x && x<b.x+b.w && y>=b.y && y<b.y+b.h) continue;
      s2+=grayCache[y*imgW+x]; n2++;
    }
    if(n1>0 && n2>0) darkBands = (s1/n1) < (s2/n2);
  } else {
    const samp=[];
    for(let i=0;i<imgW*imgH;i+=997) samp.push(grayCache[i]);
    samp.sort((a,b)=>a-b);
    darkBands = samp[samp.length>>1] > 128;
  }
}

function computeSignal(){
  if(!grayCache) return;
  decidePolarity();
  sig = new Float32Array(imgW*imgH);
  if(darkBands){ for(let i=0;i<sig.length;i++) sig[i]=Math.max(0, bgCache[i]-grayCache[i]); }
  else { for(let i=0;i<sig.length;i++) sig[i]=Math.max(0, grayCache[i]-bgCache[i]); }
}

/* ---------- 主画布 ---------- */
function fitCanvas(){
  if(!imgEl) return;
  const maxW = 1000;
  scale = Math.min(1, maxW / imgW);
  main.width = Math.max(1, Math.round(imgW*scale));
  main.height = Math.max(1, Math.round(imgH*scale));
}

function redrawMain(){
  if(!imgEl){
    mctx.fillStyle="#1a1a1a"; mctx.fillRect(0,0,main.width,main.height);
    mctx.fillStyle="#9aa0a6"; mctx.font="14px sans-serif";
    mctx.fillText("请先导入 WB 图片", 14, 26);
    return;
  }
  mctx.clearRect(0,0,main.width,main.height);
  mctx.drawImage(imgEl,0,0,main.width,main.height);
  // 参考泳道只用于内参模式；目标模式不需要（相对表达量由内参逐道相除得到）
  const ref = (mode==="ctrl") ? clamp((+$("refLane").value)-1, 0, Math.max(0,boxes.length-1)) : -1;
  const colBase = mode==="ctrl" ? "15,157,143" : "217,119,6";
  boxes.forEach((b,i)=>{
    const x=b.x*scale, y=b.y*scale, w=b.w*scale, h=b.h*scale;
    const isRef = (i===ref);
    mctx.lineWidth = isRef?2.5:1.5;
    mctx.strokeStyle = isRef ? "#16a34a" : `rgba(${colBase},0.95)`;
    mctx.strokeRect(x,y,w,h);
    mctx.fillStyle = isRef ? "rgba(22,163,74,0.12)" : `rgba(${colBase},0.08)`;
    mctx.fillRect(x,y,w,h);
    mctx.fillStyle = isRef ? "#16a34a" : `rgba(${colBase},1)`;
    mctx.font = "bold 12px sans-serif";
    mctx.fillText(String(i+1), x+3, y+13);
  });
  if(drawing && dragStart && dragCur){
    const x=Math.min(dragStart.x,dragCur.x)*scale, y=Math.min(dragStart.y,dragCur.y)*scale;
    const w=Math.abs(dragCur.x-dragStart.x)*scale, h=Math.abs(dragCur.y-dragStart.y)*scale;
    mctx.strokeStyle="#2f6fed"; mctx.lineWidth=2; mctx.setLineDash([5,3]);
    mctx.strokeRect(x,y,w,h); mctx.setLineDash([]);
  }
}

/* ---------- 泳道生成/对齐 ---------- */
function detectCenters(y0, h, refCx, count, minSep){
  if(!sig) return null;
  const P = new Float64Array(imgW);
  for(let x=0;x<imgW;x++){ let s=0; for(let y=y0;y<y0+h;y++) s+=sig[y*imgW+x]; P[x]=s; }
  const sp = new Float64Array(imgW);
  for(let i=0;i<imgW;i++){
    const a=clamp(i-3,0,imgW-1), b=clamp(i+3,0,imgW-1); let s=0;
    for(let k=a;k<=b;k++) s+=P[k];
    sp[i]=s/(b-a+1);
  }
  let mx=0; for(const v of sp) if(v>mx) mx=v;
  if(mx<=0) return null;
  const thr = mx*0.12;
  // 连续超阈值区段 → 每个区段取"信号加权质心"作为条带中心（避免平顶左偏）
  const runs=[];
  let inRun=false, rs=0;
  const pushRun=(a,b)=>{
    if(b-a+1<2) return;
    let sw=0, sx=0;
    for(let i=a;i<=b;i++){ const w=sp[i]-thr; if(w>0){ sw+=w; sx+=i*w; } }
    if(sw>0) runs.push(sx/sw);
  };
  for(let i=0;i<imgW;i++){
    if(sp[i]>thr){ if(!inRun){ inRun=true; rs=i; } }
    else if(inRun){ inRun=false; pushRun(rs,i-1); }
  }
  if(inRun) pushRun(rs,imgW-1);
  // 合并过近的区段
  const peaks=[];
  for(const c of runs){
    if(peaks.length && c-peaks[peaks.length-1] < minSep) peaks[peaks.length-1]=(peaks[peaks.length-1]+c)/2;
    else peaks.push(c);
  }
  if(peaks.length < count) return null;
  let start=0, best=Infinity;
  peaks.forEach((p,i)=>{ const d=Math.abs(p-refCx); if(d<best){best=d;start=i;} });
  if(start+count > peaks.length) return null;
  return peaks.slice(start, start+count).map(c=>Math.round(c));
}

function generateLanes(){
  if(!boxes.length){ alert("请先框选第一泳道。"); return; }
  const t = boxes[0], N = clamp(Math.floor(+$("laneCount").value),1,384);
  const centers = detectCenters(t.y, t.h, t.x+t.w/2, N, Math.max(4, Math.round(t.w*0.7)));
  if(centers){
    boxes = centers.map(c=>({x:Math.round(c-t.w/2), y:t.y, w:t.w, h:t.h}));
    if(centers.length>1){
      const gaps=[]; for(let i=1;i<centers.length;i++) gaps.push(centers[i]-centers[i-1]);
      gaps.sort((a,b)=>a-b);
      const p = gaps[gaps.length>>1];
      $("pitch").value = clamp(p, 10, 400); $("pitchVal").textContent = p;
    }
    $("canvasHint").textContent = "已自动对齐 "+N+" 个泳道。可对不齐的框直接拖动微调，或调'泳道间距'后点'生成/重新对齐'。";
  } else {
    const p = +$("pitch").value || Math.round(t.w*1.6);
    $("pitchVal").textContent = p;
    boxes = [];
    for(let i=0;i<N;i++) boxes.push({x:Math.round(t.x+i*p), y:t.y, w:t.w, h:t.h});
    $("canvasHint").textContent = "未检测到足够条带峰，已按等间距铺开；请调'泳道间距'或逐个拖动框对齐。";
  }
  redrawMain(); drawProfile();
}

/* ---------- 面积 / 结果 ---------- */
function computeAreas(){
  if(!sig || !boxes.length) return [];
  return boxes.map(b=>{
    let s=0;
    const x1=clamp(b.x+b.w,0,imgW), y1=clamp(b.y+b.h,0,imgH);
    for(let y=clamp(b.y,0,imgH);y<y1;y++) for(let x=clamp(b.x,0,imgW);x<x1;x++) s+=sig[y*imgW+x];
    return s;
  });
}

function doCompute(){
  if(!boxes.length){ alert("请先框选第一泳道并生成泳道。"); return; }
  if(boxes.some(b=>b.x<0||b.y<0||b.x+b.w>imgW||b.y+b.h>imgH)){alert("ROI 超出图像，请检查泳道数与间距。");return}
  const areas = computeAreas();
  if(mode==="ctrl" && areas.some(x=>!(x>0))){alert("内参信号为零，无法归一化。请检查选区。");return}
  const ref = clamp((+$("refLane").value)-1, 0, boxes.length-1);
  const factor = areas.map(a=> a/(areas[ref]||1));
  if(mode==="ctrl"){
    ctrlAreas = areas; ctrlFactor = factor;
    renderResult(areas, factor, ref, null);
    drawChart(areas, factor, ref);
    renderLoadInputs();
  } else {
    if(!ctrlAreas.length){ alert("请先在内参图标签页算出内参信号积分。"); return; }
    if(ctrlAreas.length !== areas.length){
      alert(`泳道数不一致：内参 ${ctrlAreas.length} 道，目标 ${areas.length} 道。请让两者泳道数相同。`); return;
    }
    tgtAreas = areas;
    renderTargetResult(areas, ctrlAreas);
    const rel = areas.map((a,i)=> ctrlAreas[i] ? a/ctrlAreas[i] : 0);
    drawChart(areas, rel, -1);
    $("tgtInfo").innerHTML = '<div class="note">同泳道内参信号积分（来自内参图）：'+
      ctrlAreas.map((c,i)=>`${i+1}:${c.toFixed(0)}`).join(" ｜ ")+'</div>';
    groupStats = null; renderGroupInputs();
  }
  redrawMain(); drawProfile();
}

function renderResult(areas, factor, ref, norm){
  let html = "<table><tr><th>泳道</th><th>area</th><th>倍数(÷参考)</th>"+
    (norm?"<th>目标归一化</th>":"")+"</tr>";
  areas.forEach((a,i)=>{
    const isRef = i===ref;
    html += `<tr><td>${i+1}${isRef?" ★":""}</td><td>${a.toFixed(0)}</td>`+
      `<td class="${isRef?'val-good':''}">${factor[i].toFixed(3)}</td>`+
      (norm?`<td>${norm[i].toFixed(1)}</td>`:"")+"</tr>";
  });
  html += "</table>";
  if(mode==="ctrl") html += `<div class="note">★ 为参考泳道（倍数=1.000）。目标蛋白页按同泳道的内参信号积分计算相对表达量。</div>`;
  else html += `<div class="note">已用内参倍数修正：目标归一化 = 目标area ÷ 内参倍数。</div>`;
  $("resultBox").innerHTML = html;
}

// 目标蛋白结果：相对表达量 = 目的蛋白 area ÷ 同泳道内参信号积分（不需要参考泳道）
function renderTargetResult(areas, ctrlA){
  const rel = areas.map((a,i)=> (ctrlA[i] ? a/ctrlA[i] : null));
  const base = rel[0];
  let html = "<table><tr><th>泳道</th><th>目的蛋白 area</th><th>内参信号积分</th>"+
             "<th>相对表达量(目的÷内参)</th><th>相对倍数(泳道1=1)</th></tr>";
  for(let i=0;i<areas.length;i++){
    const c = ctrlA[i];
    html += `<tr><td>${i+1}</td><td>${areas[i].toFixed(0)}</td>`+
      `<td>${(c!=null?c.toFixed(0):"—")}</td>`+
      `<td class="val-good"><b>${rel[i]!=null?rel[i].toFixed(3):"—"}</b></td>`+
      `<td>${base&&rel[i]!=null?(rel[i]/base).toFixed(2):"—"}</td></tr>`;
  }
  html += "</table>";
  html += `<div class="note"><b>相对表达量 = 目的蛋白 area ÷ 同泳道内参信号积分</b>——内参已承担消除上样差异的作用，`+
    `所以本模式<b>不需要</b>设置参考泳道。最后一列仅是把泳道1当作 1 的展示基准，不影响结果。</div>`;
  $("resultBox").innerHTML = html;
}

function drawChart(areas, vals, ref){
  const W=chart.width=Math.min(900,600), H=chart.height=200;
  cctx.clearRect(0,0,W,H); cctx.fillStyle="#fff"; cctx.fillRect(0,0,W,H);
  const n=vals.length, bw=W/(n+1);
  const maxV=Math.max(...vals, 1.2);
  cctx.fillStyle="#6b7280"; cctx.font="12px sans-serif";
  cctx.fillText(mode==="ctrl"?"各泳道倍数（1.0=与参考一致）":"相对表达量（目的÷内参）",8,14);
  cctx.strokeStyle="#e3e6eb"; cctx.beginPath(); cctx.moveTo(0,H-22); cctx.lineTo(W,H-22); cctx.stroke();
  for(let i=0;i<n;i++){
    const x=bw*(i+0.5), h=(vals[i]/maxV)*(H-46), y=H-22-h;
    cctx.fillStyle = i===ref ? "#16a34a" : (mode==="ctrl"&&(vals[i]>1.15||vals[i]<0.85)?"#d97706":"#2f6fed");
    cctx.fillRect(x, y, bw*0.6, h);
    cctx.fillStyle="#1f2329"; cctx.fillText((i+1), x+bw*0.2, H-8);
    cctx.fillText(vals[i].toFixed(2), x, y-3);
  }
}

/* ---------- 上样量调整 ---------- */
function renderLoadInputs(){
  if(!ctrlFactor.length){ $("loadInputs").innerHTML='<span class="muted">先在上方算出内参倍数。</span>'; return; }
  const def = +$("loadDefault").value || 0;
  // 保留已填的值（若数量一致）
  const old = [...document.querySelectorAll(".ld")].map(el=>el.value);
  let html = "";
  ctrlFactor.forEach((f,i)=>{
    const v = (old.length===ctrlFactor.length && old[i]!=="" && old[i]!=null) ? old[i] : def;
    html += `<div style="display:flex;align-items:center;gap:6px;margin:3px 0">
      <label style="width:48px">泳道${i+1}</label>
      <input type="number" class="ld" step="0.1" value="${v}">
      <span class="pill">μg</span></div>`;
  });
  $("loadInputs").innerHTML = html;
}

function calcLoad(){
  if(!ctrlFactor.length){ alert("请先在内参模式计算倍数。"); return; }
  const ref = clamp((+$("refLane").value)-1, 0, ctrlFactor.length-1);
  const inputs = [...document.querySelectorAll(".ld")];
  if(inputs.length !== ctrlFactor.length){ alert("上样量输入框与泳道数不符，请重新计算内参。"); return; }
  const orig = inputs.map(el=> +el.value || 0);
  if(orig.some(v=>v<=0)){ alert("请填写大于 0 的原始上样量。"); return; }
  loadOrig = orig;
  loadAdj = ctrlFactor.map((f,i)=> f ? orig[i]/f : orig[i]);

  let html = "<table><tr><th>泳道</th><th>原上样量</th><th>倍数</th><th>建议上样量</th><th>调整幅度</th></tr>";
  ctrlFactor.forEach((f,i)=>{
    const isRef = i===ref;
    const delta = (loadAdj[i]-orig[i])/orig[i]*100;
    html += `<tr><td>${i+1}${isRef?" ★":""}</td><td>${orig[i]}</td><td>${f.toFixed(3)}</td>`+
      `<td class="val-good"><b>${loadAdj[i].toFixed(1)}</b></td>`+
      `<td>${isRef?"—":(delta>=0?"+":"")+delta.toFixed(1)+"%"}</td></tr>`;
  });
  html += "</table>";
  html += `<div class="note">以参考泳道 <b>${orig[ref]}</b> μg 为基准：各泳道应上 ≈ 参考上样量 ÷ 各自倍数。`+
    `参考泳道 ★ 保持不变。</div>`;
  $("loadResult").innerHTML = html;
}

/* ---------- 分组定量分析 ---------- */
function escapeWB(v){return window.BQ.esc(v)}
function renderGroupInputs(){
  const box = $("groupInputs");
  if(!tgtAreas.length || !ctrlAreas.length){ box.innerHTML='<span class="muted">先在上方计算相对表达量。</span>'; return; }
  const n = tgtAreas.length;
  const oldN=[...document.querySelectorAll(".gname")].map(e=>e.value);
  const oldG=[...document.querySelectorAll(".ggrp")].map(e=>e.value);
  let html="";
  for(let i=0;i<n;i++){
    const name = (oldN.length===n && oldN[i]) ? oldN[i] : ("泳道"+(i+1));
    const grp  = (oldG.length===n && oldG[i]) ? oldG[i] : (i<n/2 ? "A" : "B");
    html += `<div style="display:flex;align-items:center;gap:6px;margin:3px 0">
      <label style="width:44px">泳道${i+1}</label>
      <input type="text" class="gname" style="width:86px" value="${escapeWB(name)}">
      <input type="text" class="ggrp" style="width:52px" value="${escapeWB(grp)}">
      <span class="pill">←组别</span></div>`;
  }
  box.innerHTML = html;
  refreshBaseGroupOptions();
}
function refreshBaseGroupOptions(){
  const groups=[...new Set([...document.querySelectorAll(".ggrp")].map(e=>e.value.trim()).filter(Boolean))];
  const sel=$("baseGroup");
  const old=sel.value;
  sel.innerHTML = groups.map(g=>`<option value="${escapeWB(g)}">${escapeWB(g)}</option>`).join("");
  if(groups.includes(old)) sel.value=old;
}
function calcGroup(){
  if(!tgtAreas.length || !ctrlAreas.length){ alert("请先在上方计算相对表达量。"); return; }
  const n=tgtAreas.length;
  const names=[...document.querySelectorAll(".gname")].map((e,i)=>e.value.trim()||("泳道"+(i+1)));
  const grps =[...document.querySelectorAll(".ggrp")].map(e=>e.value.trim());
  if(grps.some(g=>!g)){ alert("请给每条泳道填写组别。"); return; }
  const rel = tgtAreas.map((a,i)=> ctrlAreas[i] ? a/ctrlAreas[i] : null);
  const base = $("baseGroup").value;
  const baseVals = rel.filter((v,i)=> grps[i]===base && v!=null);
  if(!baseVals.length){ alert("对照组没有数据，请检查组别填写与对照组选择。"); return; }
  const baseMean = baseVals.reduce((a,b)=>a+b,0)/baseVals.length;
  if(!baseMean){ alert("对照组均值为 0，无法归一化。"); return; }
  const norm = rel.map(v=> v==null?null:v/baseMean);
  const uniq = [...new Set(grps)];
  const stats = uniq.map(g=>{
    const vals = norm.filter((v,i)=> grps[i]===g && v!=null);
    const mean = vals.reduce((a,b)=>a+b,0)/vals.length;
    const sd = vals.length>1 ? Math.sqrt(vals.reduce((s,v)=>s+(v-mean)*(v-mean),0)/(vals.length-1)) : 0;
    const sem = vals.length>1 ? sd/Math.sqrt(vals.length) : 0;
    return {g, n:vals.length, mean, sd, sem};
  });
  groupStats = {names, grps, rel, norm, stats, base};
  renderGroupResult();
}
function renderGroupResult(){
  const st=groupStats; if(!st) return;
  let html="<table><tr><th>泳道</th><th>样本</th><th>组别</th><th>目的÷内参</th><th>归一化值</th></tr>";
  for(let i=0;i<st.names.length;i++){
    html+=`<tr><td>${i+1}</td><td>${escapeWB(st.names[i])}</td><td>${escapeWB(st.grps[i])}</td>`+
      `<td>${st.rel[i]!=null?st.rel[i].toFixed(4):"—"}</td>`+
      `<td class="val-good"><b>${st.norm[i]!=null?st.norm[i].toFixed(3):"—"}</b></td></tr>`;
  }
  html+="</table><div style='height:10px'></div>"+
    "<table><tr><th>组别</th><th>重复数</th><th>归一化均值</th><th>SD</th><th>SEM</th></tr>";
  st.stats.forEach(s=>{
    html+=`<tr><td>${escapeWB(s.g)}${s.g===st.base?" (对照)":""}</td><td>${s.n}</td>`+
      `<td><b>${s.mean.toFixed(3)}</b></td><td>${s.sd.toFixed(3)}</td><td>${s.sem.toFixed(3)}</td></tr>`;
  });
  html+="</table>";
  html+=`<div class="note">归一化 = (目的÷内参) ÷ 对照组(${escapeWB(st.base)})的(目的÷内参)<b>均值</b>，因此对照组均值=1。`+
    `</div>`;
  $("groupResult").innerHTML=html;
  drawGroupChart();
}
function drawGroupChart(){
  const gc=$("groupChart"), g=gc.getContext("2d");
  gc.width=Math.min(900,520); const W=gc.width,H=gc.height, base=H-24, top=20;
  g.clearRect(0,0,W,H); g.fillStyle="#fff"; g.fillRect(0,0,W,H);
  const st=groupStats;
  if(!st){ g.fillStyle="#9aa0a6"; g.font="12px sans-serif"; g.fillText("计算归一化后显示分组柱状图",10,20); return; }
  g.fillStyle="#6b7280"; g.font="12px sans-serif"; g.fillText("归一化表达量（对照组=1）",8,14);
  let maxV=0;
  st.stats.forEach(s=>{ maxV=Math.max(maxV,s.mean+s.sd); });
  st.norm.forEach(v=>{ if(v!=null) maxV=Math.max(maxV,v); });
  maxV=Math.max(maxV*1.15, 0.001);
  const n=st.stats.length, bw=W/(n+1), colors=["#2f6fed","#d97706","#16a34a","#8b5cf6"];
  g.strokeStyle="#e3e6eb"; g.beginPath(); g.moveTo(0,base); g.lineTo(W,base); g.stroke();
  st.stats.forEach((s,k)=>{
    const cx=bw*(k+1), bwid=bw*0.5, x0=cx-bwid/2;
    const yMean=base-(s.mean/maxV)*(base-top);
    g.fillStyle=colors[k%colors.length]+"CC"; g.fillRect(x0,yMean,bwid,base-yMean);
    const yTop=base-((s.mean+s.sd)/maxV)*(base-top);
    const yBot=base-(Math.max(0,s.mean-s.sd)/maxV)*(base-top);
    g.strokeStyle="#1f2329"; g.lineWidth=1.5;
    g.beginPath(); g.moveTo(cx,yTop); g.lineTo(cx,yBot);
    g.moveTo(cx-bwid*0.18,yTop); g.lineTo(cx+bwid*0.18,yTop);
    g.moveTo(cx-bwid*0.18,yBot); g.lineTo(cx+bwid*0.18,yBot); g.stroke();
    const idxs=st.grps.map((gg,i)=>gg===s.g?i:-1).filter(i=>i>=0);
    idxs.forEach((i,j)=>{
      const v=st.norm[i]; if(v==null) return;
      const jx=cx+(j-(idxs.length-1)/2)*Math.min(14,bwid/3);
      const jy=base-(v/maxV)*(base-top);
      g.beginPath(); g.arc(jx,jy,2.6,0,7); g.fillStyle="#fff"; g.fill();
      g.strokeStyle="#1f2329"; g.lineWidth=1; g.stroke();
    });
    g.fillStyle="#1f2329"; g.font="12px sans-serif";
    g.fillText(s.g, cx-8, base+14);
    g.fillText(s.mean.toFixed(2), cx-14, yMean-4);
  });
}

/* ---------- 剖面图 ---------- */
function drawProfile(){
  if(!sig || !boxes.length){
    pctx.clearRect(0,0,prof.width,prof.height);
    pctx.fillStyle="#fff"; pctx.fillRect(0,0,prof.width,prof.height);
    pctx.fillStyle="#9aa0a6"; pctx.font="12px sans-serif";
    pctx.fillText("框选泳道后这里显示信号剖面", 10, 20);
    return;
  }
  const y0=boxes[0].y, h=boxes[0].h;
  let xMin=Infinity, xMax=-Infinity;
  boxes.forEach(b=>{ xMin=Math.min(xMin,b.x); xMax=Math.max(xMax,b.x+b.w); });
  const pad = Math.round(boxes[0].w);
  xMin=clamp(xMin-pad,0,imgW-1); xMax=clamp(xMax+pad,1,imgW);
  const w = xMax-xMin;
  prof.width = Math.min(900, Math.max(300, w));
  const W=prof.width, H=prof.height;
  pctx.clearRect(0,0,W,H); pctx.fillStyle="#fff"; pctx.fillRect(0,0,W,H);
  const P=new Float64Array(w);
  for(let dx=0;dx<w;dx++){ let s=0; const x=xMin+dx; for(let y=y0;y<y0+h;y++) s+=sig[y*imgW+x]; P[dx]=s; }
  let mx=0; for(const v of P) if(v>mx) mx=v; if(mx<=0) mx=1;
  pctx.strokeStyle="#2f6fed"; pctx.lineWidth=1.5; pctx.beginPath();
  for(let dx=0;dx<w;dx++){
    const X=dx/(w-1)*W, Y=H-(P[dx]/mx)*(H-14)-6;
    dx?pctx.lineTo(X,Y):pctx.moveTo(X,Y);
  }
  pctx.stroke();
  const ref = (mode==="ctrl") ? clamp((+$("refLane").value)-1, 0, boxes.length-1) : -1;
  boxes.forEach((b,i)=>{
    const Xa=(b.x-xMin)/(w-1)*W, Xb=(b.x+b.w-xMin)/(w-1)*W;
    if(i===ref){ pctx.fillStyle="rgba(22,163,74,0.12)"; pctx.fillRect(Xa,0,Xb-Xa,H); }
    pctx.strokeStyle= i===ref ? "#16a34a" : "#d97706";
    pctx.lineWidth=1;
    pctx.beginPath(); pctx.moveTo(Xa,0); pctx.lineTo(Xa,H); pctx.moveTo(Xb,0); pctx.lineTo(Xb,H); pctx.stroke();
    pctx.fillStyle="#6b7280"; pctx.font="11px sans-serif";
    pctx.fillText(String(i+1), (Xa+Xb)/2-3, 12);
  });
}

/* ---------- 交互 ---------- */
function evtToImg(e){
  const r=main.getBoundingClientRect();
  const px=(e.clientX-r.left)*(main.width/r.width);
  const py=(e.clientY-r.top)*(main.height/r.height);
  return {x:px/scale, y:py/scale};
}
function boxAt(p){
  for(let i=boxes.length-1;i>=0;i--){
    const b=boxes[i];
    if(p.x>=b.x && p.x<b.x+b.w && p.y>=b.y && p.y<b.y+b.h) return i;
  }
  return -1;
}
main.addEventListener("pointerdown",e=>{
  if(!imgEl) return;
  const p=evtToImg(e);
  if(drawing){ dragStart=p; dragCur=p; return; }
  const i=boxAt(p);
  if(i>=0){ draggingBox=i; dragLast=p; main.setPointerCapture(e.pointerId); }
});
main.addEventListener("pointermove",e=>{
  if(drawing && dragStart){ dragCur=evtToImg(e); redrawMain(); return; }
  if(draggingBox>=0 && dragLast){
    const p=evtToImg(e);
    boxes[draggingBox].x = Math.round(boxes[draggingBox].x + (p.x-dragLast.x));
    boxes[draggingBox].y = Math.round(boxes[draggingBox].y + (p.y-dragLast.y));
    dragLast=p; redrawMain(); drawProfile();
  }
});
main.addEventListener("pointerup",()=>{
  if(drawing && dragStart && dragCur){
    const a=Math.round(Math.min(dragStart.x,dragCur.x)), b=Math.round(Math.max(dragStart.x,dragCur.x));
    const c=Math.round(Math.min(dragStart.y,dragCur.y)), d=Math.round(Math.max(dragStart.y,dragCur.y));
    if(b-a>5 && d-c>5){
      boxes=[{x:a,y:c,w:b-a,h:d-c}];
      computeSignal();        // 用第一个框重新判断深浅底
      generateLanes();        // 自动复制+对齐
    }
    drawing=false; dragStart=dragCur=null; redrawMain();
  }
  draggingBox=-1; dragLast=null;
});
main.addEventListener("dblclick",e=>{
  const p=evtToImg(e); const i=boxAt(p);
  if(i>=0){ $("refLane").value=i+1; redrawMain(); drawProfile(); }
});

/* ---------- 控件 ---------- */
$("fileInput").addEventListener("change",e=>{
  const f=e.target.files[0]; if(!f) return;
  const name=(f.name||"").toLowerCase();
  const isTiff = /\.tif?f$/.test(name);
  const dest=mode;
  const onImg = im => { if(dest!==mode){alert('导入时已切换模式，请重新选图。');return} window.BQ.invalidateWB(); imgEl=im; imgW=im.width; imgH=im.height; fitCanvas(); boxes=[]; darkBands=null; buildImage(); redrawMain(); drawProfile(); };
  if(isTiff){
    if(typeof UTIF==="undefined"){ alert("TIFF 解码库未加载，请将图片另存为 PNG 导入。"); return; }
    f.arrayBuffer().then(buf=>{
      try{
        const ifds=UTIF.decode(buf);
        if(!ifds.length) throw new Error("未找到图像数据");
        UTIF.decodeImage(buf, ifds[0]);
        const rgba=UTIF.toRGBA8(ifds[0]);
        const c=document.createElement("canvas");
        c.width=ifds[0].width; c.height=ifds[0].height;
        c.getContext("2d").putImageData(new ImageData(rgba, c.width, c.height),0,0);
        const im=new Image(); im.onload=()=>onImg(im); im.src=c.toDataURL("image/png");
      }catch(err){ alert("TIFF 解码失败："+err.message+"\n可先在 ImageJ 另存为 PNG（File→Save As→PNG）再导入。"); }
    }).catch(err=>alert("读取文件失败："+err.message));
    return;
  }
  const rd=new FileReader();
  rd.onload=ev=>{ const im=new Image(); im.onload=()=>onImg(im); im.src=ev.target.result; };
  rd.readAsDataURL(f);
});
$("btnDraw").addEventListener("click",()=>{ if(!imgEl){alert("请先导入图片。");return;} drawing=true; dragStart=dragCur=null; $("canvasHint").textContent="在图上按住拖拽，只框住第一个条带（这个框的大小会复制给其余泳道）。"; });
$("btnClear").addEventListener("click",()=>{ boxes=[]; redrawMain(); drawProfile(); $("resultBox").innerHTML="<span class=\"muted\">尚未计算。</span>"; });
$("bgRadius").addEventListener("input",()=>{ $("bgVal").textContent=$("bgRadius").value; if(imgEl){ buildImage(); drawProfile(); } });
$("btnAlign").addEventListener("click", generateLanes);
$("laneCount").addEventListener("change",()=>{ if(boxes.length) generateLanes(); });
$("pitch").addEventListener("input",()=>{
  if(boxes.length<2) return;
  const t=boxes[0], p=+$("pitch").value; $("pitchVal").textContent=p;
  boxes = boxes.map((b,i)=>({x:Math.round(t.x+i*p), y:t.y, w:t.w, h:t.h}));
  redrawMain(); drawProfile();
});
$("refLane").addEventListener("change",()=>{ redrawMain(); drawProfile(); });
$("btnCompute").addEventListener("click", doCompute);
$("btnChart").addEventListener("click", renderModeResults);
$("btnFillLoad").addEventListener("click",()=>{
  const v = +$("loadDefault").value || 0;
  document.querySelectorAll(".ld").forEach(el=>{ el.value = v; });
});
$("btnCalcLoad").addEventListener("click", calcLoad);
$("btnGrpAB").addEventListener("click",()=>{
  const els=[...document.querySelectorAll(".ggrp")];
  els.forEach((e,i)=>{ e.value = i < els.length/2 ? "A" : "B"; });
  refreshBaseGroupOptions();
});
$("btnCalcGroup").addEventListener("click", calcGroup);
$("groupInputs").addEventListener("input", refreshBaseGroupOptions);
$("btnGroupExport").addEventListener("click",()=>{
  const st=groupStats; if(!st){ alert("请先计算归一化。"); return; }
  let rows=[["lane","sample","group","ratio_target_ctrl","normalized_vs_"+st.base]];
  for(let i=0;i<st.names.length;i++) rows.push([i+1, st.names[i], st.grps[i],
    st.rel[i]!=null?st.rel[i].toFixed(5):"", st.norm[i]!=null?st.norm[i].toFixed(4):""]);
  rows.push([]);
  rows.push(["group","n","mean_norm","SD","SEM"]);
  st.stats.forEach(s=>rows.push([s.g, s.n, s.mean.toFixed(4), s.sd.toFixed(4), s.sem.toFixed(4)]));
  const csv="﻿"+window.BQ.csvRows(rows);
  const blob=new Blob([csv],{type:"text/csv"});
  const a=document.createElement("a"); a.href=URL.createObjectURL(blob);
  a.download="wb_quant_normalized.csv"; a.click();
});

$("btnModeCtrl").addEventListener("click",()=>setMode("ctrl"));
$("btnModeTgt").addEventListener("click",()=>setMode("tgt"));
$("btnModeIF").addEventListener("click",()=>setMode("if"));
$("btnModeQpcr").addEventListener("click",()=>setMode("qpcr"));

/* ---------- 模式状态保存 / 恢复 ---------- */
function saveState(){
  S[mode] = { imgEl, imgW, imgH, grayCache, bgCache, sig,
              boxes: boxes.map(b=>({...b})), darkBands,
              bgRadius: +$("bgRadius").value, laneCount: +$("laneCount").value,
              pitch: +$("pitch").value, refLane: +$("refLane").value };
}
function loadState(){
  const s = S[mode] || {};
  imgEl = s.imgEl || null; imgW = s.imgW || 0; imgH = s.imgH || 0;
  grayCache = s.grayCache || null; bgCache = s.bgCache || null; sig = s.sig || null;
  boxes = (s.boxes || []).map(b=>({...b}));
  darkBands = (s.darkBands == null ? null : s.darkBands);
  if(s.bgRadius){ $("bgRadius").value = s.bgRadius; $("bgVal").textContent = s.bgRadius; }
  if(s.laneCount){ $("laneCount").value = s.laneCount; }
  if(s.pitch){ $("pitch").value = s.pitch; $("pitchVal").textContent = s.pitch; }
  if(s.refLane){ $("refLane").value = s.refLane; }
}
function applyModeUI(){
  const isCtrl = mode==="ctrl";
  const isTgt  = mode==="tgt";
  const isIF   = mode==="if";
  const isQ    = mode==="qpcr";
  const isWB   = isCtrl || isTgt;
  $("modeTag").textContent = isCtrl ? "内参" : "目标";
  $("modeTag").className = "tag " + (isCtrl ? "ctrl" : "tgt");
  $("modeHint").textContent = isCtrl
    ? "内参模式：导入内参图 → 框第一泳道 → 双击选参考泳道 → 算倍数 → 填原始上样量得到建议上样量。"
    : "目标蛋白模式：导入目标蛋白图 → 框第一泳道（泳道数与内参一致）→ 自动按「目的 ÷ 同泳道内参」得相对表达量（本模式不需要参考泳道）。";
  $("btnModeCtrl").className = "tab" + (isCtrl ? " on" : "");
  $("btnModeTgt").className  = "tab tgt" + (isTgt ? " on" : "");
  $("btnModeIF").className   = "tab iftab" + (isIF ? " on" : "");
  $("btnModeQpcr").className = "tab qpcrtab" + (isQ ? " on" : "");
  $("wbWrap").style.display   = (isIF || isQ) ? "none" : "";
  $("ifWrap").style.display   = isIF ? "" : "none";
  $("qpcrWrap").style.display = isQ ? "" : "none";
  if(isWB){
    $("btnCompute").textContent = isCtrl ? "计算归一化倍数" : "计算相对表达量";
    $("loadCard").style.display = isCtrl ? "" : "none";   // 上样量调整只在内参模式显示
    $("refRow").style.display = isCtrl ? "" : "none";     // 参考泳道只在内参模式需要
    $("groupCard").style.display = isCtrl ? "none" : "";  // 分组定量只在目标蛋白模式显示
  }
}
function renderModeResults(){
  const refRaw = clamp((+$("refLane").value)-1, 0, 99);
  if(mode==="ctrl"){
    $("resultTitle").textContent = "内参结果：area 与倍数";
    $("tgtInfo").innerHTML = "";
    if(ctrlAreas.length && ctrlFactor.length){
      const r = clamp(refRaw, 0, ctrlAreas.length-1);
      renderResult(ctrlAreas, ctrlFactor, r, null);
      drawChart(ctrlAreas, ctrlFactor, r);
      renderLoadInputs();
    } else {
      $("resultBox").innerHTML = '<span class="muted">尚未计算。</span>';
    }
  } else {
    $("resultTitle").textContent = "目标蛋白结果：相对表达量";
    if(!ctrlAreas.length){
      $("tgtInfo").innerHTML = '<div class="note">请先在 <b>内参图</b> 标签页算出内参信号积分，再回到这里处理目标蛋白图。</div>';
    } else {
      $("tgtInfo").innerHTML = '<div class="note">同泳道内参信号积分（来自内参图）：'+
        ctrlAreas.map((c,i)=>`${i+1}:${c.toFixed(0)}`).join(" ｜ ")+'</div>';
    }
    if(tgtAreas.length && ctrlAreas.length){
      renderTargetResult(tgtAreas, ctrlAreas);
      const rel = tgtAreas.map((a,i)=> ctrlAreas[i] ? a/ctrlAreas[i] : 0);
      drawChart(tgtAreas, rel, -1);
    } else {
      $("resultBox").innerHTML = '<span class="muted">尚未计算。</span>';
    }
    renderGroupInputs();
    if(groupStats && groupStats.names.length===tgtAreas.length) renderGroupResult();
  }
}
function setMode(m){
  if(m === mode){
    applyModeUI();
    if(m==='if') window.__ifOnShow?.();
    if(m==='ctrl'||m==='tgt'){if(imgEl)fitCanvas();redrawMain();drawProfile();renderModeResults()}
    return;
  }
  if(mode==="ctrl" || mode==="tgt") saveState();
  mode = m;
  drawing = false; dragStart = dragCur = null; draggingBox = -1;
  applyModeUI();
  if(mode === "if"){
    if(typeof window.__ifOnShow === "function") window.__ifOnShow();
  } else if(mode === "qpcr"){
    if(typeof window.__qpcrOnShow === "function") window.__qpcrOnShow();
  } else {
    loadState();
    if(imgEl) fitCanvas();
    redrawMain(); drawProfile(); renderModeResults();
  }
}

$("btnExport").addEventListener("click",()=>{
  if(mode==="tgt"&&!tgtAreas.length){alert("请先计算相对表达量。");return}
  if(mode==="ctrl" && !ctrlAreas.length){ alert("请先计算内参。"); return; }
  const areas = mode==="ctrl" ? ctrlAreas : (tgtAreas.length ? tgtAreas : computeAreas());
  if(mode==="tgt" && !ctrlFactor.length){ alert("请先在内参模式计算倍数，再导出目标结果。"); return; }
  const factor = ctrlFactor.length ? ctrlFactor : areas.map(a=>a/(areas[0]||1));
  let rows=[["lane","area","factor_vs_ref"]];
  areas.forEach((a,i)=> rows.push([i+1, a.toFixed(0), (factor[i]||0).toFixed(4)]));
  if(mode==="tgt"){
    rows[0].push("ctrl_area","relative_expression");
    areas.forEach((a,i)=>rows[i+1].push(
      (ctrlAreas[i]!=null ? ctrlAreas[i].toFixed(0) : ""),
      (ctrlAreas[i] ? (a/ctrlAreas[i]).toFixed(4) : "")
    ));
  }
  if(loadAdj.length === areas.length){
    rows[0].push("load_orig_ug","load_suggested_ug");
    areas.forEach((a,i)=>rows[i+1].push(loadOrig[i]!=null?loadOrig[i]:"", loadAdj[i].toFixed(1)));
  }
  const csv="﻿"+window.BQ.csvRows(rows);
  const blob=new Blob([csv],{type:"text/csv"});
  const a=document.createElement("a"); a.href=URL.createObjectURL(blob);
  a.download=(mode==="ctrl"?"wb_ctrl_factors":"wb_relative_expression")+".csv"; a.click();
});

window.addEventListener("resize",()=>{ if(imgEl){ fitCanvas(); redrawMain(); } });

// 初始化占位
applyModeUI();
main.width = 600; main.height = 340; redrawMain();
prof.width = 600; drawProfile();
drawGroupChart();
