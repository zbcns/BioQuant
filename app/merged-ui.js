(() => {
 'use strict';
 const q=window.BioQuant,m=window.BioQuantMultiplex,colors=window.BioQuantMerged,reader=window.BioQuantImport;
 const VERSION='0.6.0',MAX_BYTES=350*1024*1024,$=id=>document.getElementById(id);
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const fmt=v=>v===null||v===undefined?'—':typeof v==='number'?Number(v.toFixed(4)).toString():Array.isArray(v)?v.join('；'):String(v);
 const clone=v=>JSON.parse(JSON.stringify(v));
 const initialTargets=()=>[['蓝色','#0000ff'],['绿色','#00ff00'],['红色','#ff0000'],['黄色','#ffff00'],['洋红色','#ff00ff']].map(([name,color],i)=>({id:'color'+(i+1),name,color}));
 const tab=document.createElement('button');tab.className='tab';tab.textContent='⑤ IF 合并图定量';document.querySelector('.tabs').append(tab);
 const panel=document.createElement('section');panel.id='quantWrap';panel.style.display='none';panel.innerHTML=`
 <style>#quantWrap .scroll{overflow:auto;max-width:100%}#quantWrap table{width:max-content;min-width:100%}#quantWrap th,#quantWrap td{white-space:nowrap}#quantWrap .minor{color:#64748b;font-size:12px}#qCanvas{max-width:100%;max-height:620px;width:auto;cursor:crosshair;background:#080c13}#qColors input[type=text]{width:100px}#qColors input[type=color]{width:36px;padding:1px}#qImportStatus{padding:9px;background:#eef6ff;border-radius:6px}#quantWrap .compact input[type=number]{width:95px}</style>
 <div class="wrap"><div>
 <div class="card"><h2>IF 合并图定量 <span class="tag">v4 合并图流程 · 0.6.0 工作台</span></h2>
 <div class="row"><label><b>导入合并 IF 图</b> <input id="qFiles" type="file" accept="image/png,image/jpeg,.tif,.tiff" multiple></label><button id="qDemo">五色示例图</button></div>
 <p id="qImportStatus" role="status">支持 PNG、JPG 和单页彩色 TIFF。每张图作为一个视野，不需要单独导入通道。</p>
 <div class="row"><label>当前视野 <select id="qImages"></select></label><label>预览 <select id="qView"><option value="merged">原合并图</option><option value="R">红色分量</option><option value="G">绿色分量</option><option value="B">蓝色分量</option></select></label><label>显示增益 <input id="qGain" type="range" min="1" max="16" step="0.5" value="1"></label></div>
 <div class="row"><label>选区形状 <select id="qShape"><option value="rect">矩形（拖动）</option><option value="polygon">多边形（单击加点，Enter 闭合）</option></select></label><button id="qRoi" class="primary">框选 ROI</button><button id="qFull">整图 ROI</button><button id="qClearRoi">删除最后 ROI</button><button id="qBg">添加背景区</button><button id="qUndoBg">撤销背景区</button><button id="qExclude">框选排除区</button><button id="qUndoExclude">撤销排除区</button><button id="qScaleTool">画标尺线</button><button id="qManual">排除 / 恢复核候选</button></div>
 <p class="minor">蓝框 ROI = 统计范围；黄框 BG = RGB 扣背景取样；粉框 = 不参与分析的区域。导入后默认整图 ROI，可以重新圈选组织。显示增益只改变预览。</p>
 <canvas id="qCanvas" width="800" height="360"></canvas><p id="qStatus" role="status" class="minor">请导入合并 IF 图，或点击五色示例。</p></div>
 <div class="card"><h2>测量结果</h2><div class="row"><button id="qExport">导出明细 CSV</button><button id="qObjectCsv">导出核候选 CSV</button><button id="qMethods">导出方法与参数</button><button id="qDelete">撤销上次测量</button></div><div id="qResults" class="scroll"></div><p id="qQuality" class="minor"></p></div>
 <div class="card"><h2>样本和分组</h2><div class="row"><select id="qMetric"><option value="colorPercent">可见颜色面积 %</option><option value="displayMean">颜色内平均显示亮度</option><option value="correctedMean">RGB 扣背景均值</option><option value="ctcf">RGB CTCF</option><option value="positivePercent">RGB 阈值阳性面积 %</option><option value="cellTotal">核候选数</option></select><button id="qSampleCsv">导出样本 CSV</button><button id="qSummaryCsv">导出分组 CSV</button><button id="qChartPng">导出图 PNG</button></div><p class="minor">同一样本的 ROI / 视野先等权平均，再以生物学样本为 n 计算均值和 SD。不同模式、颜色定义或相关参数分开汇总。</p><div id="qSummary" class="scroll"></div><canvas id="qChart" width="960" height="330" style="max-width:100%;background:white"></canvas></div>
 <div class="card"><h2>保存项目</h2><div class="row"><button id="qSave">保存 IF 项目</button><button id="qOpen">打开 IF 项目</button><input id="qProject" type="file" accept=".json" hidden></div><p id="qProjectInfo" class="minor">保存合并图、选区、参数和结果，重新打开后可以继续分析。</p><button id="qHistory" hidden>导出旧项目历史结果</button></div>
 </div><aside>
 <div class="card"><h2>1 · 样本信息</h2><div class="row"><label>视野名称 <input id="qImageName" maxlength="120"></label><label>生物学样本 ID <input id="qSample" value="sample-1"></label><label>组别 <input id="qGroup" value="control"></label><label>采集 / 导出条件 <input id="qAcquisition" maxlength="240" placeholder="批次、曝光、合并图导出设置"></label></div></div>
 <div class="card"><h2>2 · 选择分析方式</h2><select id="qMode"><option value="colors">可见颜色区域（适合五色显示图）</option><option value="rgb">RGB 分量强度</option></select>
 <p id="qModeHelp" class="minor"></p>
 <div id="qColorControls"><div id="qColors" class="scroll"></div><div class="row"><button id="qAddColor">增加颜色</button><button id="qRemoveColor">删除最后颜色</button></div><div class="row compact"><label>色相容差 ° <input id="qTolerance" type="number" min="1" max="90" value="20"></label><label>最低饱和度 % <input id="qSaturation" type="number" min="0" max="100" value="25"></label><label>最低显示亮度 0–255 <input id="qBrightness" type="number" min="0" max="255" value="20"></label></div><label><input id="qMask" type="checkbox">预览颜色分类</label><p class="minor">点击色块选择图中的显示颜色；多个颜色都接近时按最近色相分配，每个像素只计入一种颜色。黑色、低饱和白色及未匹配像素保留在 ROI 面积分母中。</p></div>
 <div id="qRgbControls" hidden><label>当前设置颜色分量 <select id="qChannel"><option value="R">红色分量 R</option><option value="G">绿色分量 G</option><option value="B">蓝色分量 B</option></select></label><div class="row"><label>背景模式 <select id="qBgMode"><option value="none">不扣背景</option><option value="roi">背景选区均值</option><option value="manual">手动固定背景</option></select></label><label>固定背景 <input id="qBgValue" type="number" min="0" step="any" value="0"></label></div><label>阳性阈值（扣背景后 &gt;）<input id="qThreshold" type="number" min="0" step="any" value="30"></label><p class="minor">三个分量分别设置背景和阈值；结果来自合并图 RGB 数值，不能等同于五个原始荧光标记的独立表达量。</p></div>
 <button id="qMeasure" class="primary">测量当前视野</button><button id="qMeasureAll">测量全部视野</button></div>
 <div class="card"><h2>3 · 面积标定（可选）</h2><label>μm/px <input id="qScale" type="number" min="0" step="any" placeholder="未标定，输出 px²"></label><div class="row"><label>标尺实际长度 μm <input id="qScaleLength" type="number" min="0" step="any"></label><button id="qCalibrate">应用标定</button><button id="qScaleClear">清除标定</button></div><p id="qScaleInfo" class="minor"></p></div>
 <div class="card"><details><summary><b>核候选计数（可选）</b></summary><label>核颜色分量 <select id="qNuclear"><option value="B">蓝色 B</option><option value="R">红色 R</option><option value="G">绿色 G</option></select></label><label>原始强度阈值 <input id="qNuclearThreshold" type="number" min="0" step="any" value="60"></label><div class="row compact"><label>面积 px² <input id="qMinArea" type="number" min="1" value="20"><input id="qMaxArea" type="number" min="1" value="10000"></label></div><label><input id="qEdge" type="checkbox" checked>排除接触 ROI 边界的对象</label><label><input id="qSplit" type="checkbox">拆分粘连核</label><label>种子间距 px <input id="qSeedDistance" type="number" min="1" max="500" value="6"></label><button id="qCount">检测核候选</button><p id="qCounts" class="minor">须人工复核，RGB 混色可能干扰核检测。</p><label><input id="qIncludeCells" type="checkbox">已检查，计数随测量保存</label><p class="minor">仅做形态候选计数，不从合并图计算五标记共表达或细胞类型。</p></details></div>
 </aside></div>`;
 document.body.append(panel);
 let fields=[],active=-1,rows=[],objects=[],legacyRows=[],busy=false,seq=0,tool='roi',drag=null,poly=null;
 const current=()=>fields[active],canvas=$('qCanvas'),ctx=canvas.getContext('2d');
 function status(message,importMessage=false){$('qStatus').textContent=message;if(importMessage)$('qImportStatus').textContent=message;}
 function fail(e){status('操作未完成：'+e.message,true);}
 function on(id,event,fn){$(id).addEventListener(event,e=>{Promise.resolve().then(()=>fn(e)).catch(fail);});}
 const click=(id,fn)=>on(id,'click',fn);
 function setBusy(value){busy=value;for(const el of panel.querySelectorAll('input,button,select'))el.disabled=value;}
 function options(id,items,value){const old=value??$(id).value;$(id).replaceChildren(...items.map(([v,t])=>{const o=document.createElement('option');o.value=v;o.textContent=t;return o;}));if(items.some(([v])=>v===old))$(id).value=old;}
 function defaultSettings(){return {mode:'colors',targets:initialTargets(),toleranceDeg:20,minSaturation:.25,minValue:20,rgb:Object.fromEntries(['R','G','B'].map(id=>[id,{bgMode:'none',bgValue:0,positiveThreshold:30}])),nuclearId:'B',nuclearThreshold:60,minArea:20,maxArea:10000,excludeEdge:true,split:false,seedDistance:6};}
 function makeField(image,name,template){const f={id:'M'+Date.now().toString(36)+'-'+(++seq),name,w:image.w,h:image.h,rgba:image.rgba,channels:image.channels.map(c=>({...c,source:{...image.source,component:c.id}})),source:image.source,autoROI:true,rois:[{x:0,y:0,w:image.w,h:image.h}],backgrounds:[],exclusions:[],sample:template?.sample??'sample-1',group:template?.group??'control',acquisition:template?.acquisition??'',scale:null,settings:template?clone(template.settings):defaultSettings(),counts:null,countSignature:null};if(image.channels[0].bitDepth===16&&!template)f.settings.mode='rgb';return f;}
 function dataset(f=current()){if(!f)throw Error('请先导入合并 IF 图');return {w:f.w,h:f.h,channels:f.channels};}
 function channel(id,f=current()){const c=f?.channels.find(c=>c.id===id);if(!c)throw Error('请先导入合并 IF 图');return c;}
 function invalidate(){if(current()){current().counts=null;current().countSignature=null;}$('qIncludeCells').checked=false;$('qCounts').textContent='核候选需重新检测并检查。';}
 function renderTargets(){const f=current(),targets=f?.settings.targets??initialTargets();$('qColors').innerHTML='<table><tr><th>显示颜色名称</th><th>颜色</th></tr>'+targets.map((t,i)=>'<tr data-index="'+i+'"><td><input data-key="name" aria-label="颜色 '+(i+1)+' 名称" type="text" maxlength="60" value="'+esc(t.name)+'"></td><td><input data-key="color" aria-label="颜色 '+(i+1)+'" type="color" value="'+esc(t.color)+'"></td></tr>').join('')+'</table>';}
 function showRgb(){const f=current(),c=f?.settings.rgb[$('qChannel').value]??{bgMode:'none',bgValue:0,positiveThreshold:30};$('qBgMode').value=c.bgMode;$('qBgValue').value=c.bgValue;$('qThreshold').value=c.positiveThreshold;const max=f?2**channel($('qChannel').value).bitDepth-1:255;for(const id of ['qBgValue','qThreshold'])$(id).max=max;}
 function showMode(){const mode=$('qMode').value;$('qColorControls').hidden=mode!=='colors';$('qRgbControls').hidden=mode!=='rgb';$('qModeHelp').textContent=mode==='colors'?'统计图中可见颜色的面积与显示亮度。五种颜色是显示分类，不是恢复的五个原始荧光通道。':'对合并图解码后的 R / G / B 分量测量平均强度、背景校正总强度和阈值面积。';}
 function sync(){const f=current();if(!f)return;for(const [id,key] of Object.entries({qImageName:'name',qSample:'sample',qGroup:'group',qAcquisition:'acquisition',qScale:'scale'}))$(id).value=f[key]??'';const s=f.settings;$('qMode').value=s.mode;$('qTolerance').value=s.toleranceDeg;$('qSaturation').value=s.minSaturation*100;$('qBrightness').value=s.minValue;for(const [id,key] of Object.entries({qNuclear:'nuclearId',qNuclearThreshold:'nuclearThreshold',qMinArea:'minArea',qMaxArea:'maxArea',qSeedDistance:'seedDistance'}))$(id).value=s[key];$('qEdge').checked=s.excludeEdge;$('qSplit').checked=s.split;$('qIncludeCells').checked=false;$('qScaleLength').value=f.scaleLength??'';$('qScaleInfo').textContent=f.scaleLine?'标尺线 '+Math.hypot(f.scaleLine.ex-f.scaleLine.x,f.scaleLine.ey-f.scaleLine.y).toFixed(2)+' px':'';renderTargets();showRgb();showMode();}
 function list(){options('qImages',fields.map((f,i)=>[String(i),f.name]),String(active));sync();draw();}
 function readField(){const f=current();if(!f)throw Error('请先导入合并 IF 图');f.name=$('qImageName').value.trim()||f.name;f.sample=$('qSample').value.trim();f.group=$('qGroup').value.trim();f.acquisition=$('qAcquisition').value.trim();f.scale=$('qScale').value.trim()===''?null:$('qScale').valueAsNumber;if(f.scale!==null&&(!Number.isFinite(f.scale)||f.scale<=0))throw Error('μm/px 须为正数');f.settings.mode=$('qMode').value;return f;}
 function readColorSettings(){const f=readField(),next={toleranceDeg:$('qTolerance').valueAsNumber,minSaturation:$('qSaturation').valueAsNumber/100,minValue:$('qBrightness').valueAsNumber};if(!Number.isFinite(next.toleranceDeg)||next.toleranceDeg<1||next.toleranceDeg>90||!Number.isFinite(next.minSaturation)||next.minSaturation<0||next.minSaturation>1||!Number.isFinite(next.minValue)||next.minValue<0||next.minValue>255)throw Error('请检查色相容差、饱和度和亮度范围');Object.assign(f.settings,next);return f.settings;}
 function saveRgb(){const f=current();if(!f)return;const id=$('qChannel').value,max=2**channel(id).bitDepth-1,value=$('qBgValue').valueAsNumber,threshold=$('qThreshold').valueAsNumber;if(![value,threshold].every(v=>Number.isFinite(v)&&v>=0&&v<=max))throw Error('背景与阈值应在 0–'+max);f.settings.rgb[id]={bgMode:$('qBgMode').value,bgValue:value,positiveThreshold:threshold};}
 function background(f,id){const s=f.settings.rgb[id];if(s.bgMode==='none')return {mean:0,sd:null,pixels:null};if(s.bgMode==='manual')return {mean:s.bgValue,sd:null,pixels:null};return m.backgroundStats(dataset(f),id,f.backgrounds,f.exclusions);}
 function draw(){
  const f=current();if(!f){ctx.clearRect(0,0,canvas.width,canvas.height);return;}
  const ratio=Math.min(1,1200/f.w,800/f.h),w=Math.max(1,Math.round(f.w*ratio)),h=Math.max(1,Math.round(f.h*ratio));canvas.width=w;canvas.height=h;
  const image=ctx.createImageData(w,h),gain=Number($('qGain').value),view=$('qView').value;
  const comp=view==='merged'?null:channel(view,f);let assigned=null;
  if($('qMask').checked&&f.settings.mode==='colors'){try{const preview=new Uint8ClampedArray(w*h*4);for(let y=0;y<h;y++)for(let x=0;x<w;x++){const p=(Math.min(f.h-1,Math.floor(y*f.h/h))*f.w+Math.min(f.w-1,Math.floor(x*f.w/w)))*4,k=(y*w+x)*4;for(let c=0;c<4;c++)preview[k+c]=f.rgba[p+c];}assigned=colors.colorRegions({w,h,rgba:preview},f.settings.targets,f.settings).assignments;}catch(error){status(error.message);}}
  const rgbColors=f.settings.targets.map(t=>[1,3,5].map(i=>parseInt(t.color.slice(i,i+2),16)));
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
   const px=Math.min(f.w-1,Math.floor(x*f.w/w)),py=Math.min(f.h-1,Math.floor(y*f.h/h)),p=py*f.w+px,k=(y*w+x)*4;image.data[k+3]=255;
   if(comp){const v=Math.min(255,comp.data[p]/(2**comp.bitDepth-1)*255*gain);image.data[k]=image.data[k+1]=image.data[k+2]=v;}
   else for(let c=0;c<3;c++)image.data[k+c]=Math.min(255,f.rgba[p*4+c]*gain);
   if(assigned){const rgb=rgbColors[assigned[y*w+x]-1]??[0,0,0];for(let c=0;c<3;c++)image.data[k+c]=rgb[c];}
  }
  ctx.putImageData(image,0,0);ctx.save();ctx.scale(w/f.w,h/f.h);ctx.lineWidth=Math.max(1,f.w/500);ctx.font=Math.max(12,f.w/65)+'px sans-serif';
  function box(r,color,text){ctx.strokeStyle=color;ctx.fillStyle=color;if(r.points?.length){ctx.beginPath();r.points.forEach((p,i)=>i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y));ctx.closePath();ctx.stroke();ctx.fillText(text,r.points[0].x+2,r.points[0].y+Math.max(12,f.w/65));}else{ctx.strokeRect(r.x,r.y,r.w,r.h);ctx.fillText(text,r.x+2,r.y+Math.max(12,f.w/65));}}
  f.rois.forEach((r,i)=>box(r,'#38bdf8','ROI '+(i+1)));f.backgrounds.forEach((r,i)=>box(r,'#facc15','BG '+(i+1)));f.exclusions.forEach(r=>box(r,'#fb7185','排除'));
  for(const l of [f.scaleLine,tool==='scale'?drag:null].filter(Boolean)){ctx.strokeStyle='#facc15';ctx.beginPath();ctx.moveTo(l.x,l.y);ctx.lineTo(l.ex,l.ey);ctx.stroke();}
  if(drag&&tool!=='scale')box({x:drag.x,y:drag.y,w:drag.ex-drag.x,h:drag.ey-drag.y},'#fff','');
  if(poly?.length){ctx.strokeStyle='#fff';ctx.beginPath();poly.forEach((p,i)=>i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y));ctx.stroke();ctx.fillStyle='#facc15';for(const p of poly){ctx.beginPath();ctx.arc(p.x,p.y,Math.max(3,f.w/160),0,7);ctx.fill();}}
  for(const count of f.counts??[])for(const o of count.objects){ctx.strokeStyle=o.excluded?'#94a3b8':'#4ade80';ctx.beginPath();ctx.arc(o.x,o.y,Math.max(4,f.w/100),0,7);ctx.stroke();}
  ctx.restore();
 }
 function table(id,data,columns){$(id).innerHTML='<table><thead><tr>'+Object.values(columns).map(t=>'<th>'+esc(t)+'</th>').join('')+'</tr></thead><tbody>'+data.map(r=>'<tr>'+Object.keys(columns).map(k=>'<td>'+esc(fmt(r[k]))+'</td>').join('')+'</tr>').join('')+'</tbody></table>';}
 function condition(key){let h=2166136261;for(let i=0;i<key.length;i++){h^=key.charCodeAt(i);h=Math.imul(h,16777619);}return 'IF-'+(h>>>0).toString(16).padStart(8,'0');}
 function groups(){const metric=$('qMetric').value,kind=['colorPercent','displayMean'].includes(metric)?'color':metric==='cellTotal'?'nuclei':'rgb';return q.summarize(rows.filter(r=>r.kind===kind&&Number.isFinite(r[metric])).map(r=>{if(r.kind!=='rgb'||!['ctcf','correctedMean'].includes(metric))return r;const key=JSON.parse(r.analysisKey);delete key.threshold;return {...r,analysisKey:JSON.stringify(key)};}),metric);}
 function summary(){
  const gs=groups();table('qSummary',gs.map(g=>({...g,condition:condition(g.analysisKey)})),{group:'组别',channel:'颜色 / 分量',n:'样本 n',mean:'均值',sd:'SD',sem:'SEM',condition:'分析条件'});
  const cv=$('qChart'),x=cv.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,cv.width,cv.height);x.fillStyle='#17253a';x.font='14px sans-serif';x.fillText($('qMetric').selectedOptions[0].textContent+'（样本散点；均值 ± SD）',60,24);if(!gs.length)return;
  const values=gs.flatMap(g=>[g.mean-(g.sd||0),g.mean+(g.sd||0),...g.samples.map(s=>s.value)]);let lo=Math.min(0,...values),hi=Math.max(0,...values);if(lo===hi)hi=lo+1;const pad=(hi-lo)*.12;lo-=pad;hi+=pad;const Y=v=>260-(v-lo)/(hi-lo)*210,step=830/gs.length;x.font='11px sans-serif';
  for(let i=0;i<=4;i++){const v=lo+(hi-lo)*i/4,y=Y(v);x.strokeStyle='#dce4ee';x.beginPath();x.moveTo(60,y);x.lineTo(915,y);x.stroke();x.fillStyle='#64748b';x.fillText(fmt(v),2,y+4);}
  gs.forEach((g,i)=>{const cx=60+(i+.5)*step;x.strokeStyle='#2563eb';x.lineWidth=2;x.beginPath();x.moveTo(cx-12,Y(g.mean));x.lineTo(cx+12,Y(g.mean));if(g.sd!==null){x.moveTo(cx,Y(g.mean-g.sd));x.lineTo(cx,Y(g.mean+g.sd));}x.stroke();g.samples.forEach((s,j)=>{x.fillStyle='#0f9d8f';x.beginPath();x.arc(cx+((j%5)-2)*4,Y(s.value),3,0,7);x.fill();});x.fillStyle='#334155';x.textAlign='center';x.fillText(g.group+' / '+g.channel,cx,284,Math.max(15,step-4));x.fillText('n='+g.n+' / '+condition(g.analysisKey),cx,307,Math.max(15,step-4));x.textAlign='left';});
 }
 function render(){
  table('qResults',rows,{image:'视野',sample:'样本',group:'组别',roiIndex:'ROI',channel:'颜色 / 分量',kind:'分析模式',pixels:'有效像素',colorPixels:'颜色像素',colorPercent:'颜色面积 %',colorArea:'颜色面积',areaUnit:'面积单位',displayMean:'颜色内显示亮度',mean:'RGB 原始均值',background:'RGB 背景',correctedMean:'RGB 扣背景均值',ctcf:'RGB CTCF',positivePercent:'RGB 阳性面积 %',saturatedPercent:'饱和 %',cellTotal:'核候选数'});
  const last=rows.at(-1);$('qQuality').textContent=last?'最近测量：'+last.image+'。'+(last.qualityFlags?.join('；')||'请结合图像、颜色分类及采集条件复核。'):'';
  $('qHistory').hidden=!legacyRows.length;$('qProjectInfo').textContent='v4 项目保存合并图和分析记录。'+(legacyRows.length?'另外保留 '+legacyRows.length+' 条旧版历史记录，可单独导出。':'');summary();
 }
 function nuclearSettings(f){const s=f.settings;return {nuclearId:s.nuclearId,nuclearThreshold:s.nuclearThreshold,minArea:s.minArea,maxArea:s.maxArea,excludeEdge:s.excludeEdge,split:s.split,seedDistance:s.seedDistance};}
 function readNuclear(){const f=readField(),s=f.settings;s.nuclearId=$('qNuclear').value;s.nuclearThreshold=$('qNuclearThreshold').valueAsNumber;s.minArea=$('qMinArea').valueAsNumber;s.maxArea=$('qMaxArea').valueAsNumber;s.excludeEdge=$('qEdge').checked;s.split=$('qSplit').checked;s.seedDistance=$('qSeedDistance').valueAsNumber;if(!Number.isFinite(s.nuclearThreshold)||s.nuclearThreshold<0||s.nuclearThreshold>2**channel(s.nuclearId).bitDepth-1||!Number.isInteger(s.minArea)||!Number.isInteger(s.maxArea)||s.minArea<1||s.maxArea<s.minArea||!Number.isFinite(s.seedDistance)||s.seedDistance<1||s.seedDistance>500)throw Error('请检查核阈值、面积和种子间距');return s;}
 function countSignature(f){return JSON.stringify([f.id,f.rois,f.exclusions,nuclearSettings(f)]);}
 function showCounts(){const f=current(),all=f?.counts?.flatMap(c=>c.objects)??[],live=all.filter(o=>!o.excluded);$('qCounts').textContent=f?.counts?live.length+' 个核候选；手动排除 '+(all.length-live.length)+' 个。请检查后勾选保存。':'核候选需重新检测并检查。';}
 function detect(){const f=readField(),s=readNuclear();if(!f.rois.length)throw Error('请先圈选 ROI');const found=f.rois.map(r=>m.countNuclei(dataset(f),s.nuclearId,r,{...nuclearSettings(f),markerIds:[],exclusions:f.exclusions}));f.counts=found;f.countSignature=countSignature(f);f.reviewed=false;$('qIncludeCells').checked=false;showCounts();draw();status('已检测核候选，请目视复核；不据此恢复五个标记的共表达。');}
 function buildMeasurements(f,batchId,time){
  if(!f.sample||!f.group)throw Error(f.name+'：请填写样本 ID 和组别');if(!f.rois.length)throw Error(f.name+'：请先圈选 ROI');
  const fresh=[],freshObjects=[],s=f.settings,withCells=!!f.reviewed;
  if(withCells&&(!f.counts||f.countSignature!==countSignature(f)))throw Error(f.name+'：核候选参数已变化，请重新检测检查');
  const base=i=>({image:f.name,fieldId:f.id,sample:f.sample,group:f.group,acquisition:f.acquisition,roiIndex:i+1,roi:clone(f.rois[i]),backgroundRegions:clone(f.backgrounds),exclusions:clone(f.exclusions),source:clone(f.source),version:VERSION,analysisVersion:VERSION,batchId,time});
  for(let i=0;i<f.rois.length;i++){
   if(s.mode==='colors'){
    const measured=colors.measureColors(f,s.targets,f.rois[i],{toleranceDeg:s.toleranceDeg,minSaturation:s.minSaturation,minValue:s.minValue,exclusions:f.exclusions,scale:f.scale});
    for(const result of measured){const target=s.targets.find(t=>t.id===result.id),key=JSON.stringify({version:VERSION,kind:'color',targetId:target.id,targetColor:target.color,targets:s.targets,toleranceDeg:s.toleranceDeg,minSaturation:s.minSaturation,minValue:s.minValue,acquisition:f.acquisition,previewMax:f.source.previewMax??255});fresh.push({...base(i),...result,kind:'color',channel:target.name,analysisKey:key,settings:clone(s),qualityFlags:['统计合并图可见颜色，不能解释为五个原始标记的独立强度或共表达']});}
   }else{
    for(const c of f.channels){const config=s.rgb[c.id],bg=background(f,c.id),result=m.measure(dataset(f),c.id,f.rois[i],{background:bg.mean,positiveThreshold:config.positiveThreshold,minThr:0,maxThr:2**c.bitDepth-1,thresholdSource:'raw',scale:f.scale,exclusions:f.exclusions});const flags=['数值来源：合并图 '+c.id+' 分量'];if(result.saturatedPixels)flags.push('存在饱和像素');if(config.bgMode==='none')flags.push('未扣背景');if(!f.acquisition)flags.push('未填写采集 / 导出条件');fresh.push({...base(i),...result,kind:'rgb',channel:c.name,component:c.id,backgroundStats:bg,analysisKey:JSON.stringify({version:VERSION,kind:'rgb',id:c.id,bitDepth:c.bitDepth,bgMode:config.bgMode,bgValue:config.bgMode==='manual'?config.bgValue:undefined,threshold:config.positiveThreshold,acquisition:f.acquisition}),settings:clone(config),qualityFlags:flags});}
   }
   if(withCells){const all=f.counts[i].objects,live=all.filter(o=>!o.excluded),cfg=nuclearSettings(f);fresh.push({...base(i),kind:'nuclei',channel:'核候选 / '+cfg.nuclearId,cellTotal:live.length,analysisKey:JSON.stringify({version:VERSION,kind:'nuclei',settings:cfg,bitDepth:channel(cfg.nuclearId,f).bitDepth,maxValue:channel(cfg.nuclearId,f).maxValue,acquisition:f.acquisition}),settings:cfg,qualityFlags:['合并图颜色可能混入其他标记，核候选需人工复核']});all.forEach((o,j)=>freshObjects.push({...base(i),objectId:j+1,x:o.x,y:o.y,pixels:o.area,area:f.scale===null?null:o.area*f.scale*f.scale,nuclearMean:o.nuclearMean,excluded:!!o.excluded,nuclearId:s.nuclearId,settings:cfg}));}
  }
  return {rows:fresh,objects:freshObjects};
 }
 function measure(all=false){const f=readField();if(f.settings.mode==='colors')readColorSettings();else saveRgb();f.reviewed=$('qIncludeCells').checked;if(f.reviewed)readNuclear();const batchId='B'+Date.now().toString(36)+'-'+(++seq),time=new Date().toISOString(),targets=all?fields:[f],fresh=targets.map(item=>buildMeasurements(item,batchId,time));rows.push(...fresh.flatMap(r=>r.rows));objects.push(...fresh.flatMap(r=>r.objects));render();status('已加入 '+fresh.reduce((n,r)=>n+r.rows.length,0)+' 条结果，完成 '+targets.length+' 个合并图视野。');}
 function download(name,body,type){const url=URL.createObjectURL(new Blob([body],{type})),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),10000);}
 function exportCsv(name,records,preferred=[]){const keys=Array.from(new Set([...preferred,...records.flatMap(Object.keys)]));download(name,q.csv([keys,...records.map(r=>keys.map(k=>r[k]!==null&&typeof r[k]==='object'?JSON.stringify(r[k]):r[k]))]),'text/csv;charset=utf-8');}
 function bytesBase64(bytes){const parts=[];for(let i=0;i<bytes.length;i+=16384)parts.push(String.fromCharCode(...bytes.subarray(i,i+16384)));return btoa(parts.join(''));}
 function base64Bytes(text){if(typeof text!=='string')throw Error('项目图像数据损坏');return Uint8Array.from(atob(text),c=>c.charCodeAt(0));}
 function encodePlane(c){if(c.bitDepth===8)return bytesBase64(c.data);const bytes=new Uint8Array(c.data.length*2),view=new DataView(bytes.buffer);for(let i=0;i<c.data.length;i++)view.setUint16(i*2,c.data[i],true);return bytesBase64(bytes);}
 function decodePlane(c,n){const bytes=base64Bytes(c.data);if(![8,16].includes(c.bitDepth)||bytes.length!==n*(c.bitDepth/8))throw Error('项目 RGB 分量长度或位深损坏');if(c.bitDepth===8)return bytes;const result=new Uint16Array(n),view=new DataView(bytes.buffer);for(let i=0;i<n;i++)result[i]=view.getUint16(i*2,true);return result;}
 function totalBytes(data){return data.reduce((n,f)=>n+f.rgba.byteLength+f.channels.reduce((sum,c)=>sum+c.data.byteLength,0),0);}
 function validateField(f){
  m.validateDataset(dataset(f));const depth=f.channels[0].bitDepth,fileMax=2**depth-1;
  if(f.channels.some(c=>c.bitDepth!==depth||!Number.isInteger(c.maxValue)||c.maxValue<1||c.maxValue>fileMax))throw Error('项目 RGB 位深或饱和上限无效');
  for(let p=0;p<f.w*f.h;p++){if(f.rgba[p*4+3]!==255)throw Error('项目合并图包含透明像素');for(let c=0;c<3;c++)if(f.rgba[p*4+c]!==Math.round(f.channels[c].data[p]*255/fileMax))throw Error('项目合并预览与 RGB 原始分量不一致');}
  const s=f.settings;if(!['R','G','B'].includes(s.nuclearId)||!Number.isFinite(s.nuclearThreshold)||s.nuclearThreshold<0||s.nuclearThreshold>fileMax||!Number.isInteger(s.minArea)||!Number.isInteger(s.maxArea)||s.minArea<1||s.maxArea<s.minArea||!Number.isFinite(s.seedDistance)||s.seedDistance<1||s.seedDistance>500)throw Error('项目核候选参数损坏');
  colors.measureColors(f,s.targets,{x:0,y:0,w:1,h:1},{toleranceDeg:s.toleranceDeg,minSaturation:s.minSaturation,minValue:s.minValue});
 }
 function snapshot(){const f=readField();if(f.settings.mode==='colors')readColorSettings();else saveRgb();for(const item of fields)validateField(item);const payload={format:'BioQuant-IF',version:4,softwareVersion:VERSION,active,fields:fields.map(item=>({...item,rgba:bytesBase64(item.rgba),channels:item.channels.map(c=>({...c,data:encodePlane(c)})),counts:null,countSignature:null,reviewed:false})),rows,objects,legacyRows};return payload}
 window.mergedProjects={columns:()=>groups().map(g=>({name:[g.group,g.channel,condition(g.analysisKey)].join(' · '),values:g.samples.map(s=>s.value)})),clear(){fields=[];rows=[];objects=[];legacyRows=[];active=-1;poly=drag=null;list();render();status('请导入图片。')},save:snapshot,load:d=>openProject(new Blob([JSON.stringify(d)]))};
 function saveProject(){const payload=snapshot();download('BioQuant-IF-merged-project.json',JSON.stringify(payload),'application/json');status('合并图项目已导出。');}
 function restoredField(raw){
  if(!raw||!Number.isInteger(raw.w)||!Number.isInteger(raw.h)||raw.w<1||raw.h<1||raw.w*raw.h>25000000||typeof raw.name!=='string'||!Array.isArray(raw.channels)||raw.channels.length!==3)throw Error('项目合并图结构损坏');
  const n=raw.w*raw.h,rgba=base64Bytes(raw.rgba);if(rgba.length!==n*4)throw Error('项目合并图像素长度损坏');
  const channels=raw.channels.map((c,i)=>{if(c.id!==['R','G','B'][i]||typeof c.name!=='string')throw Error('项目 RGB 分量标记损坏');return {...c,data:decodePlane(c,n)};});
  const f={...raw,rgba:new Uint8ClampedArray(rgba),channels,source:raw.source??{name:raw.name,kind:'merged-rgb',bitDepth:channels[0].bitDepth,warnings:[]},settings:{...defaultSettings(),...raw.settings},counts:null,countSignature:null,reviewed:false};
  if(!['rgb','colors'].includes(f.settings.mode)||!Array.isArray(f.settings.targets)||f.settings.targets.length<1||f.settings.targets.length>12)throw Error('项目分析模式或颜色设置损坏');
  colors.measureColors(f,f.settings.targets,{x:0,y:0,w:1,h:1},{toleranceDeg:f.settings.toleranceDeg,minSaturation:f.settings.minSaturation,minValue:f.settings.minValue});
  for(const id of ['R','G','B']){const s=f.settings.rgb?.[id],max=2**channels.find(c=>c.id===id).bitDepth-1;if(!s||!['none','roi','manual'].includes(s.bgMode)||![s.bgValue,s.positiveThreshold].every(v=>Number.isFinite(v)&&v>=0&&v<=max))throw Error('项目背景 / 阈值损坏');}
  for(const key of ['rois','backgrounds','exclusions']){if(!Array.isArray(f[key]))throw Error('项目选区损坏');f[key]=f[key].map(r=>m.rectangle(r,f.w,f.h));}
  if(typeof f.sample!=='string'||typeof f.group!=='string'||f.scale!==null&&(!Number.isFinite(f.scale)||f.scale<=0))throw Error('项目样本或标定损坏');f.acquisition=String(f.acquisition??'');validateField(f);return f;
 }
 function migrate(p){
  const result=[];let skipped=0;
  const candidates=p.version<=2?p.images:p.fields;if(!Array.isArray(candidates))throw Error('旧项目结构损坏');
  for(const old of candidates){
   const raw=p.version<=2?old.data:old.reference?.rgba;if(!raw){skipped++;continue;}if(!Number.isInteger(old.w)||!Number.isInteger(old.h)||old.w<1||old.h<1||old.w*old.h>25000000)throw Error('旧项目图像尺寸损坏');
   const rgba=base64Bytes(raw);if(rgba.length!==old.w*old.h*4)throw Error('旧项目合并图像素长度损坏');const channels=['R','G','B'].map((id,c)=>{const data=new Uint8Array(old.w*old.h);for(let i=0;i<data.length;i++)data[i]=rgba[i*4+c];return {id,name:['红色分量 R','绿色分量 G','蓝色分量 B'][c],data,bitDepth:8,maxValue:255};});
   const f=makeField({w:old.w,h:old.h,rgba:new Uint8ClampedArray(rgba),channels,source:{name:old.name,kind:'merged-rgb',bitDepth:8,previewMax:255,warnings:['从旧项目已保存的 RGB 合并图迁移']}} ,old.name);
   f.sample=old.sample??p.fields?.qSample??'sample-1';f.group=old.group??p.fields?.qGroup??'control';f.acquisition=old.acquisition??p.fields?.qAcquisition??'';f.scale=old.scale??null;f.rois=old.rois?.length?old.rois:[{x:0,y:0,w:f.w,h:f.h}];f.backgrounds=old.backgrounds??(old.bg?[old.bg]:[]);f.exclusions=old.exclusions??[];f.autoROI=false;
   result.push({...f,rgba:bytesBase64(f.rgba),channels:f.channels.map(c=>({...c,data:encodePlane(c)}))});
  }
  if(!result.length)throw Error('此旧项目没有已保存的合并图，请直接导入合并 IF 图');return {fields:result,rows:[],objects:[],legacyRows:[...(p.legacyRows??[]),...(p.rows??[])],skipped};
 }
 async function openProject(file){
  if(!file)return;if(file.size>600*1024*1024)throw Error('项目超过 600 MB，请按样本拆分');const p=JSON.parse(await file.text());if(p.format!=='BioQuant-IF'||![1,2,3,4].includes(p.version))throw Error('项目格式不支持');const restored=p.version===4?p:migrate(p);if(!Array.isArray(restored.fields)||!restored.fields.length||!Array.isArray(restored.rows)||!Array.isArray(restored.objects))throw Error('项目结构不完整');const next=restored.fields.map(restoredField);if(totalBytes(next)>MAX_BYTES)throw Error('项目原始像素超过 350 MB');
  if(!restored.rows.every(r=>r&&['rgb','color','nuclei'].includes(r.kind)&&typeof r.sample==='string'&&typeof r.group==='string'&&typeof r.channel==='string'&&typeof r.analysisKey==='string'))throw Error('项目测量记录损坏');
  if((fields.length||rows.length)&&!confirm('打开项目会替换当前 IF 工作区，未保存内容将丢失。继续？'))return false;
  fields=next;active=Number.isInteger(p.active)?Math.max(0,Math.min(p.active,fields.length-1)):0;rows=restored.rows;objects=restored.objects;legacyRows=restored.legacyRows??[];list();render();status('项目已恢复。'+(restored.skipped?'已跳过 '+restored.skipped+' 个没有合并图的旧视野。':'')+'核候选需重新检测检查。',true);
 }
 function methodExport(){
  const meta={software:'BioQuant',version:VERSION,input:'merged-image',exportedAt:new Date().toISOString(),fields:fields.map(f=>({name:f.name,sample:f.sample,group:f.group,acquisition:f.acquisition,source:f.source,rois:f.rois,backgrounds:f.backgrounds,exclusions:f.exclusions,scale:f.scale,settings:f.settings})),rows,objects,legacyRows};
  const notes=['# BioQuant 合并 IF 图分析记录','输入为一张合并图。RGB 分量是解码后的图像数值；可见颜色区域是显示颜色分类，均不能恢复五个原始荧光标记的独立强度。','颜色模式：RGB 转 HSV，按色相圆周距离不超过容差且达到 S / V 下限，将像素互斥分配给最近目标色相；同距离按颜色表顺序。无色灰 / 白 / 黑不作为目标色。面积百分比 = 匹配该颜色的像素数 / 有效 ROI 像素数 × 100。颜色内显示亮度取匹配像素 V=max(R,G,B) 的均值；不做背景校正总荧光或原标记共表达推断。','RGB 模式：扣背景均值 = 原始分量均值 − 所选背景均值；CTCF = 原始分量像素和 − 有效像素数 × 背景均值。保留负值；阳性面积按扣背景分量强度严格 > 阈值。RGB TIFF 的原始位深保留，预览缩放不参与原始强度测量。','ROI 与背景区分开指定；排除区同时作用于 ROI 和背景。核候选基于选定 RGB 分量阈值连通域 / 可选分水岭，只提供候选计数，不推断五标记共表达或细胞类型。','分组先对同一样本 ROI / 视野等权平均，再以生物学样本计算 n、样本 SD 和 SEM；不同颜色定义、模式或相关参数分开汇总。','方法参考：Waters 2009 https://doi.org/10.1083/jcb.200903097；Dunn et al. 2011 https://doi.org/10.1152/ajpcell.00462.2010。颜色区域分类是本软件显示图处理约定，不等于这些文献已验证合并图生物标记定量。','```json',JSON.stringify(meta,null,2),'```'];download('IF-merged-methods.md',notes.join('\n\n'),'text/markdown;charset=utf-8');
 }
 async function importFiles(files){
  if(!files.length)return;let template=current();if(template){readField();if(template.settings.mode==='colors')readColorSettings();else saveRgb();}setBusy(true);status('正在读取合并 IF 图…',true);
  try{const decoded=[];for(const file of files){const image=await reader.readMerged(file);const f=makeField(image,file.name,template);if(template&&template.channels[0].bitDepth!==f.channels[0].bitDepth){f.settings.rgb=defaultSettings().rgb;f.settings.nuclearThreshold=60;}decoded.push(f);}if(totalBytes([...fields,...decoded])>MAX_BYTES)throw Error('当前图像像素超过 350 MB，请拆分项目');fields.push(...decoded);active=fields.length-decoded.length;poly=null;drag=null;list();const f=current();$('qView').value='merged';$('qGain').value=1;draw();status('已导入 '+decoded.length+' 张合并 IF 图；当前 '+f.name+'：'+f.w+' × '+f.h+'，已建立整图 ROI，可以直接测量。',true);canvas.scrollIntoView({block:'nearest'});}finally{setBusy(false);}
 }
 function demo(){
  const w=480,h=320,rgba=new Uint8ClampedArray(w*h*4),targets=initialTargets(),rgb=targets.map(t=>[1,3,5].map(i=>parseInt(t.color.slice(i,i+2),16)));
  for(let p=0;p<w*h;p++){rgba[p*4]=rgba[p*4+1]=rgba[p*4+2]=8;rgba[p*4+3]=255;}
  for(let i=0;i<5;i++)for(let y=45;y<260;y++)for(let x=25+i*90;x<85+i*90;x++){const p=(y*w+x)*4;for(let c=0;c<3;c++)rgba[p+c]=rgb[i][c];}
  const channels=['R','G','B'].map((id,c)=>{const data=new Uint8Array(w*h);for(let p=0;p<data.length;p++)data[p]=rgba[p*4+c];return {id,name:['红色分量 R','绿色分量 G','蓝色分量 B'][c],data,bitDepth:8,maxValue:255};});
  const f=makeField({w,h,rgba,channels,source:{name:'五色合并示例（非实验数据）',kind:'merged-rgb',bitDepth:8,previewMax:255,warnings:[]}},'五色合并示例（非实验数据）');f.backgrounds=[{x:5,y:5,w:15,h:15}];f.acquisition='合成显示图，非实验采集';fields.push(f);active=fields.length-1;list();status('五色合并示例已显示，可直接测量五种颜色区域。',true);
 }
 function position(e){const f=current(),r=canvas.getBoundingClientRect();return {x:Math.max(0,Math.min(f.w,(e.clientX-r.left)*f.w/r.width)),y:Math.max(0,Math.min(f.h,(e.clientY-r.top)*f.h/r.height))};}
 function commitPoly(){if(!poly||poly.length<3)throw Error('多边形至少需要 3 个点');const f=current(),points=poly.map(p=>({...p}));const xs=points.map(p=>p.x),ys=points.map(p=>p.y);const r=m.rectangle({x:Math.min(...xs),y:Math.min(...ys),w:Math.max(...xs)-Math.min(...xs),h:Math.max(...ys)-Math.min(...ys),points},f.w,f.h);if(tool==='roi'&&f.autoROI){f.rois=[r];f.autoROI=false;}else f[tool==='bg'?'backgrounds':tool==='exclude'?'exclusions':'rois'].push(r);poly=null;invalidate();draw();status('多边形选区已添加。');}
 tab.onclick=()=>{for(const id of ['wbWrap','ifWrap','qpcrWrap'])$(id).style.display='none';document.querySelectorAll('.tabs .tab').forEach(b=>b.classList.remove('on'));tab.classList.add('on');panel.style.display='';draw();};
 for(const id of ['btnModeCtrl','btnModeTgt','btnModeIF','btnModeQpcr'])$(id).addEventListener('click',()=>{panel.style.display='none';tab.classList.remove('on');if(typeof window.applyModeUI==='function')window.applyModeUI();});
 on('qFiles','change',async e=>{try{await importFiles(Array.from(e.target.files));}finally{e.target.value='';}});
 on('qImages','change',e=>{const next=Number(e.target.value);if(current()){readField();if(current().settings.mode==='colors')readColorSettings();else saveRgb();current().reviewed=$('qIncludeCells').checked;}active=next;poly=null;drag=null;list();showCounts();});
 on('qMode','change',()=>{if(current())readField();const mode=$('qMode').value,metric=$('qMetric').value;if(mode==='rgb'&&['colorPercent','displayMean'].includes(metric))$('qMetric').value='correctedMean';else if(mode==='colors'&&['correctedMean','ctcf','positivePercent'].includes(metric))$('qMetric').value='colorPercent';showMode();summary();draw();});on('qChannel','change',showRgb);
 for(const id of ['qBgMode','qBgValue','qThreshold'])on(id,'change',saveRgb);
 for(const id of ['qTolerance','qSaturation','qBrightness'])on(id,'change',()=>{readColorSettings();draw();});
 on('qColors','change',e=>{const row=e.target.closest('tr[data-index]'),f=current();if(!row||!f)return;const t=f.settings.targets[Number(row.dataset.index)],key=e.target.dataset.key;if(key==='name')t.name=e.target.value.trim()||t.id;if(key==='color')t.color=e.target.value;draw();});
 click('qAddColor',()=>{const s=readColorSettings();if(s.targets.length>=12)throw Error('最多 12 种可见颜色');const choices=['#00ffff','#ff8000','#8000ff','#80ff00','#0080ff','#ff0080','#ffbf00'],used=s.targets.map(t=>t.color.toLowerCase()),value=choices.find(c=>!used.includes(c));s.targets.push({id:'color'+Date.now().toString(36),name:'颜色 '+(s.targets.length+1),color:value??'#0080ff'});renderTargets();draw();});
 click('qRemoveColor',()=>{const s=readColorSettings();if(s.targets.length<=1)throw Error('至少保留一种显示颜色');s.targets.pop();renderTargets();draw();});
 for(const id of ['qView','qGain','qMask'])on(id,'input',draw);
 for(const id of ['qImageName','qSample','qGroup','qAcquisition','qScale'])on(id,'change',()=>{readField();options('qImages',fields.map((f,i)=>[String(i),f.name]),String(active));});
 for(const [id,next] of [['qRoi','roi'],['qBg','bg'],['qExclude','exclude'],['qScaleTool','scale'],['qManual','manual']])click(id,()=>{if(!current())throw Error('请先导入合并 IF 图');tool=next;poly=null;drag=null;draw();status(next==='manual'?'点击已检测核候选，切换排除 / 恢复。':$('qShape').value==='polygon'&&next!=='scale'?'单击添加顶点，点回起点或按 Enter 闭合，Esc 取消。':'在图像上拖动绘制选区。');});
 click('qFull',()=>{const f=readField();f.rois=[{x:0,y:0,w:f.w,h:f.h}];f.autoROI=true;invalidate();draw();});
 for(const [id,key] of [['qClearRoi','rois'],['qUndoBg','backgrounds'],['qUndoExclude','exclusions']])click(id,()=>{readField()[key].pop();invalidate();poly=null;draw();});
 on('qShape','change',()=>{poly=null;drag=null;draw();});
 canvas.addEventListener('pointerdown',e=>{
  const f=current();if(!f||busy)return;const p=position(e);
  if(tool==='manual'){const nearest=(f.counts??[]).flatMap(c=>c.objects).map(o=>({o,d:Math.hypot(o.x-p.x,o.y-p.y)})).sort((a,b)=>a.d-b.d)[0];if(nearest?.d<=Math.max(6,f.w/80)){nearest.o.excluded=!nearest.o.excluded;f.reviewed=false;$('qIncludeCells').checked=false;showCounts();draw();}return;}
  if($('qShape').value==='polygon'&&tool!=='scale'){if(poly?.length>=3&&Math.hypot(p.x-poly[0].x,p.y-poly[0].y)<=Math.max(8,f.w/60)){try{commitPoly();}catch(error){fail(error);poly=null;draw();}return;}poly=poly?[...poly,p]:[p];draw();return;}
  drag={...p,ex:p.x,ey:p.y};canvas.setPointerCapture(e.pointerId);
 });
 canvas.addEventListener('pointermove',e=>{if(!drag)return;const p=position(e);drag.ex=p.x;drag.ey=p.y;draw();});
 canvas.addEventListener('pointerup',e=>{if(!drag)return;const f=current(),p=position(e);try{if(tool==='scale'){if(Math.hypot(p.x-drag.x,p.y-drag.y)<1)throw Error('标尺线至少 1 像素');f.scaleLine={x:drag.x,y:drag.y,ex:p.x,ey:p.y};f.scale=null;sync();}else{const r=m.rectangle({x:drag.x,y:drag.y,w:p.x-drag.x,h:p.y-drag.y},f.w,f.h);if(tool==='roi'&&f.autoROI){f.rois=[r];f.autoROI=false;}else f[tool==='bg'?'backgrounds':tool==='exclude'?'exclusions':'rois'].push(r);invalidate();}status('选区已更新，可以重新测量。');}catch(error){fail(error);}finally{drag=null;draw();}});
 canvas.addEventListener('pointercancel',()=>{drag=null;draw();});
 document.addEventListener('keydown',e=>{if(!poly?.length||panel.style.display==='none')return;if(e.key==='Escape'){poly=null;draw();}else if(e.key==='Enter'&&poly.length>=3){try{commitPoly();}catch(error){poly=null;fail(error);draw();}}});
 click('qCalibrate',()=>{const f=readField(),length=$('qScaleLength').valueAsNumber;if(!f.scaleLine||!Number.isFinite(length)||length<=0)throw Error('请画标尺线并填写实际长度');f.scaleLength=length;f.scale=length/Math.hypot(f.scaleLine.ex-f.scaleLine.x,f.scaleLine.ey-f.scaleLine.y);sync();status('标定已应用：'+f.scale+' μm/px。');});
 click('qScaleClear',()=>{const f=readField();f.scale=null;f.scaleLine=null;f.scaleLength=null;sync();draw();});
 for(const id of ['qNuclear','qNuclearThreshold','qMinArea','qMaxArea','qEdge','qSplit','qSeedDistance'])on(id,'change',()=>{readNuclear();invalidate();});
 on('qIncludeCells','change',()=>{if(current())current().reviewed=$('qIncludeCells').checked;});
 click('qCount',detect);click('qMeasure',()=>measure(false));click('qMeasureAll',()=>measure(true));click('qDemo',demo);
 click('qDelete',()=>{const batch=rows.at(-1)?.batchId;if(batch){rows=rows.filter(r=>r.batchId!==batch);objects=objects.filter(o=>o.batchId!==batch);render();}});
 click('qExport',()=>exportCsv('IF-merged-measurements.csv',rows,['kind','image','sample','group','roiIndex','channel','colorPixels','colorPercent','displayMean','mean','background','correctedMean','ctcf','positivePercent','cellTotal']));
 click('qObjectCsv',()=>exportCsv('IF-merged-nuclei.csv',objects,['image','sample','group','roiIndex','objectId','x','y','pixels','nuclearMean','excluded']));
 click('qSampleCsv',()=>exportCsv('IF-merged-samples.csv',groups().flatMap(g=>g.samples.map(s=>({metric:$('qMetric').value,group:g.group,channel:g.channel,sample:s.sample,ROI_measurements:s.fields,sample_mean:s.value,condition_id:condition(g.analysisKey),condition_parameters:g.analysisKey})))));
 click('qSummaryCsv',()=>exportCsv('IF-merged-groups.csv',groups().map(g=>({metric:$('qMetric').value,group:g.group,channel:g.channel,biological_n:g.n,mean:g.mean,SD:g.sd,SEM:g.sem,condition_id:condition(g.analysisKey),condition_parameters:g.analysisKey}))));
 on('qMetric','change',summary);click('qChartPng',()=>{const a=document.createElement('a');a.href=$('qChart').toDataURL('image/png');a.download='IF-merged-groups.png';a.click();});
 click('qSave',saveProject);click('qMethods',methodExport);click('qOpen',()=>$('qProject').click());on('qProject','change',async e=>{try{await openProject(e.target.files[0]);}finally{e.target.value='';}});click('qHistory',()=>exportCsv('IF-historical-measurements.csv',legacyRows));
 showMode();renderTargets();render();
})();
