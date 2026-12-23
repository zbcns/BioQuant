/* ===================== 免疫荧光共定位模块（③） ===================== */
(function(){
  "use strict";
  const ifCanvas = $("ifCanvas"), ictx = ifCanvas.getContext("2d");
  const ifProfile = $("ifProfileCanvas"), pctx2 = ifProfile.getContext("2d");
  const ifChan = $("ifChannelCanvas"), cctx2 = ifChan.getContext("2d");

  const PALETTE = ["#e5484d","#16a34a","#2563eb","#d97706","#8b5cf6","#0891b2"]; // 红 绿 蓝 橙 紫 青
  const DEF_NAMES = ["红 R","绿 G","蓝 B","通道 4","通道 5","通道 6"];
  const MAXDIM = 1400;

  // 通道模型：最多 6 个槽位，每个通道可单独导入图片 / 来自合并图拆分 / 来自多通道 TIFF
  let ifCh = [];
  function makeCh(i){ return { idx:i, name:DEF_NAMES[i], color:PALETTE[i], enabled:(i<3), gray:null, comp:-1, imported:false, bg:0 }; }
  function initCh(){ ifCh = []; for(let i=0;i<6;i++) ifCh.push(makeCh(i)); }
  initCh();

  let ifW=0, ifH=0, ifScale=1;
  let ifTool="scale";
  let ifScaleLine=null, ifRoiLine=null;
  let ifProf=null;            // {len,pos,chans:[{name,color,arr}]}
  let ifComposite=null;       // 缓存的合并画布（ifW×ifH）
  let ifSourceImage=null, ifExportSource=null, ifSourceMode="auto", ifImportInfo=null, ifLoadSequence=0, ifClassificationOrigin="auto", ifPickIndex=null, ifPickPreviousTool="roi";
  let dragging=false, ifDragging=null;
  let ifBgMode="none", ifBgRect=null, ifDualY=false, ifSmooth=0, ifThresh=false;

  function parseColor(hex){
    hex = (hex||"#000000").replace("#","");
    if(hex.length===3) hex = hex.split("").map(c=>c+c).join("");
    return [parseInt(hex.slice(0,2),16)||0, parseInt(hex.slice(2,4),16)||0, parseInt(hex.slice(4,6),16)||0];
  }
  function hasData(){ return ifW>0 && ifH>0; }
  function activeCh(){ return ifCh.filter(c=>c.enabled && c.gray); }
  function importedCount(){ return ifCh.filter(c=>c.imported).length; }
  function escapeHtml(s){ return String(s).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;"}[c])); }

  // 建立某通道的灰度强度数组（统一归一化到 ifW×ifH；comp<0 取亮度，否则取指定分量）
  function buildGray(im, comp){
    const off=document.createElement("canvas"); off.width=ifW; off.height=ifH;
    const o=off.getContext("2d"); o.drawImage(im,0,0,ifW,ifH);
    const d=o.getImageData(0,0,ifW,ifH).data;
    const g=new Float32Array(ifW*ifH);
    for(let i=0,p=0;i<g.length;i++,p+=4){
      g[i] = comp<0 ? (0.299*d[p]+0.587*d[p+1]+0.114*d[p+2]) : d[p+comp];
    }
    return g;
  }

  // 重建合并画布（启用通道按各自颜色叠加）
  function rebuildComposite(){
    if(!hasData()){ ifComposite=null; return; }
    if(ifSourceImage){const original=document.createElement("canvas");original.width=ifW;original.height=ifH;original.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(ifSourceImage.rgba),ifW,ifH),0,0);ifComposite=original;return;}
    const c=document.createElement("canvas"); c.width=ifW; c.height=ifH;
    const g=c.getContext("2d"); const img=g.createImageData(ifW,ifH); const out=img.data;
    for(let p=0;p<out.length;p+=4) out[p+3]=255;
    for(const ch of ifCh){
      if(!ch.enabled || !ch.gray) continue;
      const cr=parseColor(ch.color);
      for(let i=0,p=0;i<ch.gray.length;i++,p+=4){
        out[p]   = Math.min(255, out[p]   + ch.gray[i]*cr[0]/255);
        out[p+1] = Math.min(255, out[p+1] + ch.gray[i]*cr[1]/255);
        out[p+2] = Math.min(255, out[p+2] + ch.gray[i]*cr[2]/255);
      }
    }
    g.putImageData(img,0,0);
    ifComposite=c;
  }

  function ifFit(){
    if(!hasData()) return;
    const maxW=1000;
    ifScale=Math.min(1, maxW/ifW);
    ifCanvas.width=Math.max(1,Math.round(ifW*ifScale));
    ifCanvas.height=Math.max(1,Math.round(ifH*ifScale));
  }
  function ifRedraw(){
    $("ifExportRoi").disabled=!ifExportSource||!ifRoiLine||Math.hypot(ifRoiLine.x1-ifRoiLine.x0,ifRoiLine.y1-ifRoiLine.y0)<1e-9;
    if(!hasData()){
      ictx.fillStyle="#1a1a1a"; ictx.fillRect(0,0,ifCanvas.width,ifCanvas.height);
      ictx.fillStyle="#9aa0a6"; ictx.font="14px sans-serif";
      ictx.fillText("请先导入合并 IF 图，自动识别可见颜色",14,26); return;
    }
    ictx.clearRect(0,0,ifCanvas.width,ifCanvas.height);
    if(ifComposite) ictx.drawImage(ifComposite,0,0,ifCanvas.width,ifCanvas.height);
    else { ictx.fillStyle="#101010"; ictx.fillRect(0,0,ifCanvas.width,ifCanvas.height); }
    if(ifScaleLine){
      const L=ifScaleLine, s=ifScale;
      ictx.strokeStyle="#ffd400"; ictx.lineWidth=2;
      ictx.beginPath(); ictx.moveTo(L.x0*s,L.y0*s); ictx.lineTo(L.x1*s,L.y1*s); ictx.stroke();
      ictx.fillStyle="#ffd400"; ictx.font="bold 12px sans-serif";
      ictx.fillText("标尺", (L.x0*s+L.x1*s)/2-12, (L.y0*s+L.y1*s)/2-6);
    }
    if(ifRoiLine){
      const L=ifRoiLine, s=ifScale;
      ictx.strokeStyle="#00e5ff"; ictx.lineWidth=2;
      ictx.beginPath(); ictx.moveTo(L.x0*s,L.y0*s); ictx.lineTo(L.x1*s,L.y1*s); ictx.stroke();
      ictx.fillStyle="#00e5ff"; ictx.font="bold 12px sans-serif";
      ictx.fillText("ROI", (L.x0*s+L.x1*s)/2-10, (L.y0*s+L.y1*s)/2-6);
    }
    if(ifBgRect && ifBgMode==="roi"){
      const R=ifBgRect, s=ifScale;
      ictx.strokeStyle="#39d353"; ictx.lineWidth=2; ictx.setLineDash([6,4]);
      ictx.strokeRect(Math.min(R.x0,R.x1)*s, Math.min(R.y0,R.y1)*s, Math.abs(R.x1-R.x0)*s, Math.abs(R.y1-R.y0)*s);
      ictx.setLineDash([]);
      ictx.fillStyle="#39d353"; ictx.font="bold 12px sans-serif";
      ictx.fillText("背景区", Math.min(R.x0,R.x1)*s+4, Math.min(R.y0,R.y1)*s-4);
    }
    if(ifScaleLine && +$("ifKnown").value>0){
      const len=Math.hypot(ifScaleLine.x1-ifScaleLine.x0, ifScaleLine.y1-ifScaleLine.y0);
      const umpp=(+$("ifKnown").value)/Math.max(1,len);
      ictx.fillStyle="rgba(255,255,255,.85)"; ictx.font="12px sans-serif";
      ictx.fillText("比例尺 "+umpp.toFixed(4)+" μm/px", 10, ifCanvas.height-10);
    }
  }

  // Display colors can be detected or explicitly calibrated from source pixels.
  function currentDefinitions(){return ifCh.filter(ch=>ch.imported&&ch.gray).map(ch=>({name:ch.name,color:ch.color,enabled:ch.enabled,referenceSample:ch.referenceSample??null}));}
  function renderChList(){
    const host=$("ifChList");host.innerHTML="";
    const present=ifCh.filter(ch=>ch.imported&&ch.gray);
    if(!present.length){host.innerHTML='<p class="muted">尚未识别到可见颜色；可使用红紫校正 / 增加颜色后从图中取色，或切换 RGB 分量。弱信号可降低识别门槛。</p>';return;}
    for(const ch of present){
      const row=document.createElement("div");row.className="if-chrow";row.dataset.channel=String(ch.idx);row.dataset.matchedPixels=String(ch.matchedPixels??0);
      const en=document.createElement("label");en.className="ch-en";
      const cb=document.createElement("input");cb.type="checkbox";cb.checked=ch.enabled;cb.setAttribute('aria-label',ch.name+' 用于分析');
      cb.addEventListener("change",()=>{ch.enabled=cb.checked;refreshAnalysis();});en.append(cb,document.createTextNode("分析"));
      const nm=document.createElement("input");nm.type="text";nm.className="if-name";nm.value=ch.name;nm.maxLength=40;nm.title="可手动填写显示颜色 / 通道名称，名称不改变像素分类";
      nm.addEventListener("input",()=>{ch.name=nm.value;if(ifClassificationOrigin==='manual')ifImportInfo.manualTargets=currentDefinitions();refreshAnalysis();});
      const col=document.createElement("input");col.type="color";col.value=ch.color;col.title=ifSourceMode==='auto'?"调整参考色并重新分类；也可从图中取色":"曲线显示颜色（不改变 RGB 数值）";
      col.addEventListener("change",()=>{const old=ch.color;try{if(ifSourceMode==='auto'){const defs=currentDefinitions();defs[present.indexOf(ch)].color=col.value;applyVisibleDefinitions(defs,'manual','参考色已更新');}else{ch.color=col.value;refreshAnalysis();}}catch(error){col.value=old;$("ifImportStatus").textContent='颜色设置未应用：'+error.message;}});
      const st=document.createElement("span");st.className="ch-status ok";st.textContent=ifSourceMode==='auto'?(ifClassificationOrigin==='manual'?'手动设定':'已识别')+' · 匹配 '+(ch.matchedPixels??0)+' 像素':"已导入 · RGB 分量";
      row.append(en,nm,col,st);
      if(ifSourceMode==='auto'){
        const pick=document.createElement('button');pick.className='ch-pick-btn';pick.textContent='图中取色';pick.addEventListener('click',()=>startColorPick(ch.idx));
        const remove=document.createElement('button');remove.className='ch-remove-btn';remove.textContent='删除';remove.addEventListener('click',()=>{try{const defs=currentDefinitions();if(defs.length<=1)throw Error('至少保留一个颜色候选');defs.splice(present.indexOf(ch),1);applyVisibleDefinitions(defs,'manual','颜色候选已删除');}catch(error){$("ifImportStatus").textContent=error.message;}});row.append(pick,remove);
      }
      host.append(row);
    }
  }
  function colorSettings(){
    const minValue=$("ifColorMinValue").valueAsNumber,minSaturation=$("ifColorMinSat").valueAsNumber/100,toleranceDeg=$("ifColorTolerance").valueAsNumber;
    if(!Number.isFinite(minValue)||minValue<0||minValue>255||!Number.isFinite(minSaturation)||minSaturation<0||minSaturation>1||!Number.isFinite(toleranceDeg)||toleranceDeg<1||toleranceDeg>45)throw Error('请检查颜色识别亮度、饱和度和色相容差');
    return {minValue,minSaturation,toleranceDeg};
  }
  function classifiedDefinitions(defs){
    const targets=defs.map((d,i)=>({id:'D'+i,name:d.name,color:d.color})),classified=window.BioQuantMerged.colorRegions(ifSourceImage,targets,colorSettings()),counts=new Uint32Array(defs.length);
    for(const value of classified.assignments)if(value)counts[value-1]++;
    const next=Array.from({length:6},(_,i)=>makeCh(i));next.forEach(ch=>ch.enabled=false);
    defs.forEach((d,i)=>Object.assign(next[i],{name:d.name,color:d.color,enabled:d.enabled!==false,imported:true,gray:new Float32Array(classified.channels[i].data),bg:0,comp:-1,matchedPixels:counts[i],referenceSample:d.referenceSample??null,sourceKind:'display-color'}));return next;
  }
  function manualStatus(message){
    const present=ifCh.filter(ch=>ch.imported);$("ifImportStatus").textContent=(message||'手动参考颜色')+'；'+present.map(ch=>ch.name+'：匹配 '+(ch.matchedPixels??0)+' 像素').join('；')+'。未匹配为 0，不代表恢复原始标记；可分别从图中取色校正。';
  }
  function applyVisibleDefinitions(defs,origin='manual',message='手动参考颜色已应用'){
    if(!ifSourceImage)throw Error('请先导入合并 IF 图');if(ifSourceMode!=='auto')throw Error('请先切换到自动识别可见颜色模式');if(!defs.length||defs.length>6)throw Error('颜色候选数量须为 1–6');
    const next=classifiedDefinitions(defs);ifCh=next;ifClassificationOrigin=origin;ifImportInfo={...ifImportInfo,classificationOrigin:origin,settings:colorSettings(),manualTargets:currentDefinitions()};ifPickIndex=null;if(ifTool==='pick')setIfTool(ifPickPreviousTool);
    ifCh.filter(ch=>ch.imported).forEach(ch=>ch.sourceKind='display-color-manual');renderChList();refreshAnalysis();manualStatus(message);
  }
  function classifyVisibleColors(){
    const defs=currentDefinitions(),next=classifiedDefinitions(defs);ifCh=next;ifImportInfo.settings=colorSettings();if(ifClassificationOrigin==='manual')ifCh.filter(c=>c.imported).forEach(ch=>ch.sourceKind='display-color-manual');
  }
  function startColorPick(index){
    if(!ifSourceImage)return;ifPickPreviousTool=ifTool==='pick'?'roi':ifTool;ifPickIndex=index;ifTool='pick';dragging=false;ifDragging=null;
    $("ifHint").textContent='请点击原合并图中属于“'+ifCh[index].name+'”的代表性颜色像素。取色不改变原图。';ifCanvas.style.cursor='crosshair';
  }
  function pickSourceColor(point){
    const index=ifPickIndex,x=Math.max(0,Math.min(ifW-1,Math.floor(point.x))),y=Math.max(0,Math.min(ifH-1,Math.floor(point.y))),p=(y*ifW+x)*4,rgb=Array.from(ifSourceImage.rgba.slice(p,p+3)),hsv=window.BioQuantMerged.rgbToHsv(...rgb);
    if(hsv.h===null||hsv.v===0)throw Error('此点是灰 / 白 / 黑，没有可区分的色相。请点击有明显红色或紫色的像素。');
    const normalized=rgb.map(v=>Math.round(v*255/hsv.v)),hex='#'+normalized.map(v=>v.toString(16).padStart(2,'0')).join('');
    const defs=currentDefinitions(),selected=ifCh.filter(ch=>ch.imported).findIndex(ch=>ch.idx===index);if(selected<0)throw Error('取色候选已变化，请重新选择');
    defs[selected].color=hex;defs[selected].referenceSample={x,y,rgb,hue:hsv.h};
    const oldValue=$("ifColorMinValue").value,oldSat=$("ifColorMinSat").value;
    const nextValue=Math.min(Number(oldValue),hsv.v),nextSat=Math.min(Number(oldSat),hsv.s*100);$("ifColorMinValue").value=nextValue;$("ifColorMinSat").value=nextSat;
    try{applyVisibleDefinitions(defs,'manual','已从图中取色（RGB '+rgb.join(',')+'）'+(nextValue<Number(oldValue)||nextSat<Number(oldSat)?'，识别门槛已降低以包含取色像素':''));setIfTool(ifPickPreviousTool);}catch(error){$("ifColorMinValue").value=oldValue;$("ifColorMinSat").value=oldSat;throw error;}
  }
  function refreshAnalysis(){
    refreshPreview();populateHeatSelects();computeBackground();
    if(ifProf&&ifRoiLine){ifProf=sampleAlongLine(ifRoiLine);drawProfile();computeColoc();if(lpFromProfile)importFromProfile();}
    ifRedraw();
  }
  function applySourceMode(resetLines=false){
    if(!ifSourceImage)return;
    const requested=$("ifColorMode").value;
    const settings=colorSettings();let detected=null,next=Array.from({length:6},(_,i)=>makeCh(i));next.forEach(ch=>ch.enabled=false);
    if(requested==='auto'){
      detected=window.BioQuantIFColors.detectColors(ifSourceImage,{...settings,hueToleranceDeg:settings.toleranceDeg,maxColors:6});
      const classified=window.BioQuantMerged.colorRegions(ifSourceImage,detected.colors,settings),counts=new Uint32Array(detected.colors.length);
      for(const value of classified.assignments)if(value)counts[value-1]++;
      detected.colors.forEach((item,i)=>Object.assign(next[i],{name:item.name,color:item.color,gray:new Float32Array(classified.channels[i].data),enabled:true,imported:true,comp:-1,bg:0,sourceKind:'display-color',detectedPixels:item.pixels,matchedPixels:counts[i]}));
    }else{
      for(let c=0;c<3;c++){const values=new Float32Array(ifW*ifH);for(let p=0;p<values.length;p++)values[p]=ifSourceImage.rgba[p*4+c];Object.assign(next[c],{name:['红 R','绿 G','蓝 B'][c],color:['#ff0000','#00ff00','#0000ff'][c],gray:values,enabled:true,imported:true,comp:c,bg:0,sourceKind:'rgb-component'});}
    }
    ifCh=next;ifSourceMode=requested;ifClassificationOrigin=requested; ifPickIndex=null;if(ifTool==='pick')setIfTool('roi');ifImportInfo={...ifImportInfo,mode:requested,classificationOrigin:requested,settings,detected,manualTargets:null};
    if(resetLines){if(lpFromProfile)clearLp('新图已导入，请重新画分析线并提取全部通道。');ifScaleLine=null;ifRoiLine=null;ifProf=null;ifBgRect=null;ifBgMode='none';$("ifBgMode").value='none';$("ifPreview").value='merge';}
    if(requested==='auto'){ifBgMode='none';$("ifBgMode").value='none';ifBgRect=null;}
    $("ifBgMode").disabled=requested==='auto';$("ifBg").disabled=requested==='auto';$("ifAnalyze").textContent=requested==='auto'?"③ 提取颜色沿线分布":"③ 提取 RGB 强度与描述指标";$("ifBgPick").style.display=requested==='rgb'&&ifBgMode==='roi'?'':'none';
    for(const id of ['ifHeatBtn','ifHeatPng'])$(id).disabled=requested==='auto';for(const id of ['ifRedPurple','ifAddColor'])$(id).disabled=requested!=='auto';
    $("ifHeatCanvas").getContext('2d').clearRect(0,0,$("ifHeatCanvas").width,$("ifHeatCanvas").height);$("ifHeatInfo").textContent=requested==='auto'?'显示颜色分类不生成共定位热图':'尚未生成';
    rebuildComposite();renderChList();refreshPreview();populateHeatSelects();computeBackground();ifFit();ifRedraw();updateScaleInfo();
    if(ifProf&&ifRoiLine)ifProf=sampleAlongLine(ifRoiLine);drawProfile();computeColoc();if(lpFromProfile&&ifProf)importFromProfile();
    const info=ifImportInfo,resize=info.originalWidth!==ifW||info.originalHeight!==ifH?'；线剖面预览重采样为 '+ifW+' × '+ifH:'';
    $("ifImportStatus").textContent=info.name+'：'+info.originalWidth+' × '+info.originalHeight+resize+'；'+(requested==='auto'?'已识别 '+detected.colors.length+' 种可见颜色：'+detected.colors.map(c=>c.name).join('、')+(detected.warnings.length?'。'+detected.warnings.join('；'):''):'已读取 R / G / B 分量（合并图数值，不代表独立荧光标记）');
  }
  async function importMergedSource(file){
    const token=++ifLoadSequence;$("ifImportStatus").textContent='正在读取 '+file.name+' 并识别颜色…';
    try{
      const input=await window.BioQuantImport.readMerged(file);if(token!==ifLoadSequence)return;
      const ratio=Math.min(1,MAXDIM/Math.max(input.w,input.h)),w=Math.max(1,Math.round(input.w*ratio)),h=Math.max(1,Math.round(input.h*ratio));
      let rgba=input.rgba;
      if(w!==input.w||h!==input.h){const src=document.createElement('canvas');src.width=input.w;src.height=input.h;src.getContext('2d').putImageData(new ImageData(input.rgba,input.w,input.h),0,0);const dst=document.createElement('canvas');dst.width=w;dst.height=h;const dc=dst.getContext('2d');dc.imageSmoothingEnabled=false;dc.drawImage(src,0,0,w,h);rgba=dc.getImageData(0,0,w,h).data;}
      // Validate color settings and detection before replacing the active source.
      const settings=colorSettings();if($("ifColorMode").value==='auto')window.BioQuantIFColors.detectColors({w,h,rgba},{...settings,hueToleranceDeg:settings.toleranceDeg,maxColors:6});
      ifW=w;ifH=h;ifSourceImage={w,h,rgba};ifExportSource={w:input.w,h:input.h,rgba:input.rgba};ifImportInfo={name:file.name,originalWidth:input.w,originalHeight:input.h,source:input.source};applySourceMode(true);$("ifRoiExportStatus").textContent='画好分析线后可保存 '+input.w+' × '+input.h+' PNG（原始尺寸、8 位显示颜色）。';
    }catch(error){if(token===ifLoadSequence)$("ifImportStatus").textContent='导入失败：'+error.message+'。原有图片与结果保留，可重新选择文件。';}
  }

  // 把一张图写入某通道（comp<0 亮度；合并图拆分用 0/1/2）
  function assignChannel(ch, im, comp){
    if(!hasData()){
      ifW=im.width; ifH=im.height;
      if(Math.max(ifW,ifH)>MAXDIM){ const s=MAXDIM/Math.max(ifW,ifH); ifW=Math.round(ifW*s); ifH=Math.round(ifH*s); }
    }
    ch.gray=buildGray(im, comp); ch.comp=comp; ch.imported=true;
    ifScaleLine=null; ifRoiLine=null; ifProf=null;
    rebuildComposite(); refreshPreview(); ifFit(); ifRedraw(); drawChannelPreview();
    populateHeatSelects(); computeBackground();
    $("ifColoc").innerHTML='<span class="muted">尚未分析。</span>';
    updateScaleInfo();
  }

  function refreshPreview(){
    const sel=$("ifPreview"); const cur=sel.value; const opts=[];
    opts.push('<option value="merge">合并</option>');
    ifCh.forEach((ch,i)=>{ if(ch.imported&&ch.gray)opts.push('<option value="c'+i+'">'+escapeHtml(ch.name)+'通道</option>'); });
    sel.innerHTML=opts.join("");
    let keep=cur; if(cur && opts.join("").indexOf('value="'+cur+'"')<0) keep="merge";
    sel.value = keep||"merge";
    drawChannelPreview();
  }

  function drawChannelPreview(){
    if(!hasData()){ cctx2.clearRect(0,0,ifChan.width,ifChan.height); return; }
    const sel=$("ifPreview").value;
    const cw=Math.min(240, ifW), chh=Math.max(1,Math.round(ifH*cw/ifW));
    ifChan.width=cw; ifChan.height=chh;
    cctx2.clearRect(0,0,cw,chh);
    if(sel==="merge"){ if(ifComposite) cctx2.drawImage(ifComposite,0,0,cw,chh); return; }
    const idx=parseInt(sel.slice(1),10); const ch=ifCh[idx];
    if(!ch || !ch.gray){ return; }
    const off=document.createElement("canvas"); off.width=ifW; off.height=ifH;
    const o=off.getContext("2d"); const img=o.createImageData(ifW,ifH); const d=img.data;
    const previewColor=parseColor(ch.color);
    for(let i=0,p=0;i<ch.gray.length;i++,p+=4){const v=ch.gray[i];d[p]=v*previewColor[0]/255;d[p+1]=v*previewColor[1]/255;d[p+2]=v*previewColor[2]/255;d[p+3]=255;}
    o.putImageData(img,0,0); cctx2.drawImage(off,0,0,cw,chh);
  }

  function sampleGray(g,x,y){
    x=Math.max(0,Math.min(ifW-1,x));y=Math.max(0,Math.min(ifH-1,y));
    const x0=Math.floor(x), y0=Math.floor(y);
    const x1=Math.min(ifW-1,x0+1), y1=Math.min(ifH-1,y0+1);
    const fx=x-x0, fy=y-y0;
    const I=(yy,xx)=>yy*ifW+xx;
    const a00=I(y0,x0),a10=I(y0,x1),a01=I(y1,x0),a11=I(y1,x1);
    return g[a00]*(1-fx)*(1-fy)+g[a10]*fx*(1-fy)+g[a01]*(1-fx)*fy+g[a11]*fx*fy;
  }
  function sampleAlongLine(L){
    const dx=L.x1-L.x0, dy=L.y1-L.y0;
    const len=Math.hypot(dx,dy);
    const n=Math.max(2, Math.round(len));
    const pos=[], chans=[];
    for(const ch of activeCh()){
      const arr=new Float32Array(n+1);
      for(let k=0;k<=n;k++){ const t=k/n, x=L.x0+dx*t, y=L.y0+dy*t; arr[k]=sampleGray(ch.gray,x,y)-ch.bg; }
      chans.push({id:'C'+ch.idx,name:ch.name,color:ch.color,background:ch.bg,sourceKind:ch.sourceKind,arr});
    }
    for(let k=0;k<=n;k++) pos.push((k/n)*len);
    return {len,pos,chans};
  }

  function pearson(a,bb){
    const n=a.length; if(n<2) return NaN;
    let ma=0,mb=0; for(let i=0;i<n;i++){ma+=a[i];mb+=bb[i];} ma/=n;mb/=n;
    let num=0,da=0,db=0;
    for(let i=0;i<n;i++){const x=a[i]-ma,y=bb[i]-mb;num+=x*y;da+=x*x;db+=y*y;}
    const den=Math.sqrt(da*db); return den===0?NaN:num/den;
  }
  function manders(a,bb,thr){
    let m1=0,sumA=0,m2=0,sumB=0; const n=a.length;
    for(let i=0;i<n;i++){
      const va=Math.max(0,a[i]),vb=Math.max(0,bb[i]);
      if(va>thr)sumA+=va;if(vb>thr)sumB+=vb;
      if(va>thr&&vb>thr){m1+=va;m2+=vb;}
    }
    return {m1: sumA?m1/sumA:null, m2: sumB?m2/sumB:null};
  }

  // ---------- 背景扣除 ----------
  function computeBackground(){
    if(!hasData()){ $("ifBgInfo").textContent="未扣除"; return; }
    if(ifBgMode==="none"){ ifCh.forEach(c=>c.bg=0); $("ifBgInfo").textContent="未扣除"; return; }
    if(ifBgMode==="roi"){
      if(!ifBgRect){ ifCh.forEach(c=>c.bg=0); $("ifBgInfo").textContent="未框选背景区"; return; }
      const X0=Math.floor(Math.min(ifBgRect.x0,ifBgRect.x1)), X1=Math.ceil(Math.max(ifBgRect.x0,ifBgRect.x1));
      const Y0=Math.floor(Math.min(ifBgRect.y0,ifBgRect.y1)), Y1=Math.ceil(Math.max(ifBgRect.y0,ifBgRect.y1));
      for(const ch of ifCh){ if(!ch.enabled||!ch.gray){ch.bg=0;continue;} let s=0,cnt=0; for(let y=Y0;y<=Y1;y++) for(let x=X0;x<=X1;x++){ if(x<0||y<0||x>=ifW||y>=ifH)continue; s+=ch.gray[y*ifW+x]; cnt++; } ch.bg=cnt?s/cnt:0; }
      $("ifBgInfo").textContent="已按框选区扣除"; return;
    }
    for(const ch of ifCh){ if(!ch.enabled||!ch.gray){ch.bg=0;continue;}
      if(ifBgMode==="mean"){ let s=0; for(let i=0;i<ch.gray.length;i++) s+=ch.gray[i]; ch.bg=s/ch.gray.length; }
      else { const arr=Array.from(ch.gray).sort((x,y)=>x-y); const m=arr.length; ch.bg = m%2? arr[(m-1)/2] : (arr[m/2-1]+arr[m/2])/2; }
    }
    $("ifBgInfo").textContent = ifBgMode==="mean" ? "已按全局平均扣除" : "已按全局中位数扣除";
  }
  function smoothInPlace(a,win){ if(win<=0) return a; const out=new Float32Array(a.length); for(let i=0;i<a.length;i++){ let s=0,c=0; for(let j=-win;j<=win;j++){ const k=i+j; if(k>=0&&k<a.length){ s+=a[k]; c++; } } out[i]=c?s/c:0; } for(let i=0;i<a.length;i++) a[i]=out[i]; return a; }

  // ---------- 热力图配色 (magma) ----------
  function magma(t){ t=Math.max(0,Math.min(1,t)); const stops=[[0,0,4],[34,12,74],[76,25,101],[156,23,158],[221,81,96],[252,145,58],[252,206,115],[252,253,191]]; const x=t*(stops.length-1); const i=Math.floor(x); const f=x-i; const a=stops[i], b=stops[Math.min(stops.length-1,i+1)]; return [Math.round(a[0]+(b[0]-a[0])*f),Math.round(a[1]+(b[1]-a[1])*f),Math.round(a[2]+(b[2]-a[2])*f)]; }
  function drawColorbar(hx,W,H){ const bw=Math.min(180,W-20), bh=10, bx=W-bw-10, by=H-22; for(let i=0;i<bw;i++){ const c=magma(i/(bw-1)); hx.fillStyle="rgb("+c[0]+","+c[1]+","+c[2]+")"; hx.fillRect(bx+i,by,1,bh); } hx.fillStyle="#fff"; hx.font="10px sans-serif"; hx.fillText("0",bx,by-3); hx.fillText("1",bx+bw-8,by-3); hx.fillText("归一化强度乘积（显示）",bx,by-15); }
  function exportCanvasPng(cv,name){ const a=document.createElement("a"); a.href=cv.toDataURL("image/png"); a.download=name; a.click(); }

  function umPerPx(){
    if(ifScaleLine && +$("ifKnown").value>0){
      const len=Math.hypot(ifScaleLine.x1-ifScaleLine.x0, ifScaleLine.y1-ifScaleLine.y0);
      return {v:(+$("ifKnown").value)/Math.max(1,len), scaled:true};
    }
    return {v:1, scaled:false};
  }
  function drawProfile(){
    ifProfile.width = Math.max(1, ifProfile.clientWidth || 600);
    const w=ifProfile.width, h=240; ifProfile.height=h;
    pctx2.clearRect(0,0,w,h);
    if(!ifProf || !ifProf.pos || !ifProf.pos.length) return;
    const sc=umPerPx();
    const xs=ifProf.pos.map(p=>p*sc.v);
    const xmax=Math.max(1e-9, Math.max.apply(null,xs));
    const padL=52, padR=ifDualY?46:12, padT=16, padB=34;
    const pw=w-padL-padR, ph=h-padT-padB;
    const X=v=>padL+(v/xmax)*pw;
    // Smooth a copy for display; the measured profile and exported values stay unchanged.
    const chans=ifProf.chans.map(c=>({...c,arr:smoothInPlace(c.arr.slice(),ifSmooth)}));
    const maxs=chans.map(c=>{let m=1e-9;for(const v of c.arr)m=Math.max(m,Math.abs(v));return m;});
    let ymin=0,ymax=1e-9;
    for(let ci=0;ci<chans.length;ci++)for(const v of chans[ci].arr){const shown=ifDualY?v/maxs[ci]:v;ymin=Math.min(ymin,shown);ymax=Math.max(ymax,shown);}
    const Y=v=>padT+(ymax-v)/(ymax-ymin)*ph;
    const Yfor=(ci,v)=>Y(ifDualY?v/maxs[ci]:v);
    // 网格
    pctx2.strokeStyle="#eef1f5"; pctx2.lineWidth=1;
    for(let g=0;g<=4;g++){ const yy=padT+ph*g/4; pctx2.beginPath(); pctx2.moveTo(padL,yy); pctx2.lineTo(padL+pw,yy); pctx2.stroke(); }
    // 坐标轴
    pctx2.strokeStyle="#cbd2da"; pctx2.lineWidth=1.2;
    pctx2.beginPath(); pctx2.moveTo(padL,padT); pctx2.lineTo(padL,padT+ph); pctx2.lineTo(padL+pw,padT+ph); pctx2.stroke();
    // Y 刻度
    pctx2.fillStyle="#6b7280"; pctx2.font="11px sans-serif"; pctx2.textAlign="right"; pctx2.textBaseline="middle";
    for(let g=0;g<=4;g++){ const val=ymax-(ymax-ymin)*g/4, yy=padT+ph*g/4; pctx2.fillText(ifDualY?(val*100).toFixed(0)+"%" : Math.round(val), padL-6, yy); }
    pctx2.textAlign="left"; pctx2.textBaseline="alphabetic";
    // X 刻度
    pctx2.fillText("0", padL-4, padT+ph+16);
    pctx2.fillText(xmax.toFixed(1)+(sc.scaled?" μm":" px"), Math.max(padL,pw+padL-44), padT+ph+16);
    // 轴标题
    pctx2.save(); pctx2.translate(14,padT+ph/2); pctx2.rotate(-Math.PI/2); pctx2.textAlign="center"; pctx2.fillText(ifDualY?"相对强度(%)":ifSourceMode==='auto'?"显示颜色亮度 (0–255)":"扣背景 RGB 强度",0,0); pctx2.restore();
    pctx2.textAlign="center"; pctx2.fillText(sc.scaled?"位置 (μm)":"位置 (px)", padL+pw/2, h-6); pctx2.textAlign="left";
    if(ifDualY){ pctx2.save(); pctx2.translate(w-13,padT+ph/2); pctx2.rotate(Math.PI/2); pctx2.textAlign="center"; pctx2.fillText("相对强度(%)",0,0); pctx2.restore(); }
    // 阈值线
    if(ifThresh && !ifDualY && +$("ifBg").value>=ymin && +$("ifBg").value<=ymax){ const tv=+$("ifBg").value; const yy=Y(tv); pctx2.strokeStyle="#f59e0b"; pctx2.lineWidth=1.2; pctx2.setLineDash([5,4]); pctx2.beginPath(); pctx2.moveTo(padL,yy); pctx2.lineTo(padL+pw,yy); pctx2.stroke(); pctx2.setLineDash([]); pctx2.fillStyle="#f59e0b"; pctx2.fillText("阈值 "+tv, padL+4, yy-3); }
    // 曲线
    for(let ci=0;ci<chans.length;ci++){ const cc=chans[ci]; pctx2.strokeStyle=cc.color; pctx2.lineWidth=1.8; pctx2.beginPath(); for(let i=0;i<xs.length;i++){ const y=Yfor(ci,cc.arr[i]); if(i===0)pctx2.moveTo(X(xs[i]),y); else pctx2.lineTo(X(xs[i]),y); } pctx2.stroke(); }
    // 图例
    let lx=padL+6;
    for(const cc of chans){ pctx2.fillStyle=cc.color; pctx2.fillRect(lx,padT+2,12,4); pctx2.fillStyle="#1f2329"; pctx2.fillText(cc.name,lx+16,padT+6); lx+=16+pctx2.measureText(cc.name).width+16; }
  }
  function computeColoc(){
    if(ifSourceImage&&ifSourceMode==='auto'){$("ifColoc").innerHTML='<p class="muted">当前为显示颜色沿线分布。颜色经色相互斥分类，不能据此恢复原始荧光通道或计算生物共定位系数；不输出这些分类掩膜的 Pearson / Manders。</p>';return;}
    if(!ifProf || !ifProf.pos || !ifProf.pos.length){ $("ifColoc").innerHTML='<span class="muted">尚未分析。</span>'; return; }
    const chs=ifProf.chans; const thr=+$("ifBg").value;
    if(chs.length<2){ $("ifColoc").innerHTML='<span class="muted">请至少导入并启用两个通道。</span>'; return; }
    const fmt=v=>Number.isFinite(v)?v.toFixed(3):"—";
    let html='<table><tr><th>通道对（沿线）</th><th>Pearson r</th><th>阈值 Manders tM1</th><th>阈值 Manders tM2</th></tr>';
    for(let i=0;i<chs.length;i++) for(let j=i+1;j<chs.length;j++){
      const r=pearson(chs[i].arr,chs[j].arr); const m=manders(chs[i].arr,chs[j].arr,thr);
      html+='<tr><td>'+escapeHtml(chs[i].name)+'–'+escapeHtml(chs[j].name)+'</td>'
        +'<td>'+fmt(r)+'</td><td>'+fmt(m.m1)+'</td><td>'+fmt(m.m2)+'</td></tr>';
    }
    html+='</table>';
    $("ifColoc").innerHTML=html;
  }
  function populateHeatSelects(){
    const a=$("ifHeatA"), b=$("ifHeatB"); if(!a||!b) return;
    const act=ifCh.map((c,i)=>({c,i})).filter(o=>o.c.enabled && o.c.gray);
    const opt=act.map(o=>'<option value="'+o.i+'">'+escapeHtml(o.c.name)+'</option>').join("");
    a.innerHTML=opt; b.innerHTML=opt;
    if(act.length>1) b.selectedIndex=1;
  }
  function drawHeatmap(){
    if(ifSourceMode==='auto'){$("ifHeatInfo").textContent='显示颜色分类不生成共定位热图';return;}
    const a=$("ifHeatA"), b=$("ifHeatB"); if(!a||!b) return;
    const ai=+a.value, bi=+b.value; const ca=ifCh[ai], cb=ifCh[bi];
    if(!ca||!cb||!ca.gray||!cb.gray){ $("ifHeatInfo").textContent="请先选择两个已导入通道"; return; }
    computeBackground();
    const W=ifW, H=ifH;
    const off=document.createElement("canvas"); off.width=W; off.height=H; const o=off.getContext("2d");
    const img=o.createImageData(W,H); const d=img.data;
    let ma=1e-9, mb=1e-9;
    for(let i=0;i<ca.gray.length;i++){ const va=Math.max(0,ca.gray[i]-ca.bg); const vb=Math.max(0,cb.gray[i]-cb.bg); if(va>ma)ma=va; if(vb>mb)mb=vb; }
    let sum=0, cnt=0;
    for(let i=0,p=0;i<ca.gray.length;i++,p+=4){ const va=Math.max(0,ca.gray[i]-ca.bg)/ma; const vb=Math.max(0,cb.gray[i]-cb.bg)/mb; const ov=va*vb; sum+=ov; cnt++; const c=magma(ov); d[p]=c[0]; d[p+1]=c[1]; d[p+2]=c[2]; d[p+3]=255; }
    o.putImageData(img,0,0);
    const cv=$("ifHeatCanvas"); const maxW=1000; const s=Math.min(1, maxW/W); cv.width=Math.round(W*s); cv.height=Math.round(H*s);
    const hx=cv.getContext("2d"); hx.clearRect(0,0,cv.width,cv.height); hx.drawImage(off,0,0,cv.width,cv.height);
    drawColorbar(hx, cv.width, cv.height);
    const mean=cnt?sum/cnt:0;
    $("ifHeatInfo").textContent="本图归一化强度乘积均值（仅显示） = "+mean.toFixed(4)+"　通道："+ca.name+" × "+cb.name;
  }
  function ifAnalyze(){
    if(!hasData()){ alert("请先导入荧光通道图。"); return; }
    if(activeCh().length===0){ alert("请至少导入并启用一个通道。"); return; }
    if(!ifRoiLine){ alert("请先用「分析线」在图上拖一条 ROI 线。"); return; }
    computeBackground();
    ifProf=sampleAlongLine(ifRoiLine);
    drawProfile(); computeColoc();if($("lpAutoSync").checked)importFromProfile();
  }
  function updateScaleInfo(){
    if(ifScaleLine && +$("ifKnown").value>0){
      const len=Math.hypot(ifScaleLine.x1-ifScaleLine.x0, ifScaleLine.y1-ifScaleLine.y0);
      const umpp=(+$("ifKnown").value)/Math.max(1,len);
      $("ifScaleInfo").textContent="已标定 "+umpp.toFixed(4)+" μm/px";
    } else $("ifScaleInfo").textContent="尚未标定";
  }
  function canvasPos(ev){
    const rect=ifCanvas.getBoundingClientRect();
    const x=(ev.clientX-rect.left)*(ifCanvas.width/rect.width);
    const y=(ev.clientY-rect.top)*(ifCanvas.height/rect.height);
    return {x:x/ifScale, y:y/ifScale};
  }
  ifCanvas.addEventListener("pointerdown",ev=>{
    if(!hasData()) return; ev.preventDefault();
    const p=canvasPos(ev);if(ifTool==='pick'){try{pickSourceColor(p);}catch(error){$('ifImportStatus').textContent='取色未应用：'+error.message;}return;}dragging=true;
    if(ifTool==="scale"){ ifScaleLine={x0:p.x,y0:p.y,x1:p.x,y1:p.y}; ifDragging=ifScaleLine; }
    else if(ifTool==="bg"){ ifBgRect={x0:p.x,y0:p.y,x1:p.x,y1:p.y}; ifDragging=ifBgRect; }
    else { ifRoiLine={x0:p.x,y0:p.y,x1:p.x,y1:p.y}; ifDragging=ifRoiLine; }
    try{ ifCanvas.setPointerCapture(ev.pointerId); }catch(e){}
    ifRedraw();
  });
  ifCanvas.addEventListener("pointermove",ev=>{
    if(!dragging||!ifDragging) return;
    const p=canvasPos(ev); ifDragging.x1=p.x; ifDragging.y1=p.y; ifRedraw();
  });
  function endDrag(){
    const wasBg = (ifTool==="bg");
    dragging=false; ifDragging=null; updateScaleInfo(); ifRedraw();
    if(wasBg && ifBgRect){ computeBackground(); if(ifRoiLine && ifProf){ ifProf=sampleAlongLine(ifRoiLine); drawProfile(); computeColoc();if(lpFromProfile)importFromProfile(); } }
    if(ifTool==='scale'&&ifProf?.pos?.length){drawProfile();if(lpFromProfile)importFromProfile();}
  }
  ifCanvas.addEventListener("pointerup",endDrag);
  ifCanvas.addEventListener("pointercancel",endDrag);
  $("ifFileInput").addEventListener("change",async e=>{const f=e.target.files[0];if(!f)return;try{await importMergedSource(f);}finally{e.target.value="";}});
  $("ifImportMerge").addEventListener("click",()=>$("ifFileInput").click());
  for(const id of ['ifColorMode','ifRecognize'])$(id).addEventListener(id==='ifColorMode'?'change':'click',()=>{try{applySourceMode(false);}catch(error){$("ifImportStatus").textContent='识别未应用：'+error.message;}});
  function referenceHue(color){return window.BioQuantMerged.rgbToHsv(...[1,3,5].map(i=>parseInt(color.slice(i,i+2),16))).h;}
  $("ifRedPurple").addEventListener('click',()=>{try{const others=currentDefinitions().filter(d=>{const h=referenceHue(d.color);return h!==null&&h>=20&&h<265;});if(others.length>4)throw Error('请先删除一个多余颜色候选，再加入红色和紫色');applyVisibleDefinitions([{name:'红色',color:'#ff0000',enabled:true},{name:'紫色',color:'#ff00ff',enabled:true},...others],'manual','已设置红色＋紫色参考候选并保留其他颜色，请分别点击图中取色');}catch(error){$("ifImportStatus").textContent=error.message;}});
  $("ifAddColor").addEventListener('click',()=>{try{const defs=currentDefinitions();if(defs.length>=6)throw Error('最多保留 6 个显示颜色候选');const candidates=['#ff0000','#ff00ff','#8000ff','#00ff00','#00ffff','#ffff00','#ff8000','#0080ff'];const chosen=candidates.find(c=>defs.every(d=>{const delta=Math.abs(referenceHue(d.color)-referenceHue(c));return Math.min(delta,360-delta)>=10;}));if(!chosen)throw Error('请先删除一个多余颜色候选');defs.push({name:'颜色 '+(defs.length+1),color:chosen,enabled:true});applyVisibleDefinitions(defs,'manual','已增加颜色候选');startColorPick(defs.length-1);}catch(error){$("ifImportStatus").textContent=error.message;}});
  for(const id of ['ifColorMinValue','ifColorMinSat','ifColorTolerance'])$(id).addEventListener('change',()=>{try{if(!ifSourceImage)return;if(ifSourceMode==='auto'&&ifClassificationOrigin==='manual'){applyVisibleDefinitions(currentDefinitions(),'manual','识别门槛已更新');}else applySourceMode(false);}catch(error){$("ifImportStatus").textContent='识别门槛未应用：'+error.message;}});
  function setIfTool(t){ifPickIndex=null; ifTool=t; $("ifToolScale").className=t==="scale"?"primary":""; $("ifToolRoi").className=t==="roi"?"primary":""; $("ifBgPick").className=t==="bg"?"primary":""; const tips={scale:"在图上原有标尺上按住拖一条线，松开后填「标尺已知长度(μm)」完成标定。", roi:"沿待测共定位区域按住拖一条直线（分析线 / ROI），相当于 ImageJ 的 Plot Profile 直线。", bg:"在图中无信号区域按住拖一个矩形框选背景区，松开后自动按该区平均扣除背景。"}; $("ifHint").textContent=tips[t]; }
  $("ifToolScale").addEventListener("click",()=>setIfTool("scale"));
  $("ifToolRoi").addEventListener("click",()=>setIfTool("roi"));
  $("ifBgPick").addEventListener("click",()=>setIfTool("bg"));
  $("ifClearLines").addEventListener("click",()=>{ ifScaleLine=null; ifRoiLine=null; ifProf=null; updateScaleInfo(); ifRedraw(); drawProfile();if(lpFromProfile)clearLp('分析线已清除，请重新画线并提取全部通道。'); $("ifColoc").innerHTML='<span class="muted">尚未分析。</span>'; });
  $("ifKnown").addEventListener("input",()=>{ updateScaleInfo(); ifRedraw(); if(ifProf&&ifProf.pos){drawProfile();if(lpFromProfile)importFromProfile();} });
  $("ifPreview").addEventListener("change",drawChannelPreview);
  $("ifBg").addEventListener("input",()=>{ $("ifBgVal").textContent=$("ifBg").value; if(ifProf&&ifProf.pos) computeColoc(); });
  $("ifBgMode").addEventListener("change",()=>{ ifBgMode=$("ifBgMode").value; $("ifBgPick").style.display = ifBgMode==="roi" ? "" : "none"; if(ifBgMode!=="roi") ifBgRect=null; computeBackground(); if(ifProf&&ifRoiLine){ ifProf=sampleAlongLine(ifRoiLine); drawProfile(); computeColoc();if(lpFromProfile)importFromProfile(); } });
  $("ifSmooth").addEventListener("input",()=>{ ifSmooth=+$("ifSmooth").value; $("ifSmoothVal").textContent=$("ifSmooth").value; if(ifProf&&ifProf.pos)drawProfile(); });
  $("ifDualY").addEventListener("change",()=>{ ifDualY=$("ifDualY").checked; if(ifProf&&ifProf.pos) drawProfile(); });
  $("ifThresh").addEventListener("change",()=>{ ifThresh=$("ifThresh").checked; if(ifProf&&ifProf.pos) drawProfile(); });
  $("ifHeatBtn").addEventListener("click",drawHeatmap);
  $("ifHeatPng").addEventListener("click",()=>exportCanvasPng($("ifHeatCanvas"),"if_heatmap.png"));
  $("ifExportPng").addEventListener("click",()=>exportCanvasPng($("ifProfileCanvas"),"if_profile.png"));
  $("ifExportRoi").addEventListener('click',async()=>{
    try{
      if(!ifExportSource||!ifRoiLine)throw Error('请先导入合并图并画好 ROI 分析线');
      const source=ifExportSource,mapPoint=L=>L?Object.fromEntries(Object.entries(L).map(([key,value])=>[key,Math.max(0,Math.min((key[0]==='x'?source.w:source.h)-1,value*(key[0]==='x'?source.w/ifW:source.h/ifH)))])):null;
      const canvas=document.createElement('canvas');window.BioQuantIFROIExport.draw(canvas,{image:source,roi:mapPoint(ifRoiLine),scaleLine:mapPoint(ifScaleLine),backgroundRect:ifBgMode==='roi'?mapPoint(ifBgRect):null,knownLength:+$("ifKnown").value>0?+$("ifKnown").value:null});
      const blob=await new Promise((resolve,reject)=>canvas.toBlob(value=>value?resolve(value):reject(Error('PNG 生成失败，请重试')),'image/png'));
      const link=document.createElement('a'),url=URL.createObjectURL(blob);link.href=url;link.download=(ifImportInfo?.name??'IF').replace(/\.[^.]+$/,'').replace(/[\\/:*?"<>|]/g,'_')+'-ROI.png';link.click();setTimeout(()=>URL.revokeObjectURL(url),60000);
      $("ifRoiExportStatus").textContent='已生成带 ROI 分析线的 '+source.w+' × '+source.h+' PNG（8 位显示颜色）；原图与测量数据未改变。';
    }catch(error){$("ifRoiExportStatus").textContent='ROI 图片未导出：'+error.message;}
  });
  $("ifAnalyze").addEventListener("click",ifAnalyze);
  $("ifExport").addEventListener("click",()=>{
    if(!ifProf || !ifProf.pos || !ifProf.pos.length){ alert("请先画分析线并提取沿线分布。"); return; }
    const sc=umPerPx();
    const chs=ifProf.chans;
    let rows=[["position_"+(sc.scaled?"um":"px")].concat(chs.map(c=>"intensity_"+c.name))];
    for(let i=0;i<ifProf.pos.length;i++) rows.push([(ifProf.pos[i]*sc.v).toFixed(3)].concat(chs.map(c=>c.arr[i].toFixed(2))));
    if(ifSourceMode==='rgb'){
      rows.push([],["line_profile_descriptive_metrics"],["pair","pearson_r","threshold_manders_tm1","threshold_manders_tm2","shared_threshold_strict_gt","background_a","background_b"]);
      for(let i=0;i<chs.length;i++)for(let j=i+1;j<chs.length;j++){
        const r=pearson(chs[i].arr,chs[j].arr),m=manders(chs[i].arr,chs[j].arr,+$("ifBg").value);
        rows.push([chs[i].name+'-'+chs[j].name,Number.isFinite(r)?r.toFixed(4):'',Number.isFinite(m.m1)?m.m1.toFixed(4):'',Number.isFinite(m.m2)?m.m2.toFixed(4):'',+$("ifBg").value,chs[i].background,chs[j].background]);
      }
    }else rows.push([],["display_color_distribution_only","Mutually exclusive hue classes; original fluorophore colocalization cannot be inferred"]);
    rows.push([],["analysis_domain",ifSourceMode==='auto'?'line_profile_display_color_distribution':'line_profile_rgb_descriptive'],["source_mode",ifSourceMode],["classification_origin",ifClassificationOrigin],["source_file",ifImportInfo?.name??''],["source_native_bit_depth",ifImportInfo?.source?.bitDepth??8],["profile_preview_bit_depth",8],["original_width",ifImportInfo?.originalWidth],["original_height",ifImportInfo?.originalHeight],["profile_width",ifW],["profile_height",ifH],["detected_colors",JSON.stringify(ifCh.filter(c=>c.imported).map(c=>({name:c.name,color:c.color,enabled:c.enabled,sourceKind:c.sourceKind,matchedPixels:c.matchedPixels??null,referenceSample:c.referenceSample??null})))],["classification_settings",JSON.stringify(ifImportInfo?.settings??{})],["detection_settings",JSON.stringify(ifImportInfo?.detected?.settings??{})],["smoothing_applied_to_measurement",0],["background_method",ifBgMode],["sampled_positions_not_independent_n",ifProf.pos.length]);
    const csv="\uFEFF"+rows.map(row=>row.map(value=>'"'+String(value??'').replace(/"/g,'""')+'"').join(',')).join('\r\n');
    const blob=new Blob([csv],{type:"text/csv"});
    const a=document.createElement("a"); a.href=URL.createObjectURL(blob); a.download="if_colocalization.csv"; a.click();
  });
  window.profileProjects={
    clear(){
      ifLoadSequence++;ifSourceImage=ifExportSource=ifImportInfo=ifScaleLine=ifRoiLine=ifProf=ifBgRect=null;
      ifW=ifH=0;ifComposite=null;initCh();renderChList();refreshPreview();clearLp('等待导入');ifRedraw();drawProfile();
      $('ifImportStatus').textContent='请导入图片';$('ifColoc').textContent='尚未分析。';
    },
    save(){
      if(!ifExportSource)throw Error('请先导入合并图');
      const {w,h,rgba}=ifExportSource,c=document.createElement('canvas');c.width=w;c.height=h;
      c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(rgba),w,h),0,0);
      const ids=[...$('ifWrap').querySelectorAll('input[id]:not([type=file]),select[id],textarea[id]')].map(el=>el.id).join(' ');
      return {name:ifImportInfo.name,src:c.toDataURL(),defs:currentDefinitions(),origin:ifClassificationOrigin,
        ifScaleLine,ifRoiLine,ifBgRect,done:!!ifProf,values:BQ.inputs(ids),lpTitleEdited,lpFromProfile,lpX,lpSeries,lpOrigin};
    },
    async load(d){
      if(!/^data:image\/png;base64,/.test(d.src))throw Error('缺少图像');
      const blob=await (await fetch(d.src)).blob();
      const ids=[...$('ifWrap').querySelectorAll('input[id]:not([type=file]),select[id],textarea[id]')].map(el=>el.id).join(' ');
      BQ.restore(ids,d.values);const old=ifSourceImage;
      await importMergedSource(new File([blob],d.name+'.png',{type:'image/png'}));
      if(old===ifSourceImage)throw Error($('ifImportStatus').textContent);
      ifImportInfo.name=d.name;BQ.restore(ids,d.values);
      if(d.origin==='manual')applyVisibleDefinitions(d.defs);
      else ifCh.filter(c=>c.imported).forEach((c,i)=>{const def=d.defs[i];if(def){c.name=def.name;c.color=def.color;c.enabled=def.enabled}});
      ifScaleLine=d.ifScaleLine;ifRoiLine=d.ifRoiLine;ifBgRect=d.ifBgRect;
      ifBgMode=$('ifBgMode').value;ifDualY=$('ifDualY').checked;ifSmooth=+$('ifSmooth').value;ifThresh=$('ifThresh').checked;
      $('ifBgPick').style.display=ifBgMode==='roi'?'':'none';$('ifSmoothVal').textContent=ifSmooth;
      renderChList();refreshAnalysis();updateScaleInfo();if(d.done&&ifRoiLine)ifAnalyze();
      BQ.restore(ids,d.values);Object.assign(lpTitleEdited,d.lpTitleEdited);
      lpFromProfile=d.lpFromProfile;lpX=d.lpX;lpSeries=d.lpSeries;lpOrigin=d.lpOrigin;renderLpSeries();drawLp();
    }
  };
  window.__ifOnShow=function(){ if(hasData()){ ifFit(); ifRedraw(); drawChannelPreview(); populateHeatSelects(); computeBackground(); } if(ifProf && ifProf.pos) drawProfile(); if(lpSeries && lpSeries.length) drawLp(); };
  renderChList();
  refreshPreview();
  populateHeatSelects();
  computeBackground();
  ifRedraw();

  // ===== 多序列折线 / 强度对比图（Prism 风格） =====
  const lpPalette=["#e5484d","#16a34a","#2563eb","#a855f7","#d97706","#0891b2","#db2777","#0d9488"];
  let lpSeries=[]; let lpX=[];let lpFromProfile=false,lpOrigin='',lpInputDirty=false,lpLastWidth=0,lpAxisError='';
  const lpTitleEdited={x:false,y:false};let lpDefaultTitles={x:'Distance_(pixels)',y:'Fluorescence Intensity'};
  function applyLpDefaultTitles(){if(!lpTitleEdited.x)$("lpXtitle").value=lpDefaultTitles.x;if(!lpTitleEdited.y)$("lpYtitle").value=lpDefaultTitles.y;}
  const LP_EXAMPLE=
"Distance_(pixels)\t红色通道\t绿色通道\t蓝色通道\t紫色通道\n"+
"0\t5\t4\t25\t8\n30\t12\t10\t20\t15\n60\t18\t20\t10\t30\n90\t22\t25\t5\t36\n120\t35\t38\t18\t26\n150\t40\t42\t32\t14\n180\t28\t30\t42\t6\n210\t20\t22\t28\t12\n240\t10\t12\t12\t20";
  function lpStatus(message){
    const shown=lpSeries.filter(s=>s.visible!==false).length;
    $("lpStatus").textContent=message||lpAxisError||(lpInputDirty?'数据已修改，点击“解析并绘图”更新；当前图仍显示先前结果。':lpSeries.length?(lpFromProfile?'当前剖面':lpOrigin==='example'?'四通道示例（演示数据）':lpOrigin==='profile'?'剖面快照（自动同步已暂停）':'手动输入')+'：共 '+lpSeries.length+' 个通道 / 序列，已绘制 '+shown+' 条曲线；每条 '+lpX.length+' 个采样点。':'等待提取剖面；也可粘贴数据后解析绘图。');
    $("lpPng").disabled=shown===0||lpInputDirty||!!lpAxisError;
  }
  function clearLp(message){lpSeries=[];lpX=[];lpFromProfile=false;lpOrigin='';lpInputDirty=false;$("lpData").value='';renderLpSeries();drawLp();if(message)lpStatus(message);}
  function parseLp(text){
    try{const parsed=window.BioQuantIFPlot.parseTable(text);lpX=parsed.x;lpSeries=parsed.series.map((s,i)=>({...s,key:'manual-'+i,color:lpPalette[i%lpPalette.length],visible:true}));lpFromProfile=false;lpOrigin='manual';lpInputDirty=false;$("lpAutoSync").checked=false;lpDefaultTitles={x:parsed.xTitle||'Distance_(pixels)',y:'Fluorescence Intensity'};applyLpDefaultTitles();renderLpSeries();drawLp();return true;}
    catch(error){lpStatus('数据未应用：'+error.message+'；先前图表保留，请修正后重新解析。');return false;}
  }
  function renderLpSeries(){
    const box=$("lpSeries"); if(!box) return;
    box.innerHTML=lpSeries.map((s,i)=>'<div class="if-chrow"><label class="ch-en"><input type="checkbox" class="lp-visible" data-i="'+i+'" '+(s.visible!==false?'checked':'')+'> 绘图</label><input type="color" class="lp-color" aria-label="曲线 '+(i+1)+' 颜色" data-i="'+i+'" value="'+s.color+'"><input type="text" class="lp-name if-name" aria-label="曲线 '+(i+1)+' 名称" data-i="'+i+'" value="'+escapeHtml(s.name)+'"><span class="ch-status">n='+s.arr.length+'</span></div>').join("");
    box.querySelectorAll(".lp-visible").forEach(el=>el.addEventListener("change",e=>{lpSeries[+e.target.dataset.i].visible=e.target.checked;drawLp();}));
    box.querySelectorAll(".lp-color").forEach(el=>el.addEventListener("input",e=>{const s=lpSeries[+e.target.dataset.i];s.color=e.target.value;s.colorOverride=true;drawLp();}));
    box.querySelectorAll(".lp-name").forEach(el=>el.addEventListener("input",e=>{const s=lpSeries[+e.target.dataset.i];s.name=e.target.value;s.nameOverride=true;drawLp();}));
  }
  function drawLp(){
    const cv=$("lpCanvas"); if(!cv) return;
    try{
      const read=id=>{const el=$(id);if(el.validity.badInput)throw Error('请填写完整的坐标数值');return el.value.trim()===''?null:el.valueAsNumber;},ranges={xMin:read('lpXMin'),xMax:read('lpXMax'),yMin:read('lpYMin'),yMax:read('lpYMax')},axisTitles={xAlong:read('lpXAlong'),xGap:read('lpXGap'),yAlong:read('lpYAlong'),yGap:read('lpYGap')};
      for(const value of Object.values(axisTitles))if(!Number.isFinite(value))throw Error('标题位置不能为空且必须为有限数值');
      const layout=window.BioQuantIFPlot.draw(cv,{x:lpX,series:lpSeries.filter(s=>s.visible!==false),xTitle:$("lpXtitle").value,yTitle:$("lpYtitle").value,groupTitle:$("lpGroupTitle").value,legendPosition:$("lpLegendPosition").value,style:$("lpStyle").value,markers:$("lpMarkers").checked,legend:$("lpLegend").checked,smoothing:+$("lpSmooth").value||0,ranges,axisTitles});
      lpAxisError='';lpLastWidth=cv.clientWidth;cv.dataset.seriesCount=String(lpSeries.filter(s=>s.visible!==false).length);cv.dataset.legendRows=String(layout?.legendRows??0);cv.dataset.plotLayout=JSON.stringify(layout.plot);cv.dataset.legendPosition=layout.legendPosition||$("lpLegendPosition").value;cv.dataset.axisLayout=JSON.stringify({ranges:layout.ranges,axisTitles:layout.axisTitles,groupTitle:layout.groupTitle,plot:layout.plot});lpStatus();return true;
    }catch(error){lpAxisError='坐标未应用：'+error.message+'；先前图表保留，请修正设置。';lpStatus();return false;}
  }
  $("lpParse").addEventListener("click",()=>parseLp($("lpData").value));
  $("lpExample").addEventListener("click",()=>{ $("lpData").value=LP_EXAMPLE;if(parseLp(LP_EXAMPLE)){lpOrigin='example';drawLp();} });
  $("lpStyle").addEventListener("change",drawLp);
  $("lpMarkers").addEventListener("change",drawLp);
  $("lpLegend").addEventListener("change",drawLp);
  $("lpLegendPosition").addEventListener("change",drawLp);
  $("lpGroupTitle").addEventListener("input",drawLp);
  $("lpSmooth").addEventListener("input",()=>{ $("lpSmoothVal").textContent=$("lpSmooth").value; drawLp(); });
  $("lpXtitle").addEventListener("input",()=>{lpTitleEdited.x=true;drawLp();});
  $("lpYtitle").addEventListener("input",()=>{lpTitleEdited.y=true;drawLp();});
  for(const id of ['lpXMin','lpXMax','lpYMin','lpYMax','lpXAlong','lpXGap','lpYAlong','lpYGap'])$(id).addEventListener('input',drawLp);
  $("lpAxisReset").addEventListener('click',()=>{for(const id of ['lpXMin','lpXMax','lpYMin','lpYMax'])$(id).value='';for(const [id,value]of Object.entries({lpXAlong:50,lpXGap:34,lpYAlong:50,lpYGap:47}))$(id).value=value;lpTitleEdited.x=false;lpTitleEdited.y=false;applyLpDefaultTitles();drawLp();});
  $("lpPng").addEventListener("click",()=>{if(!lpInputDirty&&!lpAxisError&&lpSeries.some(s=>s.visible!==false))exportCanvasPng($("lpCanvas"),"line_profile.png");});
  // 直接把「强度剖面 / 共定位」里已提取的 ifProf 数据（与导出 CSV 的「强度」列同源）载入折线图
  function importFromProfile(resetDisplay=false){
    if(!ifProf || !ifProf.pos || !ifProf.pos.length){lpStatus('请先画分析线并提取沿线分布，所有启用通道将一起绘制。');return;}
    const previous=lpFromProfile&&!resetDisplay?new Map(lpSeries.map(s=>[s.key,s])):new Map(),sc=umPerPx();lpFromProfile=true;lpOrigin='profile';lpInputDirty=false;$("lpAutoSync").checked=true;
    lpX=ifProf.pos.map(p=>p*sc.v);
    lpSeries=ifProf.chans.map((c,i)=>{const key=c.id??'C'+i,old=previous.get(key);return {key,name:old?.nameOverride?old.name:c.name,color:old?.colorOverride?old.color:c.color,nameOverride:!!old?.nameOverride,colorOverride:!!old?.colorOverride,visible:old?.visible!==false,arr:Array.from(c.arr)};});
    lpDefaultTitles={x:sc.scaled?'Distance_(µm)':'Distance_(pixels)',y:'Fluorescence Intensity'};applyLpDefaultTitles();
    const rows=[[sc.scaled?'Distance (µm)':'Distance (px)'].concat(lpSeries.map(s=>s.name))];
    for(let i=0;i<lpX.length;i++) rows.push([lpX[i]].concat(lpSeries.map(s=>s.arr[i])));
    $("lpData").value=rows.map(r=>r.map(value=>'"'+String(value).replace(/"/g,'""')+'"').join("\t")).join("\n");
    renderLpSeries(); drawLp();
  }
  $("lpImportProf").addEventListener("click",()=>importFromProfile(true));
  $("lpAutoSync").addEventListener("change",()=>{if($("lpAutoSync").checked){if(ifProf?.pos?.length)importFromProfile(true);else clearLp('已开启自动同步；请画分析线并提取剖面。');}else{lpFromProfile=false;lpStatus();}});
  $("lpData").addEventListener("input",()=>{lpFromProfile=false;lpInputDirty=true;$("lpAutoSync").checked=false;lpStatus();});
  $("lpData").value='';renderLpSeries();drawLp();
  if(typeof ResizeObserver==='function')new ResizeObserver(()=>{const width=$("lpCanvas").clientWidth;if(width>0&&Math.abs(width-lpLastWidth)>1)drawLp();}).observe($("lpCanvas"));
})();
