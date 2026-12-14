(()=>{'use strict';
const q=window.BioQuant,$=id=>document.getElementById(id),esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const tab=document.createElement('button');tab.className='tab';tab.textContent='⑤ 免疫荧光定量 / 细胞计数';document.querySelector('.tabs').append(tab);
const panel=document.createElement('section');panel.id='quantWrap';panel.style.display='none';panel.innerHTML=`
<style>#qResults table{width:max-content;min-width:2600px}#qResults th,#qResults td{white-space:nowrap}#qResults td:last-child{white-space:normal;min-width:200px;max-width:340px}#qSummary{overflow-x:auto}</style>
<div class="wrap"><div><div class="card"><h2>免疫荧光区域定量 <span class="tag">v0.2.0 · 本地分析</span></h2>
<div class="row"><input type="file" id="qFiles" accept="image/png,image/jpeg,.tif,.tiff" multiple><button id="qDemo">示例图</button><select id="qImages"></select></div>
<div class="row"><button id="qRoi" class="primary">框选 ROI</button><button id="qBg">添加背景区</button><button id="qUndoBg">撤销最后背景区</button><button id="qScaleTool">画标尺线</button><button id="qExclude">框选排除区</button><button id="qUndoExclude">撤销最后排除区</button><button id="qFull">整图 ROI</button><button id="qClearRoi">删除最后 ROI</button></div>
<div class="canvas-hint">拖动框选。蓝框为分析区域，黄框为背景。显示增强不参与定量，测量始终使用导入后的原始 8 位像素。</div>
<canvas id="qCanvas" style="max-height:640px;max-width:100%;width:auto;cursor:crosshair"></canvas><p id="qStatus" role="status" class="muted">导入图片或点击示例图。</p></div>
<div class="card"><h2>质量检查</h2><div id="qQuality" role="status" class="muted">测量后显示背景分布、饱和与选区检查。</div><p class="muted">提示供复核使用，不会自动删除数据。原始采集应在线性范围内，避免饱和，组间保持曝光、增益和染色条件可比。</p></div>
<div class="card"><h2>逐视野结果</h2><div class="row"><button id="qExport">导出明细 CSV</button><button id="qSampleCsv">导出样本 CSV</button><button id="qMethods">导出方法与参数</button><button id="qSave">保存荧光定量项目</button><button id="qOpen">打开荧光定量项目</button><button id="qDelete">删除最后一条结果</button></div><input id="qProject" type="file" accept=".json" hidden><div style="overflow:auto" id="qResults"></div></div>
<div class="card"><h2>分组比较</h2><div class="row"><label>指标</label><select id="qMetric"><option value="thresholdMean">阈值内平均强度</option><option value="thresholdIntDen">阈值内 IntDen</option><option value="thresholdPercent">阈值内面积 %</option><option value="correctedMean">背景扣除平均强度</option><option value="ctcf">CTCF</option><option value="positivePercent">扣背景后阳性面积 %（&gt; 核阳性阈值）</option><option value="cellTotal">核对象数</option><option value="cellPositivePercent">阳性核对象 %</option><option value="pearsonR">二维 ROI Pearson r</option><option value="tM1">二维 ROI tM1（A → B）</option><option value="tM2">二维 ROI tM2（B → A）</option><option value="overlapPercent">二维 ROI 双阳性面积 %</option></select><button id="qSummaryCsv">导出汇总 CSV</button><button id="qChartPng">导出图 PNG</button></div><p class="muted">先对同一样本的 ROI / 视野等权取均值，再以生物学样本为 n；图为均值 ± SD 和样本散点。不同分析设置或采集条件记录分开汇总。比例为视野均值，不是合并像素 / 细胞比例。n=1 不估计 SD。</p><div id="qSummary"></div><canvas id="qChart" width="880" height="330" style="background:white"></canvas></div></div>
<aside><div class="card"><h2>测量设置</h2><div class="row"><label>生物学样本 ID</label><input id="qSample" value="sample-1"></div><div class="row"><label>组别</label><input id="qGroup" value="control"></div><div class="row"><label>测量通道</label><select id="qChannel"><option value="0">红 R</option><option value="1">绿 G</option><option value="2">蓝 B</option><option value="3">灰度亮度</option></select></div>
<div class="row"><label>红 R <input id="qNameR" maxlength="40" placeholder="如 NeuN"></label><label>绿 G <input id="qNameG" maxlength="40" placeholder="如 GFAP"></label><label>蓝 B <input id="qNameB" maxlength="40" placeholder="如 DAPI"></label></div>
<div class="row"><label>采集条件记录 <input id="qAcquisition" maxlength="240" placeholder="如 批次1；曝光100ms；增益1；20×"></label></div>
<div class="row"><label>背景模式</label><select id="qBgMode"><option value="roi">背景选区均值</option><option value="manual">手动固定背景</option><option value="none" selected>不扣背景</option></select><input id="qBgValue" aria-label="A 通道固定背景" type="number" min="0" max="255" value="0"></div><p class="muted">可添加多个邻近无信号背景区。以去重后的全部背景像素计算均值 / SD，并排除粉色区域。不同背景区均值差异大时，按局部区域分开分析。</p>
<div class="row"><label>核阳性 / 背景扣除阈值（扣背景后 &gt;）</label><input id="qThreshold" type="number" min="0" max="255" value="30"></div><div class="row"><label>阈值作用于 <select id="qThresholdSource"><option value="raw">原始通道</option><option value="corrected">扣背景后的通道</option></select></label><label>荧光阈值范围</label><input aria-label="MinThr" id="qMinThr" type="number" min="0" max="255" value="72"><input aria-label="MaxThr" id="qMaxThr" type="number" min="0" max="255" value="255"><label><input id="qMask" type="checkbox">预览荧光阈值掩膜</label></div>
<div class="row"><label>像素尺寸 μm/px（可空）</label><input id="qScale" type="number" min="0.000001" step="any" placeholder="未标定"></div>
<div class="row"><label>标尺实际长度 (μm) <input id="qScaleLength" type="number" min="0" step="any"></label><button id="qCalibrate">应用标定</button><button id="qScaleClear">清除标尺</button></div><p id="qScaleInfo" class="muted"></p><button id="qMeasure" class="primary">测量所有 ROI 并加入结果</button><div class="note">MinThr–MaxThr 含边界，指标来自所选的原始 / 扣背景通道。保留扣背景负值，不截零或四舍五入。CTCF = 原始像素和 − 像素数 × 背景均值；RawIntDen 为像素和，IntDen 为面积 × 均值。核阳性 / 阳性面积的严格 &gt; 阈值与 MinThr–MaxThr 分别记录。阈值应由阴性 / 单染对照确定并在组间固定，逐图 Otsu 不能保证可比性。</div></div>
<div class="card"><h2>二维 ROI 共定位</h2><label><input id="qColoc" type="checkbox">随测量计算二维 ROI 共定位</label><p class="muted">A 为测量通道（R / G / B）。B 需来自同一图像中已配准、无串色的独立采集通道。</p><div class="row"><label>B 通道 <select id="qColocB"><option value="1">绿 G</option><option value="0">红 R</option><option value="2">蓝 B</option></select></label><label>B 固定背景 <input id="qBgValueB" type="number" min="0" max="255" step="any" value="0"></label></div><div class="row"><label>A 扣背景阈值（&gt;） <input id="qColocThrA" type="number" min="0" max="255" step="any" value="30"></label><label>B 扣背景阈值（&gt;） <input id="qColocThrB" type="number" min="0" max="255" step="any" value="30"></label></div><p class="muted">背景模式与强度定量共用，选区模式逐通道计算背景。Pearson 使用全 ROI 的未截零扣背景强度；tM1 / tM2 使用各通道超过自身阈值的非负信号，计算其中双阳性位置的强度比例。常数通道或零分母报告“—”。不计算像素级 p 值，不自动判定共定位强弱。</p></div>
<div class="card"><h2>核对象计数 / 阳性比例</h2><div class="row"><label>核染色通道</label><select id="qNuclear"><option value="2">蓝 B / DAPI</option><option value="0">红 R</option><option value="1">绿 G</option></select></div><div class="row"><label>核阈值（原始像素 &gt;）</label><input id="qNuclearThreshold" type="number" min="0" max="255" value="60"></div><div class="row"><label>核面积范围 px²</label><input id="qMinArea" type="number" value="20" min="1"><input id="qMaxArea" type="number" value="10000" min="1"></div><label><input id="qEdge" type="checkbox" checked>排除接触 ROI 边界的对象</label><div class="row"><button id="qOtsu">估算核阈值（Otsu）</button><label><input id="qNuclearMask" type="checkbox">预览核阈值</label><button id="qCount">检测核对象</button><button id="qManual">手动增删标记</button></div><p id="qCounts" class="muted"></p><div class="note">自动检测使用核通道阈值和 8 邻域连通域；阳性依据核内目标通道的背景扣除平均强度。粘连核可能被合并，不能替代复杂细胞分割。手动模式：点击空白添加阴性，Shift+点击添加阳性，点击已有标记删除。检查后勾选计数随测量保存。</div><label><input id="qIncludeCells" type="checkbox">将已检查计数加入本次结果</label></div>
<div class="card"><h2>项目与数据</h2><p class="muted">荧光定量项目保存导入的图像像素、各图选区、测量参数、计数标记和结果。WB / 共定位 / qPCR 暂沿用原型功能，不包含在此项目格式中。</p><p class="muted">当前新增定量使用 8 位 RGB / 灰度图。16 位、多页 TIFF 暂不接受定量导入，请保留原始文件；后续再增加原位深、多通道元数据分析。</p></div></aside></div>`;document.body.append(panel);
let images=[],active=-1,rows=[],tool='roi',drag=null;const cv=$('qCanvas'),ctx=cv.getContext('2d'),current=()=>images[active];
function notify(s){$('qStatus').textContent=s;}
function fail(e){notify('操作未完成：'+e.message);}
const channelIds=['R','G','B','Gray'];
function channelLabel(i){
 const name=$('qName'+channelIds[i])?.value.trim();
 return name?channelIds[i]+' · '+name:channelIds[i];
}
function updateChannelNames(){
 for(const id of ['qChannel','qNuclear','qColocB'])for(const option of $(id).options){
  const i=Number(option.value);
  if(i<3)option.textContent=channelLabel(i);
 }
}
function syncScale(){
 const im=current();
 $('qScale').value=im?.scale??'';
 $('qScaleLength').value=im?.scaleLength??'';
 $('qScaleInfo').textContent=im?.scaleLine?'标尺线：'+Math.hypot(im.scaleLine.ex-im.scaleLine.x,im.scaleLine.ey-im.scaleLine.y).toFixed(2)+' px':'';
}
function settings(){
 const scale=$('qScale').value.trim();
 const s={channel:Number($('qChannel').value),thresholdSource:$('qThresholdSource').value,minThr:$('qMinThr').valueAsNumber,maxThr:$('qMaxThr').valueAsNumber,threshold:Number($('qThreshold').value),bgMode:$('qBgMode').value,bgValue:Number($('qBgValue').value),scale:scale===''?null:Number(scale),nuclear:Number($('qNuclear').value),nuclearThreshold:Number($('qNuclearThreshold').value),minArea:Number($('qMinArea').value),maxArea:Number($('qMaxArea').value),excludeEdge:$('qEdge').checked,acquisition:$('qAcquisition').value.trim(),coloc:$('qColoc').checked,colocB:Number($('qColocB').value),bgValueB:$('qBgValueB').valueAsNumber,colocThrA:$('qColocThrA').valueAsNumber,colocThrB:$('qColocThrB').valueAsNumber};
 if(![s.minThr,s.maxThr].every(v=>Number.isInteger(v)&&v>=0&&v<=255)||s.minThr>s.maxThr)throw Error('荧光阈值须为 0–255 的整数，下限不能大于上限');
 if(![s.threshold,s.bgValue,s.nuclearThreshold,s.bgValueB,s.colocThrA,s.colocThrB].every(v=>Number.isFinite(v)&&v>=0&&v<=255)||s.scale!==null&&(!Number.isFinite(s.scale)||s.scale<=0)||!Number.isInteger(s.minArea)||!Number.isInteger(s.maxArea)||s.minArea<1||s.maxArea<s.minArea)throw Error('请检查阈值、背景、面积或像素尺寸');
 if(s.coloc&&(s.channel===3||s.channel===s.colocB))throw Error('二维共定位请选择两个不同的 R / G / B 通道');
 return s;
}
function backgroundRegions(im){return im.backgrounds??(im.bg?[im.bg]:[]);}
function backgroundInfo(im,s,channel=s.channel){
 if(s.bgMode==='none')return {mean:0,pixels:null,sd:null};
 if(s.bgMode==='manual')return {mean:channel===s.channel?s.bgValue:s.bgValueB,pixels:null,sd:null};
 const regions=backgroundRegions(im);
 if(!regions.length)throw Error('请先添加无信号背景区，或改用手动背景 / 不扣背景');
 return q.backgroundStats(im.data,im.w,im.h,regions,channel,{exclusions:im.exclusions??[]});
}
function bg(im,s){return backgroundInfo(im,s).mean;}
function invalidate(){const im=current();if(im){im.counts=null;im.countSignature=null;}$('qIncludeCells').checked=false;$('qCounts').textContent='计数需重新检测或检查。';}
function thresholdOptions(im,s,background){
 return {exclusions:im.exclusions??[],background:s.thresholdSource==='corrected'?background:0};
}
function signature(im,s){return JSON.stringify([im.rois,backgroundRegions(im),im.exclusions,s.channel,s.threshold,s.bgMode,s.bgValue,s.nuclear,s.nuclearThreshold,s.minArea,s.maxArea,s.excludeEdge]);}
function list(){const select=$('qImages');select.replaceChildren(...images.map((im,i)=>{const o=document.createElement('option');o.value=i;o.textContent=im.name;return o;}));select.value=active;syncScale();draw();}
function draw(){const im=current();if(!im)return;cv.width=im.w;cv.height=im.h;const rgba=new Uint8ClampedArray(im.data);if($('qNuclearMask').checked){
 for(let i=0;i<rgba.length;i+=4){
  const foreground=im.data[i+Number($('qNuclear').value)]>Number($('qNuclearThreshold').value);
  rgba[i]=foreground?50:0;rgba[i+1]=foreground?220:0;rgba[i+2]=foreground?180:0;
 }
}else if($('qMask').checked){
 try{
  const s=settings(),options=thresholdOptions(im,s,s.thresholdSource==='corrected'?bg(im,s):0);
  options.onPositive=i=>{rgba[i]=255;rgba[i+1]=120;rgba[i+2]=0;};
  for(const region of im.rois.length?im.rois:[{x:0,y:0,w:im.w,h:im.h}]){
   q.measureThreshold(im.data,im.w,im.h,region,s.channel,s.minThr,s.maxThr,s.scale,options);
  }
 }catch(e){notify(e.message);}
}ctx.putImageData(new ImageData(rgba,im.w,im.h),0,0);const lw=Math.max(1,im.w/450);ctx.lineWidth=lw;ctx.font=`${Math.max(12,im.w/60)}px sans-serif`;function box(r,color,label){ctx.strokeStyle=color;ctx.fillStyle=color;ctx.strokeRect(r.x,r.y,r.w,r.h);ctx.fillText(label,r.x+3,r.y+Math.max(13,im.w/60));}im.rois.forEach((r,i)=>box(r,'#38bdf8','ROI '+(i+1)));backgroundRegions(im).forEach((r,i)=>box(r,'#facc15','背景 '+(i+1)));for(const r of im.exclusions??[])box(r,'#fb7185','排除');function scaleStroke(line){
 ctx.strokeStyle='#facc15';ctx.beginPath();ctx.moveTo(line.x,line.y);ctx.lineTo(line.ex,line.ey);ctx.stroke();
}
if(im.scaleLine)scaleStroke(im.scaleLine);
if(drag&&tool==='scale')scaleStroke(drag);
if(drag&&tool!=='scale')box({x:drag.x,y:drag.y,w:drag.ex-drag.x,h:drag.ey-drag.y},'#fff','');if(im.counts)for(const obj of im.counts.flatMap(c=>c.objects)){ctx.strokeStyle=obj.positive?'#fb7185':'#4ade80';ctx.beginPath();ctx.arc(obj.x,obj.y,Math.max(4,im.w/100),0,Math.PI*2);ctx.stroke();}}
tab.onclick=()=>{['wbWrap','ifWrap','qpcrWrap'].forEach(id=>$(id).style.display='none');document.querySelectorAll('.tabs .tab').forEach(b=>b.classList.remove('on'));tab.classList.add('on');panel.style.display='';draw();};['btnModeCtrl','btnModeTgt','btnModeIF','btnModeQpcr'].forEach(id=>$(id).addEventListener('click',()=>{panel.style.display='none';tab.classList.remove('on');if(typeof window.applyModeUI==='function')window.applyModeUI();}));
function addImage(name,w,h,data){if(w*h>25000000)throw Error('单张图片暂限 2500 万像素');images.push({name,w,h,data:new Uint8ClampedArray(data),rois:[],backgrounds:[],counts:null});active=images.length-1;list();$('qIncludeCells').checked=false;notify(`已导入 ${name}：${w} × ${h}。请框选分析区域及背景。`);}
async function loadFile(file){
 if(/\.tiff?$/i.test(file.name)){
  const buf=await file.arrayBuffer(),pages=UTIF.decode(buf);
  if(pages.length!==1)throw Error(file.name+' 是多页 TIFF；新增定量暂只接受单页 8 位图像');
  const page=pages[0];
  if((page.t258||[8]).some(b=>b!==8))throw Error(file.name+' 不是 8 位 TIFF；避免静默降位深，已取消导入');
  if(![1,2].includes(page.t262?.[0]??1)||(page.t339??[1]).some(v=>v!==1))throw Error('仅支持无符号 BlackIsZero 灰度或 RGB TIFF，请保留原始文件');
  if(page.t256?.[0]*page.t257?.[0]>25000000)throw Error('图片过大');
  UTIF.decodeImage(buf,page);addImage(file.name,page.width,page.height,UTIF.toRGBA8(page));return;
 }
 const header=new Uint8Array(await file.slice(0,26).arrayBuffer());
 if(header[0]===137&&header[1]===80&&header[2]===78&&header[3]===71&&header[24]>8)throw Error(file.name+' 是高位深 PNG；避免静默转换为 8 位，已取消导入');
 const bitmap=await createImageBitmap(file,{colorSpaceConversion:'none',premultiplyAlpha:'none'});
 try{
  if(bitmap.width*bitmap.height>25000000)throw Error('图片过大');
  const c=document.createElement('canvas');c.width=bitmap.width;c.height=bitmap.height;
  const x=c.getContext('2d');x.drawImage(bitmap,0,0);const data=x.getImageData(0,0,c.width,c.height).data;
  for(let i=3;i<data.length;i+=4)if(data[i]!==255)throw Error('透明或半透明图像不适合当前定量流程，请导出不带透明度的原始通道图');
  addImage(file.name,c.width,c.height,data);
 }finally{bitmap.close();}
}
$('qFiles').onchange=async e=>{for(const f of e.target.files)try{await loadFile(f);}catch(err){fail(err);}e.target.value='';};$('qImages').onchange=e=>{active=Number(e.target.value);syncScale();$('qIncludeCells').checked=false;draw();};
function position(e){const r=cv.getBoundingClientRect();return{x:Math.max(0,Math.min(cv.width,(e.clientX-r.left)*cv.width/r.width)),y:Math.max(0,Math.min(cv.height,(e.clientY-r.top)*cv.height/r.height))};}
cv.onpointerdown=e=>{const im=current();if(!im)return;const p=position(e);if(tool==='manual'){try{const s=settings();if(!im.rois.length)throw Error('先建立 ROI');if(!im.counts)im.counts=im.rois.map(()=>({objects:[]}));const k=im.rois.findIndex(r=>p.x>=r.x&&p.x<r.x+r.w&&p.y>=r.y&&p.y<r.y+r.h);if(k<0)throw Error('请在 ROI 内标记');if(im.exclusions?.some(r=>p.x>=r.x&&p.x<r.x+r.w&&p.y>=r.y&&p.y<r.y+r.h))throw Error('排除区内不能标记');const objects=im.counts[k].objects,i=objects.findIndex(o=>Math.hypot(o.x-p.x,o.y-p.y)<Math.max(6,im.w/80));if(i>=0)objects.splice(i,1);else objects.push({...p,positive:e.shiftKey,manual:true});im.countSignature=signature(im,s);showCounts();draw();}catch(err){fail(err);}return;}drag={...p,ex:p.x,ey:p.y};cv.setPointerCapture(e.pointerId);};cv.onpointermove=e=>{if(!drag)return;const p=position(e);drag.ex=p.x;drag.ey=p.y;draw();};cv.onpointerup=e=>{if(!drag)return;const im=current(),p=position(e);try{
 if(tool==='scale'){
  if(Math.hypot(p.x-drag.x,p.y-drag.y)<1)throw Error('请拖出至少 1 像素长的标尺线');
  im.scaleLine={x:drag.x,y:drag.y,ex:p.x,ey:p.y};im.scale=null;syncScale();invalidate();
  notify('标尺线已绘制，请填写实际长度并应用标定。');
 }else{
 const r=q.rectangle({x:drag.x,y:drag.y,w:p.x-drag.x,h:p.y-drag.y},im.w,im.h);if(tool==='bg'){im.backgrounds=backgroundRegions(im).slice();im.backgrounds.push(r);im.bg=null;}else if(tool==='exclude')(im.exclusions??=[]).push(r);else im.rois.push(r);invalidate();notify(tool==='bg'?'背景区域已添加；将合并去重后统计。':tool==='exclude'?'排除区已添加。请重新测量。':'ROI 已添加。');}}catch(err){fail(err);}drag=null;draw();};cv.onpointercancel=()=>{drag=null;draw();};
function bind(id,fn){$(id).onclick=()=>{try{fn();}catch(e){fail(e);}};}
bind('qExclude',()=>{tool='exclude';notify('请框住标尺、刻度和文字。');});
bind('qUndoExclude',()=>{if(current()?.exclusions?.length){current().exclusions.pop();invalidate();draw();}});
bind('qUndoBg',()=>{const im=current();if(!im)return;im.backgrounds=backgroundRegions(im).slice();im.backgrounds.pop();im.bg=null;invalidate();draw();});
bind('qScaleTool',()=>{tool='scale';notify('沿图中原有标尺从一端拖到另一端。');});
bind('qCalibrate',()=>{
 const im=current(),length=$('qScaleLength').valueAsNumber;
 if(!im?.scaleLine||!Number.isFinite(length)||length<=0)throw Error('请先画标尺线，并填入大于 0 的实际长度');
 const line=im.scaleLine;
 im.scaleLength=length;
 im.scale=length/Math.hypot(line.ex-line.x,line.ey-line.y);
 syncScale();invalidate();draw();notify('标定已应用：'+im.scale.toPrecision(6)+' μm/px。');
});
bind('qScaleClear',()=>{
 const im=current();if(!im)return;
 im.scaleLine=null;im.scaleLength=null;im.scale=null;syncScale();invalidate();draw();
});
$('qScale').addEventListener('change',()=>{if(current())current().scale=$('qScale').valueAsNumber||null;});
for(const id of ['qNameR','qNameG','qNameB'])$(id).oninput=updateChannelNames;
bind('qRoi',()=>{tool='roi';notify('拖动框选分析 ROI。');});bind('qBg',()=>{tool='bg';notify('拖动框选无信号的背景。');});bind('qManual',()=>{tool='manual';notify('手动计数：点击添加阴性，Shift+点击添加阳性，点击标记删除。');});bind('qFull',()=>{const im=current();if(!im)throw Error('先导入图片');im.rois=[{x:0,y:0,w:im.w,h:im.h}];invalidate();draw();});bind('qClearRoi',()=>{if(current()){current().rois.pop();invalidate();draw();}});
function showCounts(){const im=current(),all=im?.counts?.flatMap(c=>c.objects)||[],n=all.length,p=all.filter(o=>o.positive).length;$('qCounts').textContent=`${n} 个核对象；阳性 ${p} 个；比例 ${n?(100*p/n).toFixed(1)+'%':'无对象，无法计算'}。绿色阴性 / 粉色阳性。`;}
$('qNuclearMask').onchange=draw;
bind('qOtsu',()=>{
 const im=current();
 if(!im?.rois.length)throw Error('先导入图片并框选 ROI');
 const threshold=q.otsuThreshold(im.data,im.w,im.h,im.rois,Number($('qNuclear').value),{exclusions:im.exclusions??[]});
 $('qNuclearThreshold').value=threshold;
 $('qNuclearMask').checked=true;
 invalidate();draw();
 notify('估算核阈值：'+threshold+'。请检查掩膜后再检测核对象。');
});
bind('qCount',()=>{const im=current();if(!im||!im.rois.length)throw Error('先导入图片并框选 ROI');const s=settings();if(s.channel===3)throw Error('计数阳性分类请选择 R / G / B 通道');const b=bg(im,s);im.counts=im.rois.map(r=>q.countObjects(im.data,im.w,im.h,r,s.nuclear,s.channel,{nuclearThreshold:s.nuclearThreshold,targetThreshold:s.threshold,minArea:s.minArea,maxArea:s.maxArea,background:b,excludeEdge:s.excludeEdge,exclusions:im.exclusions}));im.countSignature=signature(im,s);$('qIncludeCells').checked=false;showCounts();draw();});
function intersects(a,b){return a.x<b.x+b.w&&a.x+a.w>b.x&&a.y<b.y+b.h&&a.y+a.h>b.y;}
function qualityFlags(im,r,index,result,s,coloc){
 const flags=[];
 if(result.saturatedPixels)flags.push('A 通道含饱和像素，强度可能被低估');
 if(coloc?.saturatedPercentB>0)flags.push('B 通道含饱和像素，共定位需复核');
 if(result.zeroPercent>0)flags.push('A 通道含零值，请检查采集时是否截黑');
 if(s.bgMode==='none')flags.push('未扣背景');
 if(s.bgMode==='roi'&&backgroundRegions(im).some(b=>intersects(r,b)))flags.push('背景区与分析 ROI 几何重叠');
 if(im.rois.some((other,i)=>i!==index&&intersects(r,other)))flags.push('分析 ROI 重叠，像素 / 对象可能重复计入');
 if(result.correctedMean<=0)flags.push('扣背景均值 ≤ 0');
 if(result.thresholdPixels===0)flags.push('阈值范围内没有像素');
 if(/\.jpe?g$/i.test(im.name))flags.push('JPEG 有损压缩可能影响定量，优先使用原始无损图');
 if(!s.acquisition)flags.push('未填写采集条件记录');
 if(coloc&&coloc.pearsonR===null)flags.push('通道强度无变化，Pearson 未定义');
 if(coloc&&(coloc.tM1===null||coloc.tM2===null))flags.push('阈值以上信号和为零，相应 tManders 未定义');
 return flags;
}
function conditionId(key){let hash=2166136261;for(let i=0;i<key.length;i++){hash^=key.charCodeAt(i);hash=Math.imul(hash,16777619);}return 'IF-'+(hash>>>0).toString(16).padStart(8,'0');}
bind('qMeasure',()=>{
 const im=current();if(!im||!im.rois.length)throw Error('请先导入图片并框选 ROI');
 const s=settings(),backgroundStats=backgroundInfo(im,s),b=backgroundStats.mean,backgroundStatsB=s.coloc?backgroundInfo(im,s,s.colocB):null,sample=$('qSample').value.trim(),group=$('qGroup').value.trim();
 if(!sample||!group)throw Error('请填写生物学样本 ID 和组别');
 const cells=$('qIncludeCells').checked;
 if(cells&&(!im.counts||im.countSignature!==signature(im,s)))throw Error('计数参数或选区已变化，请重新检查计数');
 const analysisId=conditionId(JSON.stringify({...s,channel:channelLabel(s.channel),colocChannelB:s.coloc?channelLabel(s.colocB):null}));
 const time=new Date().toISOString();
 const fresh=im.rois.map((r,i)=>{
  const result={...q.measure(im.data,im.w,im.h,r,s.channel,b,s.threshold,s.scale,im.exclusions),...q.measureThreshold(im.data,im.w,im.h,r,s.channel,s.minThr,s.maxThr,s.scale,thresholdOptions(im,s,b))},objects=cells?im.counts[i].objects:null;
  const coloc=s.coloc?q.colocalization(im.data,im.w,im.h,r,s.channel,s.colocB,{backgroundA:b,backgroundB:backgroundStatsB.mean,thresholdA:s.colocThrA,thresholdB:s.colocThrB,exclusions:im.exclusions??[]}):null;
  return {image:im.name,sample,group,channel:channelLabel(s.channel),roiIndex:i+1,...result,thresholdSource:s.thresholdSource,exclusions:im.exclusions?.slice()??[],backgroundRegions:backgroundRegions(im).slice(),backgroundStats,backgroundStatsB,intDen:s.scale===null?result.integrated:result.area*result.mean,cellTotal:objects?objects.length:null,cellPositive:objects?objects.filter(o=>o.positive).length:null,cellPositivePercent:objects&&objects.length?100*objects.filter(o=>o.positive).length/objects.length:null,colocChannelB:s.coloc?channelLabel(s.colocB):null,pearsonR:coloc?.pearsonR??null,tM1:coloc?.tM1??null,tM2:coloc?.tM2??null,overlapPercent:coloc?.overlapPercent??null,colocalization:coloc,qualityFlags:qualityFlags(im,r,i,result,s,coloc),analysisId,analysisVersion:'0.2.0',acquisition:s.acquisition,settings:s,time};
 });
 rows.push(...fresh);render();notify(`已加入 ${fresh.length} 条 ROI 结果。请查看质量检查；重复点击会新增测量。`);
});
const columns=['image','sample','group','channel','roiIndex','minThr','maxThr','thresholdArea','thresholdAreaUnit','thresholdMean','thresholdMin','thresholdMax','thresholdIntDen','thresholdRawIntDen','thresholdPercent','thresholdPixels','pixels','mean','background','correctedMean','integrated','intDen','ctcf','threshold','positivePixels','positivePercent','area','positiveArea','saturatedPercent','saturatedPixels','min','max','sd','zeroPercent','cellTotal','cellPositive','cellPositivePercent','colocChannelB','pearsonR','tM1','tM2','overlapPercent','colocalization','backgroundStats','backgroundStatsB','qualityFlags','analysisVersion','analysisId','acquisition','time','roi','settings','thresholdSource','exclusions','backgroundRegions'];
function format(v){return v===null||v===undefined?'—':typeof v==='number'?Number(v.toFixed(4)).toString():String(v);}
function render(){
 const labels={image:'图片',sample:'样本',group:'组别',channel:'通道 A',roiIndex:'ROI',minThr:'MinThr',maxThr:'MaxThr',thresholdArea:'阈值面积',thresholdAreaUnit:'面积单位',thresholdMean:'阈值内 Mean',thresholdMin:'Min',thresholdMax:'Max',thresholdIntDen:'阈值内 IntDen',thresholdRawIntDen:'阈值内 RawIntDen',thresholdPercent:'阈值面积 %',pixels:'面积 px²',mean:'原始均值',background:'背景均值',integrated:'全 ROI RawIntDen',intDen:'全 ROI IntDen',correctedMean:'扣背景均值',ctcf:'CTCF',positivePercent:'扣背景后阳性 %',cellTotal:'核对象数',cellPositivePercent:'阳性核 %',saturatedPercent:'饱和 %',colocChannelB:'通道 B',pearsonR:'二维 Pearson r',tM1:'tM1 A→B',tM2:'tM2 B→A',overlapPercent:'双阳面积 %',analysisId:'分析记录',qualityFlags:'质量提示'};
 const visible=Object.keys(labels);
 $('qResults').innerHTML='<table><thead><tr>'+visible.map(k=>'<th>'+esc(labels[k])+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+visible.map(k=>'<td>'+esc(format(Array.isArray(r[k])?r[k].join('；'):r[k]))+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
 const last=rows.at(-1),flagged=rows.filter(r=>r.qualityFlags?.length).length;
 $('qQuality').innerHTML=last?'<p>已有 '+rows.length+' 条结果，其中 '+flagged+' 条含复核提示。最近结果：'+esc(last.image)+' / ROI '+last.roiIndex+'</p><p>A 背景：'+esc(format(last.background))+'；背景像素数：'+esc(format(last.backgroundStats?.pixels))+'；背景 SD：'+esc(format(last.backgroundStats?.sd))+'；饱和：'+esc(format(last.saturatedPercent))+'%。</p>'+(last.backgroundStatsB?'<p>B 背景：'+esc(format(last.backgroundStatsB.mean))+'；背景像素数：'+esc(format(last.backgroundStatsB.pixels))+'；背景 SD：'+esc(format(last.backgroundStatsB.sd))+'。</p>':'')+'<p>'+esc(last.qualityFlags?.join('；')||(last.analysisVersion?'本轮检查未发现上述提示。':'旧版结果未做新增质量检查，请重新测量。'))+'</p>':'测量后显示背景分布、饱和与选区检查。';
 summary();
}
function metricCondition(r,metric){
 const s=r.settings??{},c={version:r.analysisVersion??'legacy',acquisition:r.acquisition??s.acquisition??'',channel:r.channel};
 const isColoc=['pearsonR','tM1','tM2','overlapPercent'].includes(metric);
 if(metric!=='cellTotal'){c.background=s.bgMode??'unknown';if(s.bgMode==='manual')c.fixedBackground=s.bgValue;}
 if(metric.startsWith('threshold'))Object.assign(c,{source:r.thresholdSource??'raw',min:r.minThr,max:r.maxThr});
 if(['thresholdArea','thresholdIntDen','area','positiveArea'].includes(metric))c.unit=r.thresholdAreaUnit??(s.scale?'µm²':'px²');
 if(['cellTotal','cellPositivePercent'].includes(metric))Object.assign(c,{nuclear:s.nuclear,nuclearThreshold:s.nuclearThreshold,minArea:s.minArea,maxArea:s.maxArea,excludeEdge:s.excludeEdge});
 if(['positivePercent','cellPositivePercent'].includes(metric))c.positiveThreshold=s.threshold;
 if(isColoc){c.channelB=r.colocChannelB;if(s.bgMode==='manual')c.fixedBackgroundB=s.bgValueB;if(metric!=='pearsonR')Object.assign(c,{thresholdA:s.colocThrA,thresholdB:s.colocThrB});}
 return JSON.stringify(c);
}
function groups(){const metric=$('qMetric').value;return q.summarize(rows.filter(r=>Number.isFinite(r[metric])).map(r=>({...r,channel:['pearsonR','tM1','tM2','overlapPercent'].includes(metric)?r.channel+' → '+r.colocChannelB:r.channel,analysisKey:metricCondition(r,metric)})),metric);}
function summary(){const gs=groups();$('qSummary').innerHTML='<table><tr><th>组别</th><th>通道</th><th>样本 n</th><th>均值</th><th>SD</th><th>SEM</th><th>本指标分析条件</th></tr>'+gs.map(g=>'<tr>'+[g.group,g.channel,g.n,g.mean,g.sd,g.sem,conditionId(g.analysisKey)].map(v=>'<td>'+esc(format(v))+'</td>').join('')+'</tr>').join('')+'</table>';const c=$('qChart'),x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);x.fillStyle='#1f2329';x.font='14px sans-serif';x.fillText($('qMetric').selectedOptions[0].textContent+'（均值 ± SD；散点 = 生物学样本）',65,22);if(!gs.length)return;const values=gs.flatMap(g=>[g.mean+(g.sd||0),g.mean-(g.sd||0),...g.samples.map(s=>s.value)]);let lo=Math.min(0,...values),hi=Math.max(0,...values);if(hi===lo)hi=lo+1;const pad=(hi-lo)*0.15;hi+=pad;lo-=pad;const Y=v=>270-(v-lo)/(hi-lo)*225,step=750/gs.length;x.strokeStyle='#cbd5e1';x.fillStyle='#475569';x.font='11px sans-serif';for(let i=0;i<=4;i++){const v=lo+(hi-lo)*i/4,y=Y(v);x.beginPath();x.moveTo(65,y);x.lineTo(835,y);x.stroke();x.fillText(format(v),4,y+4);}gs.forEach((g,i)=>{const cx=65+step*(i+0.5);x.strokeStyle='#2563eb';x.lineWidth=3;x.beginPath();x.moveTo(cx-18,Y(g.mean));x.lineTo(cx+18,Y(g.mean));if(g.sd!==null){x.moveTo(cx,Y(g.mean-g.sd));x.lineTo(cx,Y(g.mean+g.sd));for(const v of [g.mean-g.sd,g.mean+g.sd]){x.moveTo(cx-7,Y(v));x.lineTo(cx+7,Y(v));}}x.stroke();g.samples.forEach((s,j)=>{x.fillStyle='#0f9d8f';x.beginPath();x.arc(cx+((j%5)-2)*6,Y(s.value),4,0,Math.PI*2);x.fill();});x.fillStyle='#334155';x.textAlign='center';x.fillText(g.group+' / '+g.channel,cx,290,Math.max(20,step-8));x.fillText('n='+g.n+' / '+conditionId(g.analysisKey),cx,310,Math.max(20,step-8));x.textAlign='left';});}
function download(name,content,type){const url=URL.createObjectURL(new Blob([content],{type})),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),10000);}
bind('qExport',()=>download('IF_measurements.csv',q.csv([columns,...rows.map(r=>columns.map(k=>typeof r[k]==='object'&&r[k]!==null?JSON.stringify(r[k]):r[k]))]),'text/csv;charset=utf-8'));
bind('qSummaryCsv',()=>download('IF_groups.csv',q.csv([['metric','group','channel','biological_n','mean','SD','SEM','condition_id','condition_parameters'],...groups().map(g=>[$('qMetric').value,g.group,g.channel,g.n,g.mean,g.sd,g.sem,conditionId(g.analysisKey),g.analysisKey])]),'text/csv;charset=utf-8'));
bind('qSampleCsv',()=>download('IF_samples.csv',q.csv([['metric','group','channel','sample','ROI_measurements','sample_mean','condition_id','condition_parameters'],...groups().flatMap(g=>g.samples.map(s=>[$('qMetric').value,g.group,g.channel,s.sample,s.fields,s.value,conditionId(g.analysisKey),g.analysisKey]))]),'text/csv;charset=utf-8'));
bind('qMethods',()=>{
 const metadata={software:'BioQuant',version:'0.2.0',exportedAt:new Date().toISOString(),metric:$('qMetric').value,measurementCount:rows.length,conditions:groups().map(g=>({id:conditionId(g.analysisKey),parameters:JSON.parse(g.analysisKey)})),measurements:rows.map((r,i)=>({row:i+1,image:r.image,sample:r.sample,group:r.group,channel:r.channel,channelB:r.colocChannelB,version:r.analysisVersion??'legacy',analysisId:r.analysisId,settings:r.settings,roi:r.roi,exclusions:r.exclusions,backgroundRegions:r.backgroundRegions,backgroundStats:r.backgroundStats,backgroundStatsB:r.backgroundStatsB,qualityFlags:r.qualityFlags,time:r.time}))};
 const notes=['# BioQuant IF 方法与参数记录','这是实际分析记录和计算定义，写入论文前需补充真实采集、染色和对照信息。','- 8 位原始导入像素；所有显示掩膜不修改测量数据。MinThr ≤ I_source ≤ MaxThr，I_source 为原始或未截零扣背景强度。','- CTCF = Σ I_raw − N × mean(background)。保留负值。多背景区去重、排除指定区域后按像素合并；SD 为样本 SD。','- 全 ROI RawIntDen = Σ I_raw；全 ROI IntDen = Σ I_raw × 像素面积。阈值内 RawIntDen = Σ I_source；阈值内 IntDen = Σ I_source × 像素面积。','- 二维 Pearson 使用全有效 ROI 未截零扣背景像素；常数通道为 NA。','- tM1 = Σ[A_i × 1(A_i>tA 且 B_i>tB)] / Σ[A_i × 1(A_i>tA)]；tM2 对调 A/B。此处 A/B 为非负扣背景信号，分母为零则 NA。双阳面积百分比的分母为全部有效 ROI 像素。阈值可由用户根据阴性/单染对照设定，软件不验证对照充分性。','- 组统计先对同一样本视野/ROI等权平均，再对生物学样本算均值、样本 SD 和 SEM；不同参数或采集条件记录分层。不提供像素级显著性或自动共定位强弱结论。','- 核计数为阈值连通域，核内强度不等于全细胞/胞质强度；手动阳性由操作者指定。','- 饱和检查针对8位导入像素满量程255，不能排除原采集数据在低于255时已经截顶。','## 方法依据','- Waters 2009: https://doi.org/10.1083/jcb.200903097','- Dunn et al. 2011: https://doi.org/10.1152/ajpcell.00462.2010','- McDonald & Dunn 2013: https://doi.org/10.1111/jmi.12093','- Lazic et al. 2018: https://doi.org/10.1371/journal.pbio.2005282','- ImageJ User Guide: https://imagej.net/ij/docs/guide/146-30.html','## 本次参数','```json',JSON.stringify(metadata,null,2),'```'];
 if(rows.some(r=>!r.analysisVersion))notes.splice(2,0,'历史结果说明：本文件包含旧算法结果，旧阈值算法曾对灰度取整、将扣背景负值截零。历史行不能套用以下 0.2.0 阈值定义；请重新测量，并查看每行 version。');
 download('IF_methods.md',notes.join('\n\n'),'text/markdown;charset=utf-8');
});
bind('qChartPng',()=>{const a=document.createElement('a');a.href=$('qChart').toDataURL('image/png');a.download='IF_groups.png';a.click();});bind('qDelete',()=>{rows.pop();render();});$('qMetric').onchange=summary;
function toBase64(data){let s='';for(let i=0;i<data.length;i+=16384)s+=String.fromCharCode(...data.subarray(i,i+16384));return btoa(s);}
const fieldIds=['qNameR','qNameG','qNameB','qSample','qGroup','qChannel','qBgMode','qBgValue','qThreshold','qMinThr','qMaxThr','qThresholdSource','qScale','qNuclear','qNuclearThreshold','qMinArea','qMaxArea','qAcquisition','qColocB','qBgValueB','qColocThrA','qColocThrB'];
bind('qSave',()=>{const payload={format:'BioQuant-IF',version:2,softwareVersion:'0.2.0',images:images.map(im=>({...im,backgrounds:backgroundRegions(im),data:toBase64(im.data)})),active,rows,fields:Object.fromEntries(fieldIds.map(id=>[id,$(id).value])),excludeEdge:$('qEdge').checked,coloc:$('qColoc').checked};download('BioQuant-IF-project.json',JSON.stringify(payload),'application/json');notify('荧光定量项目已导出，请保存到本地。');});
bind('qOpen',()=>$('qProject').click());
$('qProject').onchange=async e=>{
 try{
  const file=e.target.files[0];if(!file)return;if(file.size>300*1024*1024)throw Error('项目文件过大');
  const p=JSON.parse(await file.text());
  if(p.format!=='BioQuant-IF'||![1,2].includes(p.version)||!Array.isArray(p.images)||!Array.isArray(p.rows))throw Error('项目格式不受支持');
  const restored=p.images.map(im=>{
   if(!Number.isInteger(im.w)||!Number.isInteger(im.h)||im.w<1||im.h<1||im.w*im.h>25000000||typeof im.name!=='string'||!Array.isArray(im.rois)||typeof im.data!=='string')throw Error('项目图像损坏');
   const binary=atob(im.data);if(binary.length!==im.w*im.h*4)throw Error('项目像素数据损坏');
   return {...im,data:Uint8ClampedArray.from(binary,c=>c.charCodeAt(0)),rois:im.rois.map(r=>q.rectangle(r,im.w,im.h)),exclusions:(im.exclusions??[]).map(r=>q.rectangle(r,im.w,im.h)),backgrounds:backgroundRegions(im).map(r=>q.rectangle(r,im.w,im.h)),bg:null,counts:null,countSignature:null};
  });
  if(!p.rows.every(r=>r&&typeof r.sample==='string'&&typeof r.group==='string'&&typeof r.channel==='string'&&Number.isFinite(r.correctedMean)))throw Error('项目结果损坏');
  if((images.length||rows.length)&&!confirm('打开项目会替换当前荧光定量工作区，未保存内容将丢失。继续？'))return;
  images=restored;active=Number.isInteger(p.active)?Math.max(0,Math.min(p.active,images.length-1)):0;rows=p.rows;
  const defaults={qAcquisition:'',qColocB:'1',qBgValueB:'0',qColocThrA:'30',qColocThrB:'30'};
  for(const id of fieldIds)if(p.fields?.[id]!==undefined)$(id).value=p.fields[id];else if(id in defaults)$(id).value=defaults[id];
  $('qEdge').checked=p.excludeEdge!==false;$('qColoc').checked=p.coloc===true;$('qIncludeCells').checked=false;
  if(current()&&current().scale===undefined)current().scale=Number(p.fields?.qScale)||null;
  updateChannelNames();list();render();notify('项目已恢复。历史结果保留原算法数值；计数标记需重新检测确认。');
 }catch(err){fail(err);}finally{e.target.value='';}
};
for(const id of ['qChannel','qBgMode','qBgValue','qThreshold','qScale','qNuclear','qNuclearThreshold','qMinArea','qMaxArea','qEdge'])$(id).addEventListener('change',()=>{invalidate();draw();});$('qMask').onchange=draw;for(const id of ['qMinThr','qMaxThr','qThresholdSource'])$(id).onchange=draw;
bind('qDemo',()=>{const w=480,h=320,data=new Uint8ClampedArray(w*h*4);for(let y=0;y<h;y++)for(let x=0;x<w;x++){const k=(y*w+x)*4;data[k]=8;data[k+1]=6;data[k+2]=10;data[k+3]=255;for(let n=0;n<12;n++){const cx=70+n%4*105,cy=60+Math.floor(n/4)*95;if((x-cx)**2+(y-cy)**2<14**2){data[k]=n%3===0?25:150;data[k+1]=35;data[k+2]=200;}}}addImage('合成示例（非实验数据）',w,h,data);current().rois=[{x:30,y:25,w:410,h:270}];current().backgrounds=[{x:5,y:5,w:20,h:15}];draw();notify('合成示例包含 12 个分离核对象，其中 8 个红通道阳性。可检测计数并测量。');});
render();
})();
