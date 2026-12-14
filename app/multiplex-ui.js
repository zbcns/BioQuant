(() => {
 'use strict';
 const q=window.BioQuant, m=window.BioQuantMultiplex, reader=window.BioQuantImport;
 const VERSION='0.4.0', MAX_CHANNELS=12, MAX_BYTES=350*1024*1024;
 const $=id=>document.getElementById(id);
 const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const fmt=value=>value===null||value===undefined?'—':typeof value==='number'?Number(value.toFixed(5)).toString():Array.isArray(value)?value.join('；'):String(value);
 const palette=['#3979ff','#23c568','#ff514b','#e34edb','#24ced4','#ffac33','#a875ff','#c7e341','#ff87a8','#74c6ff','#9ee4bb','#eac3ff'];
 const tab=document.createElement('button');tab.className='tab';tab.textContent='⑤ 免疫荧光定量 / 细胞计数';document.querySelector('.tabs').append(tab);
 const panel=document.createElement('section');panel.id='quantWrap';panel.style.display='none';panel.innerHTML=`
 <style>
 #quantWrap .scroll{overflow:auto;max-width:100%}#quantWrap .results table{width:max-content;min-width:100%}
 #quantWrap th,#quantWrap td{white-space:nowrap}#quantWrap td.notes{white-space:normal;min-width:220px;max-width:400px}
 #qChannels input[type=text]{width:125px}#qChannels input[type=color]{width:34px;height:30px;padding:1px}
 #qCanvas{max-width:100%;max-height:620px;width:auto;cursor:crosshair;background:#080c13}#quantWrap .minor{font-size:12px;color:#64748b}
 #quantWrap .metric-grid{display:grid;grid-template-columns:1fr 1fr;gap:6px}#quantWrap .metric-grid input{width:100%;box-sizing:border-box}
 </style>
 <div class="wrap"><div>
 <div class="card"><h2>多标记免疫荧光 <span class="tag">v0.4.0 · 独立通道</span></h2>
 <div class="row"><button id="qNew">新建视野</button><select id="qImages" aria-label="视野"></select><button id="qDemo">四标五色示例</button></div>
 <div class="row"><label>视野名称 <input id="qImageName" maxlength="120"></label><label>导入起始通道 <select id="qImportStart"></select></label></div>
 <div class="row"><label>导入独立灰度通道 <input id="qFiles" type="file" accept=".tif,.tiff,.png" multiple></label><button id="qAddChannel">增加通道</button><button id="qRemoveChannel">删除最后通道</button></div>
 <p class="minor">默认 5 个通道，可扩展至 12 个。可一次选中同一视野的多个文件，按文件名排序依次放入通道；请核对名称与文件对应。支持单页灰度 8/16 位 TIFF、8 位灰度 PNG。尺寸必须一致，不自动缩放或配准。</p>
 <div class="scroll" id="qChannels"></div>
 <div class="row"><label>合并参考图 <input id="qReference" type="file" accept="image/png,image/jpeg"></label><button id="qClearReference">移除参考图</button></div>
 <p id="qReferenceInfo" class="minor">合并图仅显示，不从 RGB 推测或恢复五个通道。</p>
 <label><input id="qAligned" type="checkbox">已确认本视野各独立通道来自同一位置，并已配准、检查单染对照与串色</label>
 <div class="row"><label>预览 <select id="qView"><option value="composite">通道伪彩合成</option><option value="reference">合并参考图（仅显示）</option></select></label><label><input id="qMask" type="checkbox">当前设置通道的阈值掩膜</label></div>
 <div class="row"><label>选区形状 <select id="qShape"><option value="rect">矩形（拖动）</option><option value="polygon">多边形（单击加点，点回起点或按 Enter 闭合，Esc 取消）</option></select></label></div><div class="row"><button id="qRoi" class="primary">框选 ROI</button><button id="qFull">整图 ROI</button><button id="qClearRoi">删除最后 ROI</button><button id="qBg">添加背景区</button><button id="qUndoBg">撤销背景区</button><button id="qExclude">框选排除区</button><button id="qUndoExclude">撤销排除区</button><button id="qScaleTool">画标尺线</button></div>
 <canvas id="qCanvas" width="800" height="400"></canvas><p id="qStatus" role="status" class="muted">导入独立通道，或使用四标五色示例。</p></div>
 <div class="card"><h2>质量检查</h2><div id="qQuality" class="muted">测量后显示逐通道与 ROI 的复核提示。</div></div>
 <div class="card"><h2>定量结果</h2><div class="row"><button id="qExport">导出明细 CSV</button><button id="qObjectCsv">导出逐核多标记 CSV</button><button id="qMethods">导出方法与参数</button><button id="qDelete">撤销上次测量</button></div>
 <details open><summary>逐通道强度 / 阳性面积</summary><div id="qResults" class="scroll results"></div></details>
 <details open><summary>通道对共定位</summary><div id="qPairResults" class="scroll results"></div></details>
 <details open><summary>多标记像素组合 / 核内组合</summary><div id="qComboResults" class="scroll results"></div></details></div>
 <div class="card"><h2>生物学样本汇总</h2><div class="row"><select id="qMetric" aria-label="汇总指标">
 <option value="correctedMean">扣背景平均强度</option><option value="ctcf">CTCF</option><option value="positivePercent">单通道阳性面积 %</option><option value="thresholdMean">阈值内 Mean</option><option value="thresholdPercent">阈值范围面积 %</option><option value="pearsonR">Pearson r</option><option value="tM1">tM1</option><option value="tM2">tM2</option><option value="overlapPercent">双阳面积 %</option><option value="combinationPercent">多标记同时阳性面积 %</option><option value="cellPatternPercent">核内互斥组合 %</option><option value="cellTotal">核对象数</option></select><button id="qSampleCsv">导出样本 CSV</button><button id="qSummaryCsv">导出分组 CSV</button><button id="qChartPng">导出图 PNG</button><button id="qStatsCsv">导出检验 CSV</button></div>
 <p class="minor">同一样本的 ROI / 视野先等权平均，再按真实生物学样本计算 n、均值 ± SD。不同标记身份、位深、相关阈值、背景策略、采集条件记录分开汇总。细胞核与像素不自动构成独立重复。</p>
 <div id="qSummary" class="scroll"></div><canvas id="qChart" width="1000" height="350" style="max-width:100%;background:white"></canvas><h3>组间检验（以生物学样本为单位）</h3><div id="qStats" class="scroll"></div></div>
 <div class="card"><h2>项目</h2><div class="row"><button id="qSave">保存荧光定量项目</button><button id="qOpen">打开荧光定量项目</button><input id="qProject" type="file" accept=".json" hidden></div><p class="minor">v3 项目保存独立原始通道、参考图、每通道参数和结果；可读取旧 v1/v2 RGB 项目。旧三色数据不会自动产生第四、第五通道。</p></div>
 </div><aside>
 <div class="card"><h2>样本与标定</h2><div class="row"><label>生物学样本 ID <input id="qSample" value="sample-1"></label><label>组别 <input id="qGroup" value="control"></label><label>采集条件记录 <input id="qAcquisition" maxlength="240" placeholder="批次、曝光、增益、物镜"></label></div>
 <label>像素尺寸 μm/px <input id="qScale" type="number" min="0" step="any" placeholder="未标定"></label><div class="row"><label>标尺实际长度 μm <input id="qScaleLength" type="number" min="0" step="any"></label><button id="qCalibrate">应用标定</button><button id="qScaleClear">清除标定</button></div><p id="qScaleInfo" class="minor"></p></div>
 <div class="card"><h2>逐通道参数</h2><label>当前设置通道 <select id="qChannel"></select></label><p id="qSource" class="minor"></p>
 <div class="row"><label>背景模式 <select id="qBgMode"><option value="roi">背景选区均值</option><option value="manual">手动固定背景</option><option value="none">不扣背景</option></select></label><label>固定背景 <input id="qBgValue" type="number" min="0" step="any"></label></div>
 <div class="row"><label>范围来源 <select id="qThresholdSource"><option value="corrected">扣背景后</option><option value="raw">原始通道</option></select></label></div>
 <div class="metric-grid"><label>MinThr（含）<input id="qMinThr" type="number" min="0" step="1"></label><label>MaxThr（含）<input id="qMaxThr" type="number" min="0" step="1"></label><label>阳性阈值（扣背景后 &gt;）<input id="qThreshold" type="number" min="0" step="any"></label><label>有效饱和上限<input id="qNativeMax" type="number" min="1" step="1"></label></div>
 <div class="row"><label>阈值估算 <select id="qThrMethod"><option value="bgsd">背景均值 + k·SD</option><option value="otsu">Otsu（ROI 原始直方图）</option></select></label><label>k <input id="qThrK" type="number" min="0" max="20" step="0.5" value="3"></label><button id="qThrSuggest">估算阳性阈值</button></div><p id="qThrInfo" class="minor"></p><p class="minor">阈值按原位深原始单位输入，16 位不转换为 0–255。有效饱和上限可设为检测器上限，例如 12 位存 16 位时的 4095；原始像素仍保留。阈值需依据对照确定。</p>
 <details><summary>显示范围（不参与计算）</summary><div class="metric-grid"><label>显示下限<input id="qDisplayMin" type="number" step="any"></label><label>显示上限<input id="qDisplayMax" type="number" step="any"></label></div><button id="qDisplayAuto">按当前通道范围显示</button></details></div>
 <div class="card"><h2>多通道分析</h2><label><input id="qColoc" type="checkbox">计算二维共定位</label><div class="row"><select id="qPairMode"><option value="all">全部定量通道对（5 通道 = 10 对）</option><option value="selected">只计算指定通道对</option></select><select id="qColocA" aria-label="共定位 A"></select><select id="qColocB" aria-label="共定位 B"></select></div>
 <label><input id="qCombination" type="checkbox">计算“标记组合”所选通道的同时阳性像素</label><p class="minor">逐通道独立背景与阳性阈值。共定位和多标记组合要求已确认配准；没有光谱解混或串色补偿。合并参考图不参与测量。</p>
 <button id="qMeasure" class="primary">测量所有 ROI / 定量通道</button><button id="qMeasureAll">测量全部视野（批量）</button><p class="minor">批量测量使用各视野自己的通道参数与选区；只有已检测并勾选“已检查”的视野才包含核对象结果。任一视野出错时整批不写入。</p></div>
 <div class="card"><h2>核对象 / 四标记组合</h2><label>核通道 <select id="qNuclear"></select></label><label>核阈值（原始 &gt;）<input id="qNuclearThreshold" type="number" min="0" step="any" value="60"></label><div class="row"><label>核面积范围 px² <input id="qMinArea" type="number" min="1" step="1" value="20"><input id="qMaxArea" type="number" min="1" step="1" value="10000"></label></div>
 <label><input id="qEdge" type="checkbox" checked>排除接触 ROI 边界的对象</label><label><input id="qSplit" type="checkbox">粘连核拆分（距离变换 + 标记分水岭）</label><div class="row"><label>种子最小间距 px <input id="qSeedDistance" type="number" min="1" max="500" step="0.5" value="6"></label><label>核周扩展 px <input id="qExpand" type="number" min="0" max="200" step="0.5" value="0"></label></div><p class="minor">种子间距约取单个核半径；过小会过分割，过大会欠分割。扩展 0 = 仅核区；&gt;0 时每个核向外扩展、按最近核分配（胞质环），可在通道表为每个标记选择核 / 胞质环 / 全细胞判定。</p><div class="row"><button id="qOtsu">估算核阈值（Otsu）</button><button id="qCount">检测核对象</button><button id="qManual">手动删 / 恢复核对象</button></div>
 <p id="qCounts" class="muted">选定核通道及表格内的标记组合。</p><div id="qLivePatterns" class="scroll"></div><div class="row"><select id="qScatterX" aria-label="散点 X 标记"></select><select id="qScatterY" aria-label="散点 Y 标记"></select><label><input id="qScatterLog" type="checkbox">log10(x+1)</label><button id="qScatterPng">导出散点 PNG</button></div><canvas id="qScatter" width="420" height="380" style="max-width:100%;background:white"></canvas><label><input id="qIncludeCells" type="checkbox">已检查，核对象和组合随测量保存</label>
 <p class="minor">使用阈值 8 连通域；勾选拆分后以距离变换局部极大值为种子做标记分水岭，需在图上复核过分割 / 欠分割。每个核按各标记所选区室（核 / 胞质环 / 全细胞）的扣背景均值 &gt; 对应阈值分类；四标记得到 16 种互斥组合，包含全阴性。核周扩展是几何近似，不等同于真实膜边界，也不能自动判定细胞类型。手动模式只能排除或恢复检测到的对象，保持分母可追溯。</p></div>
 </aside></div>`;
 document.body.append(panel);
 let fields=[],active=-1,rows=[],objects=[],tool='roi',drag=null,poly=null,busy=false,sequence=0;
 const current=()=>fields[active], canvas=$('qCanvas'),ctx=canvas.getContext('2d');
 const notify=message=>{$('qStatus').textContent=message;};
 const fail=error=>notify('操作未完成：'+error.message);
 function on(id,event,fn){$(id).addEventListener(event,e=>{Promise.resolve().then(()=>fn(e)).catch(fail);});}
 const click=(id,fn)=>on(id,'click',fn);
 function snapshot(value){return JSON.parse(JSON.stringify(value));}
 function makeChannel(index){return {id:'C'+(index+1),name:index===0?'核染色':'标记 '+index,autoName:true,color:palette[index%palette.length],visible:true,enabled:true,marker:index>0&&index<5,data:null,bitDepth:8,maxValue:255,source:null,settings:{bgMode:'none',bgValue:0,thresholdSource:'corrected',minThr:0,maxThr:255,positiveThreshold:30,displayMin:0,displayMax:255,compartment:'nucleus',thresholdOrigin:'default'}};}
 function makeField(name){return {id:'F'+Date.now().toString(36)+'-'+(++sequence),name,w:0,h:0,channels:Array.from({length:5},(_,i)=>makeChannel(i)),reference:null,rois:[],backgrounds:[],exclusions:[],sample:'sample-1',group:'control',acquisition:'',scale:null,aligned:false,nuclearId:'C1',nuclearThreshold:60,minArea:20,maxArea:10000,excludeEdge:true,split:false,seedDistance:6,expansion:0,counts:null,countSignature:null,cellsReviewed:false};}
 function loaded(f=current()){return f?.channels.filter(c=>c.data)||[];}
 function selected(f=current()){return loaded(f).filter(c=>c.enabled);}
 function markers(f=current()){return loaded(f).filter(c=>c.marker&&c.id!==f.nuclearId);}
 function dataset(f=current()){if(!f?.w||!loaded(f).length)throw Error('请先导入独立灰度通道；合并参考图不能用于定量');return {w:f.w,h:f.h,channels:loaded(f)};}
 function channel(id,f=current()){const result=f?.channels.find(c=>c.id===id);if(!result)throw Error('请选择有效通道');return result;}
 function label(c){return c.id+' · '+c.name;}
 function dirty(){const f=current();if(f){f.counts=null;f.countSignature=null;f.cellsReviewed=false;}$('qIncludeCells').checked=false;showCounts();}
 function setOptions(id,options,preferred){const old=preferred??$(id).value;$(id).replaceChildren(...options.map(([value,text])=>{const option=document.createElement('option');option.value=value;option.textContent=text;return option;}));if(options.some(([value])=>value===old))$(id).value=old;}
 function renderChannels(){
  const f=current();if(!f)return;
  $('qChannels').innerHTML='<table><tr><th>通道</th><th>标记名称</th><th>伪彩</th><th>显示</th><th>定量</th><th>标记组合</th><th>判定区室</th><th>原始文件 / 位深</th></tr>'+f.channels.map(c=>'<tr data-channel="'+c.id+'"><td>'+c.id+'</td><td><input data-field="name" aria-label="'+c.id+' 名称" type="text" maxlength="80" value="'+esc(c.name)+'"></td><td><input data-field="color" aria-label="'+c.id+' 颜色" type="color" value="'+esc(c.color)+'"></td>'+['visible','enabled','marker'].map(key=>'<td><input data-field="'+key+'" aria-label="'+c.id+' '+key+'" type="checkbox" '+(c[key]?'checked':'')+'></td>').join('')+'<td><select data-field="compartment" aria-label="'+c.id+' 判定区室">'+[['nucleus','核'],['cytoplasm','胞质环'],['cell','全细胞']].map(([v,t])=>'<option value="'+v+'"'+((c.settings.compartment||'nucleus')===v?' selected':'')+'>'+t+'</option>').join('')+'</select></td><td>'+esc(c.source?.name??'未导入')+(c.data?' / '+c.bitDepth+' 位；上限 '+c.maxValue:'')+'</td></tr>').join('')+'</table>';
  const options=f.channels.map(c=>[c.id,label(c)+(c.data?'':'（未导入）')]);
  for(const id of ['qChannel','qImportStart','qColocA','qColocB','qNuclear'])setOptions(id,options,id==='qNuclear'?f.nuclearId:undefined);
  if($('qColocA').value===$('qColocB').value&&options.length>1)$('qColocB').selectedIndex=1;
  setOptions('qView',[['composite','通道伪彩合成'],['reference','合并参考图（仅显示）'],...loaded(f).map(c=>[c.id,label(c)])]);
  showEditor();
 }
 function showEditor(){
  const f=current();if(!f)return;const c=channel($('qChannel').value);
  const map={qBgMode:'bgMode',qBgValue:'bgValue',qThresholdSource:'thresholdSource',qMinThr:'minThr',qMaxThr:'maxThr',qThreshold:'positiveThreshold',qDisplayMin:'displayMin',qDisplayMax:'displayMax'};
  for(const [id,key] of Object.entries(map))$(id).value=c.settings[key];
  $('qNativeMax').value=c.maxValue;
  for(const id of ['qBgValue','qMinThr','qMaxThr','qThreshold','qNativeMax','qDisplayMin','qDisplayMax'])$(id).max=c.bitDepth===16?65535:255;
  $('qSource').textContent=c.data?label(c)+'；'+c.bitDepth+' 位；文件满量程 '+(2**c.bitDepth-1)+'；有效上限 '+c.maxValue+'；'+c.source.name:'尚未导入该通道。';
 }
 function syncField(){const f=current();if(!f)return;for(const [id,key] of Object.entries({qImageName:'name',qSample:'sample',qGroup:'group',qAcquisition:'acquisition',qScale:'scale',qNuclear:'nuclearId',qNuclearThreshold:'nuclearThreshold',qMinArea:'minArea',qMaxArea:'maxArea'}))$(id).value=f[key]??'';$('qAligned').checked=f.aligned;$('qEdge').checked=f.excludeEdge;$('qSplit').checked=!!f.split;$('qSeedDistance').value=f.seedDistance??6;$('qExpand').value=f.expansion??0;$('qIncludeCells').checked=!!(f.cellsReviewed&&f.counts&&f.countSignature===countSignature(f));$('qScaleLength').value=f.scaleLength??'';$('qScaleInfo').textContent=f.scaleLine?'标尺线：'+Math.hypot(f.scaleLine.ex-f.scaleLine.x,f.scaleLine.ey-f.scaleLine.y).toFixed(3)+' px':'';$('qReferenceInfo').textContent=f.reference?'参考：'+f.reference.source.name+'（仅显示，不参与定量）':'合并图仅显示，不从 RGB 推测或恢复五个通道。';}
 function list(){setOptions('qImages',fields.map((f,i)=>[String(i),f.name]),String(active));renderChannels();syncField();showCounts();draw();}
 function loadNew(){fields.push(makeField('视野 '+(fields.length+1)));active=fields.length-1;list();}
 function readField(){const f=current();if(!f)throw Error('请新建视野');f.sample=$('qSample').value.trim();f.group=$('qGroup').value.trim();f.acquisition=$('qAcquisition').value.trim();f.name=$('qImageName').value.trim()||f.name;f.scale=$('qScale').value.trim()===''?null:$('qScale').valueAsNumber;f.nuclearId=$('qNuclear').value;f.nuclearThreshold=$('qNuclearThreshold').valueAsNumber;f.minArea=$('qMinArea').valueAsNumber;f.maxArea=$('qMaxArea').valueAsNumber;f.excludeEdge=$('qEdge').checked;f.aligned=$('qAligned').checked;f.split=$('qSplit').checked;f.seedDistance=$('qSeedDistance').valueAsNumber;f.expansion=$('qExpand').value.trim()===''?0:$('qExpand').valueAsNumber;if(f.scale!==null&&(!Number.isFinite(f.scale)||f.scale<=0))throw Error('像素尺寸须为正数');if(!Number.isFinite(f.seedDistance)||f.seedDistance<1||f.seedDistance>500)throw Error('种子最小间距须为 1–500 px');if(!Number.isFinite(f.expansion)||f.expansion<0||f.expansion>200)throw Error('核周扩展须为 0–200 px');return f;}
 function saveEditor(){
  const c=channel($('qChannel').value),s=c.settings,max=2**c.bitDepth-1;
  const next={bgMode:$('qBgMode').value,bgValue:$('qBgValue').valueAsNumber,thresholdSource:$('qThresholdSource').value,minThr:$('qMinThr').valueAsNumber,maxThr:$('qMaxThr').valueAsNumber,positiveThreshold:$('qThreshold').valueAsNumber,displayMin:$('qDisplayMin').valueAsNumber,displayMax:$('qDisplayMax').valueAsNumber};
  if(!['none','manual','roi'].includes(next.bgMode)||!['raw','corrected'].includes(next.thresholdSource))throw Error('背景或阈值来源无效');
  if(![next.bgValue,next.minThr,next.maxThr,next.positiveThreshold].every(v=>Number.isFinite(v)&&v>=0&&v<=max)||!Number.isInteger(next.minThr)||!Number.isInteger(next.maxThr)||next.minThr>next.maxThr)throw Error('请检查原位深阈值与背景范围 0–'+max);
  const nativeMax=$('qNativeMax').valueAsNumber;if(!Number.isInteger(nativeMax)||nativeMax<1||nativeMax>max)throw Error('有效饱和上限须在 1–'+max);
  if(!Number.isFinite(next.displayMin)||!Number.isFinite(next.displayMax)||next.displayMin<0||next.displayMax>max||next.displayMax<=next.displayMin)throw Error('显示上限须大于下限，并在文件满量程内');
  const countsChanged=['bgMode','bgValue','positiveThreshold'].some(k=>next[k]!==s[k])||nativeMax!==c.maxValue;
  c.settings={...s,...next,thresholdOrigin:next.positiveThreshold!==s.positiveThreshold?'manual':s.thresholdOrigin};c.maxValue=nativeMax;if(countsChanged)dirty();
 }
 function background(f,c){if(c.settings.bgMode==='none')return {mean:0,sd:null,pixels:null};if(c.settings.bgMode==='manual')return {mean:c.settings.bgValue,sd:null,pixels:null};return m.backgroundStats(dataset(f),c.id,f.backgrounds,f.exclusions);}
 function requireAligned(f){if(!f.aligned)throw Error('请先确认独立通道来自同一视野并已配准 / 检查串色');}
 function countSignature(f){return JSON.stringify([f.rois,f.backgrounds,f.exclusions,f.nuclearId,f.nuclearThreshold,f.minArea,f.maxArea,f.excludeEdge,f.split,f.seedDistance,f.expansion,f.aligned,loaded(f).map(c=>[c.id,c.name,c.marker,c.settings.bgMode,c.settings.bgValue,c.settings.positiveThreshold,c.settings.compartment||'nucleus',c.source,c.maxValue])]);}
 function totalBytes(candidates=fields){return candidates.reduce((total,f)=>total+loaded(f).reduce((n,c)=>n+c.data.byteLength,0)+(f.reference?.rgba.byteLength??0),0);}
 function color(hex){return [1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));}
 function draw(){
  const f=current();if(!f?.w){ctx.clearRect(0,0,canvas.width,canvas.height);return;}
  const scale=Math.min(1,1200/f.w,800/f.h),w=Math.max(1,Math.round(f.w*scale)),h=Math.max(1,Math.round(f.h*scale));canvas.width=w;canvas.height=h;
  const image=ctx.createImageData(w,h),data=image.data,view=$('qView').value;
  const channels=view==='composite'?loaded(f).filter(c=>c.visible):loaded(f).filter(c=>c.id===view);
  const rendered=channels.map(c=>({...c,rgb:view===c.id?[255,255,255]:color(c.color)}));
  let maskChannel=null,bg=0;try{if($('qMask').checked){maskChannel=channel($('qChannel').value);if(!maskChannel.data)maskChannel=null;else bg=maskChannel.settings.thresholdSource==='corrected'?background(f,maskChannel).mean:0;}}catch(e){notify(e.message);}
  const inRoiMask=maskChannel?m.areaTester(f.rois):null,inExclMask=maskChannel?m.areaTester(f.exclusions):null;
  const labelOverlays=(f.counts??[]).map(r=>r.labelImage).filter(Boolean);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
   const sx=Math.min(f.w-1,Math.floor(x*f.w/w)),sy=Math.min(f.h-1,Math.floor(y*f.h/h)),p=sy*f.w+sx,k=(y*w+x)*4;data[k+3]=255;
   if(view==='reference'&&f.reference){data[k]=f.reference.rgba[p*4];data[k+1]=f.reference.rgba[p*4+1];data[k+2]=f.reference.rgba[p*4+2];}
   else for(const c of rendered){const intensity=Math.max(0,Math.min(1,(c.data[p]-c.settings.displayMin)/(c.settings.displayMax-c.settings.displayMin)));for(let j=0;j<3;j++)data[k+j]=Math.min(255,data[k+j]+intensity*c.rgb[j]);}
   if(maskChannel&&!inExclMask(sx,sy)&&inRoiMask(sx,sy)){const v=maskChannel.data[p]-bg;if(v>=maskChannel.settings.minThr&&v<=maskChannel.settings.maxThr){data[k]=255;data[k+1]=140;data[k+2]=0;}}
   for(const ov of labelOverlays){
    if(sx<ov.x||sy<ov.y||sx>=ov.x+ov.w||sy>=ov.y+ov.h)continue;
    const lx=sx-ov.x,ly=sy-ov.y,li=ly*ov.w+lx;
    if(ov.cell){const cv=ov.cell[li];if(cv&&((lx>0&&ov.cell[li-1]!==cv)||(lx+1<ov.w&&ov.cell[li+1]!==cv)||(ly>0&&ov.cell[li-ov.w]!==cv)||(ly+1<ov.h&&ov.cell[li+ov.w]!==cv))){data[k]=56;data[k+1]=189;data[k+2]=248;}}
    if(f.split&&ov.nucleus){const nv=ov.nucleus[li];if(nv&&((lx>0&&ov.nucleus[li-1]&&ov.nucleus[li-1]!==nv)||(lx+1<ov.w&&ov.nucleus[li+1]&&ov.nucleus[li+1]!==nv)||(ly>0&&ov.nucleus[li-ov.w]&&ov.nucleus[li-ov.w]!==nv)||(ly+1<ov.h&&ov.nucleus[li+ov.w]&&ov.nucleus[li+ov.w]!==nv))){data[k]=250;data[k+1]=204;data[k+2]=21;}}
   }
  }
  ctx.putImageData(image,0,0);ctx.save();ctx.scale(w/f.w,h/f.h);const lw=Math.max(1,f.w/500);ctx.lineWidth=lw;ctx.font=Math.max(12,f.w/65)+'px sans-serif';
  const box=(r,c,text)=>{ctx.strokeStyle=c;ctx.fillStyle=c;if(r.points?.length){ctx.beginPath();r.points.forEach((pt,idx)=>idx?ctx.lineTo(pt.x,pt.y):ctx.moveTo(pt.x,pt.y));ctx.closePath();ctx.stroke();ctx.fillText(text,r.points[0].x+2,r.points[0].y+Math.max(12,f.w/65));}else{ctx.strokeRect(r.x,r.y,r.w,r.h);ctx.fillText(text,r.x+2,r.y+Math.max(12,f.w/65));}};
  f.rois.forEach((r,i)=>box(r,'#38bdf8','ROI '+(i+1)));f.backgrounds.forEach((r,i)=>box(r,'#facc15','BG '+(i+1)));f.exclusions.forEach(r=>box(r,'#fb7185','排除'));
  for(const line of [f.scaleLine,tool==='scale'?drag:null].filter(Boolean)){ctx.strokeStyle='#facc15';ctx.beginPath();ctx.moveTo(line.x,line.y);ctx.lineTo(line.ex,line.ey);ctx.stroke();}
  if(drag&&tool!=='scale')box({x:drag.x,y:drag.y,w:drag.ex-drag.x,h:drag.ey-drag.y},'#fff','');
  if(poly?.length){ctx.strokeStyle='#fff';ctx.fillStyle='#facc15';ctx.beginPath();poly.forEach((pt,idx)=>idx?ctx.lineTo(pt.x,pt.y):ctx.moveTo(pt.x,pt.y));ctx.stroke();poly.forEach((pt,idx)=>{ctx.beginPath();ctx.arc(pt.x,pt.y,Math.max(3,f.w/160)*(idx===0?1.4:1),0,Math.PI*2);ctx.fill();});}
  for(const result of f.counts??[])for(const obj of result.objects){ctx.strokeStyle=obj.excluded?'#94a3b8':obj.positiveIds.length?'#fb7185':'#4ade80';ctx.beginPath();ctx.arc(obj.x,obj.y,Math.max(4,f.w/100),0,Math.PI*2);ctx.stroke();}
  ctx.restore();
 }
 function position(e){const f=current(),r=canvas.getBoundingClientRect();return {x:Math.max(0,Math.min(f.w,(e.clientX-r.left)*f.w/r.width)),y:Math.max(0,Math.min(f.h,(e.clientY-r.top)*f.h/r.height))};}
 function patternsFor(result){
  const live=result.objects.filter(o=>!o.excluded),counts=new Map(result.patterns.map(p=>[p.pattern,{...p,count:0,percent:null}]));
  for(const obj of live)counts.get(obj.pattern).count++;
  return {live,patterns:Array.from(counts.values(),p=>({...p,percent:live.length?100*p.count/live.length:null}))};
 }
 function patternLabel(ids,pattern,f=current()){return ids.length?ids.map((id,i)=>channel(id,f).name+(pattern[i]==='1'?'+':'−')).join(' / '):'无标记分类';}
 function drawScatter(){
  const cv=$('qScatter'),x=cv.getContext('2d');x.clearRect(0,0,cv.width,cv.height);x.fillStyle='#fff';x.fillRect(0,0,cv.width,cv.height);
  const f=current(),idX=$('qScatterX').value,idY=$('qScatterY').value;
  if(!f?.counts||!idX||!idY){x.fillStyle='#64748b';x.font='12px sans-serif';x.fillText('检测核对象并选择至少两个标记后显示逐核门控散点图',16,30);return;}
  const live=f.counts.flatMap(c=>c.objects).filter(o=>!o.excluded&&o.signals[idX]?.correctedMean!==null&&o.signals[idY]?.correctedMean!==null);
  const log=$('qScatterLog').checked,tx=v=>log?Math.log10(Math.max(0,v)+1):v;
  const cx=channel(idX,f),cy=channel(idY,f),thrX=cx.settings.positiveThreshold,thrY=cy.settings.positiveThreshold;
  const pts=live.map(o=>({vx:tx(o.signals[idX].correctedMean),vy:tx(o.signals[idY].correctedMean),px:o.signals[idX].positive,py:o.signals[idY].positive}));
  const tX=tx(thrX),tY=tx(thrY);
  const xs=[...pts.map(p=>p.vx),tX],ys=[...pts.map(p=>p.vy),tY];
  let xLo=Math.min(0,...xs),xHi=Math.max(1,...xs),yLo=Math.min(0,...ys),yHi=Math.max(1,...ys);
  if(xLo===xHi)xHi=xLo+1;if(yLo===yHi)yHi=yLo+1;
  const xPad=(xHi-xLo)*.08,yPad=(yHi-yLo)*.08;xLo-=xPad;xHi+=xPad;yLo-=yPad;yHi+=yPad;
  const L=54,R=cv.width-16,T=26,B=cv.height-42,X=v=>L+(v-xLo)/(xHi-xLo)*(R-L),Y=v=>B-(v-yLo)/(yHi-yLo)*(B-T);
  x.strokeStyle='#cbd5e1';x.lineWidth=1;x.strokeRect(L,T,R-L,B-T);
  x.strokeStyle='#dc2626';x.setLineDash([4,3]);x.beginPath();x.moveTo(X(tX),T);x.lineTo(X(tX),B);x.moveTo(L,Y(tY));x.lineTo(R,Y(tY));x.stroke();x.setLineDash([]);
  let q00=0,q10=0,q01=0,q11=0;
  for(const p of pts){if(p.px&&p.py)q11++;else if(p.px)q10++;else if(p.py)q01++;else q00++;x.fillStyle=p.px&&p.py?'#dc2626':p.px?'#2563eb':p.py?'#0f9d8f':'#94a3b8';x.beginPath();x.arc(X(p.vx),Y(p.vy),2.8,0,Math.PI*2);x.fill();}
  const pct=n=>live.length?(100*n/live.length).toFixed(1)+'%':'—';
  x.font='11px sans-serif';x.fillStyle='#334155';
  x.fillText('X−Y+ '+q01+' ('+pct(q01)+')',L+4,T+13);x.textAlign='right';x.fillText('X+Y+ '+q11+' ('+pct(q11)+')',R-4,T+13);
  x.textAlign='left';x.fillText('X−Y− '+q00+' ('+pct(q00)+')',L+4,B-5);x.textAlign='right';x.fillText('X+Y− '+q10+' ('+pct(q10)+')',R-4,B-5);
  x.textAlign='center';x.fillStyle='#17253a';x.fillText(cx.name+(log?' [log10(x+1)]':'')+' (T='+fmt(thrX)+')',(L+R)/2,cv.height-12);
  x.save();x.translate(14,(T+B)/2);x.rotate(-Math.PI/2);x.fillText(cy.name+(log?' [log10(x+1)]':'')+' (T='+fmt(thrY)+')',0,0);x.restore();
  x.textAlign='left';x.fillText('逐核门控散点（n='+live.length+' 核）',L,16);
 }
 function showCounts(){
  const f=current();if(!f?.counts){$('qCounts').textContent='计数需重新检测、检查。';$('qLivePatterns').textContent='';setOptions('qScatterX',[]);setOptions('qScatterY',[]);drawScatter();return;}
  const markersUsed=f.counts[0]?.markerIds??[],all=f.counts.flatMap(c=>c.objects),live=all.filter(o=>!o.excluded),counts=new Map();for(const o of live)counts.set(o.pattern,(counts.get(o.pattern)||0)+1);
  const splitCount=f.split?live.filter(o=>o.split).length:0;
  $('qCounts').textContent=live.length+' 个核对象'+(f.split?'（含分水岭拆分 '+splitCount+' 个）':'')+(f.expansion>0?'；核周扩展 '+f.expansion+' px':'')+'；排除 '+(all.length-live.length)+' 个；'+markersUsed.length+' 个标记，'+2**markersUsed.length+' 种互斥组合。';
  $('qLivePatterns').innerHTML='<table><tr><th>标记组合</th><th>核数</th><th>占核对象 %</th></tr>'+(f.counts[0]?.patterns??[]).map(p=>'<tr><td>'+esc(patternLabel(markersUsed,p.pattern))+'</td><td>'+(counts.get(p.pattern)||0)+'</td><td>'+fmt(live.length?100*(counts.get(p.pattern)||0)/live.length:null)+'</td></tr>').join('')+'</table>';
  const mOpts=markersUsed.map(id=>[id,label(channel(id,f))]);setOptions('qScatterX',mOpts);setOptions('qScatterY',mOpts);if($('qScatterX').value===$('qScatterY').value&&mOpts.length>1)$('qScatterY').selectedIndex=1;drawScatter();
 }
 function table(target,data,columns){$(target).innerHTML='<table><thead><tr>'+Object.entries(columns).map(([,title])=>'<th>'+esc(title)+'</th>').join('')+'</tr></thead><tbody>'+data.map(row=>'<tr>'+Object.keys(columns).map(key=>'<td'+(key==='qualityFlags'?' class="notes"':'')+'>'+esc(fmt(row[key]))+'</td>').join('')+'</tr>').join('')+'</tbody></table>';}
 const commonColumns={image:'视野',sample:'样本',group:'组别',roiIndex:'ROI',channel:'通道 / 组合'};
 function render(){
  table('qResults',rows.filter(r=>r.kind==='channel'||r.kind==='legacy'),{...commonColumns,bitDepth:'位深',pixels:'有效像素',background:'背景',correctedMean:'扣背景 Mean',ctcf:'CTCF',minThr:'MinThr',maxThr:'MaxThr',thresholdSource:'范围来源',thresholdMean:'阈值内 Mean',thresholdPercent:'范围面积 %',positivePercent:'阳性面积 %',saturatedPercent:'饱和 %',qualityFlags:'质量提示'});
  table('qPairResults',rows.filter(r=>r.kind==='pair'),{...commonColumns,thresholdA:'A 阈值',thresholdB:'B 阈值',pearsonR:'Pearson r',tM1:'tM1',tM2:'tM2',positivePixelsA:'A 阳性像素',positivePixelsB:'B 阳性像素',overlapPercent:'双阳面积 %'});
  table('qComboResults',rows.filter(r=>['combination','nuclearPattern','nuclearTotal'].includes(r.kind)),{...commonColumns,kind:'分析类型',positivePixels:'同时阳性像素',combinationPercent:'同时阳性面积 %',cellTotal:'核对象数',cellPatternCount:'该组合核数',cellPatternPercent:'该核内组合 %'});
  const recent=rows.filter(r=>r.batchId===rows.at(-1)?.batchId),flagged=recent.filter(r=>r.qualityFlags?.length);
  $('qQuality').innerHTML=recent.length?'<p>最近测量 '+recent.length+' 条记录；'+flagged.length+' 条包含复核提示。原位深、有效饱和上限、背景 SD 与源文件记录在明细 / 方法导出中。</p>'+flagged.map(r=>'<p>'+esc(r.image+' / ROI '+r.roiIndex+' / '+r.channel+'：'+r.qualityFlags.join('；'))+'</p>').join(''):'测量后显示逐通道与 ROI 的复核提示。';
  summary();
 }
 function conditionId(key){let h=2166136261;for(let i=0;i<key.length;i++){h^=key.charCodeAt(i);h=Math.imul(h,16777619);}return 'IF-'+(h>>>0).toString(16).padStart(8,'0');}
 function metricKey(r,metric){
  if(r.kind==='legacy')return JSON.stringify({version:r.analysisVersion??'legacy',old:true,channel:r.channel,acquisition:r.acquisition,settings:r.settings,metric});
  const c={version:r.analysisVersion,kind:r.kind,acquisition:r.acquisition,channels:r.channelMetadata.map(ch=>({id:ch.id,name:ch.name,bitDepth:ch.bitDepth,maxValue:ch.maxValue,bgMode:ch.settings.bgMode,bgValue:ch.settings.bgMode==='manual'?ch.settings.bgValue:undefined}))};
  if(metric!=='pearsonR')c.thresholds=r.channelMetadata.map(ch=>[ch.id,ch.settings.positiveThreshold]);
  if(metric.startsWith('threshold')){c.range=r.channelMetadata.map(ch=>[ch.id,ch.settings.thresholdSource,ch.settings.minThr,ch.settings.maxThr]);delete c.thresholds;}
  if(['correctedMean','ctcf'].includes(metric))delete c.thresholds;
  if(r.kind.startsWith('nuclear')){const n=r.nuclearSettings,ch=n.channel;c.nuclear={id:ch.id,name:ch.name,bitDepth:ch.bitDepth,maxValue:ch.maxValue,threshold:n.threshold,minArea:n.minArea,maxArea:n.maxArea,excludeEdge:n.excludeEdge,split:!!n.split,seedDistance:n.split?n.seedDistance:null,expansion:n.expansion??0,compartments:n.compartments??null,method:n.method,measurementCompartment:n.measurementCompartment};c.markerIds=r.markerIds;c.pattern=r.pattern;}
  return JSON.stringify(c);
 }
 function groups(){const metric=$('qMetric').value,kind=['pearsonR','tM1','tM2','overlapPercent'].includes(metric)?'pair':metric==='combinationPercent'?'combination':metric==='cellPatternPercent'?'nuclearPattern':metric==='cellTotal'?'nuclearTotal':'channel';return q.summarize(rows.filter(r=>(r.kind===kind||r.kind==='legacy')&&Number.isFinite(r[metric])).map(r=>({...r,analysisKey:metricKey(r,metric)})),metric);}
 function groupTests(gs=groups()){
  const buckets=new Map();for(const g of gs){const key=JSON.stringify([g.channel,g.analysisKey]);if(!buckets.has(key))buckets.set(key,[]);buckets.get(key).push(g);}
  const results=[];
  for(const list of buckets.values()){
   if(list.length<2)continue;
   const cond=conditionId(list[0].analysisKey);
   if(list.length===2){
    const [a,b]=list,r=m.welchTest(a.samples.map(s=>s.value),b.samples.map(s=>s.value));
    results.push({channel:a.channel,comparison:a.group+' vs '+b.group,test:r.test,n:a.n+' vs '+b.n,stat:r.t,df:r.df,p:r.p,pAdj:r.p,condition:cond,note:r.note});
   }else{
    const an=m.welchAnova(list.map(g=>g.samples.map(s=>s.value)));
    results.push({channel:list[0].channel,comparison:list.map(g=>g.group).join(' / '),test:an.test,n:list.map(g=>g.n).join('/'),stat:an.F,df:an.df1!==null?fmt(an.df1)+', '+fmt(an.df2):null,p:an.p,pAdj:null,condition:cond,note:an.note});
    const pairs=[];
    for(let i=0;i<list.length;i++)for(let j=i+1;j<list.length;j++){const a=list[i],b=list[j],r=m.welchTest(a.samples.map(s=>s.value),b.samples.map(s=>s.value));pairs.push({channel:a.channel,comparison:a.group+' vs '+b.group,test:'Welch t (Holm)',n:a.n+' vs '+b.n,stat:r.t,df:r.df,p:r.p,condition:cond,note:r.note});}
    const adj=m.holm(pairs.map(item=>item.p));pairs.forEach((item,idx)=>{item.pAdj=adj[idx];results.push(item);});
   }
  }
  return results;
 }
 function summary(){
  const gs=groups();table('qSummary',gs.map(g=>({...g,condition:conditionId(g.analysisKey)})),{group:'组别',channel:'通道 / 组合',n:'样本 n',mean:'均值',sd:'SD',sem:'SEM',condition:'本指标分析条件'});
  const tests=groupTests(gs);
  if(tests.length)table('qStats',tests,{channel:'通道 / 组合',comparison:'比较组别',test:'检验方法',n:'生物学 n',stat:'t / F',df:'自由度',p:'原始 p',pAdj:'Holm 校正 p',condition:'条件',note:'说明'});
  else $('qStats').innerHTML='<p class="minor">同一通道且同一分析条件下存在至少 2 个组别时，以生物学样本均值为单位自动计算 Welch t / Welch ANOVA（多组两两 Welch t + Holm 校正）。</p>';
  const cv=$('qChart'),x=cv.getContext('2d');x.clearRect(0,0,cv.width,cv.height);x.fillStyle='#fff';x.fillRect(0,0,cv.width,cv.height);x.fillStyle='#17253a';x.font='14px sans-serif';x.fillText($('qMetric').selectedOptions[0].textContent+'；均值 ± SD，散点 = 生物学样本',65,24);
  if(!gs.length)return;const vals=gs.flatMap(g=>[g.mean+(g.sd||0),g.mean-(g.sd||0),...g.samples.map(s=>s.value)]);let lo=Math.min(0,...vals),hi=Math.max(0,...vals);if(lo===hi)hi=lo+1;const pad=(hi-lo)*.12;lo-=pad;hi+=pad;const Y=v=>270-(v-lo)/(hi-lo)*220,step=870/gs.length;
  x.font='11px sans-serif';for(let i=0;i<=4;i++){const v=lo+(hi-lo)*i/4,y=Y(v);x.strokeStyle='#dce4ee';x.beginPath();x.moveTo(65,y);x.lineTo(955,y);x.stroke();x.fillStyle='#64748b';x.fillText(fmt(v),2,y+4);}
  gs.forEach((g,i)=>{const cx=65+(i+.5)*step;x.strokeStyle='#2563eb';x.lineWidth=2;x.beginPath();x.moveTo(cx-12,Y(g.mean));x.lineTo(cx+12,Y(g.mean));if(g.sd!==null){x.moveTo(cx,Y(g.mean-g.sd));x.lineTo(cx,Y(g.mean+g.sd));}x.stroke();g.samples.forEach((s,j)=>{x.fillStyle='#0f9d8f';x.beginPath();x.arc(cx+((j%5)-2)*4,Y(s.value),3,0,7);x.fill();});x.textAlign='center';x.fillStyle='#334155';x.fillText(g.group+' / '+g.channel,cx,295,Math.max(15,step-4));x.fillText('n='+g.n,cx,313,Math.max(15,step-4));x.fillText(conditionId(g.analysisKey),cx,330,Math.max(15,step-4));x.textAlign='left';});
 }
 function qc(f,c,r,i,result,backgroundStats){
  const flags=[];if(result.saturatedPixels)flags.push('含达到有效上限的像素，强度可能被低估');if(result.zeroPercent>0)flags.push('含零值，请复核截黑 / 噪声');if(result.correctedMean<=0)flags.push('扣背景均值 ≤ 0');if(result.thresholdPixels===0)flags.push('阈值范围内无像素');if(c.settings.bgMode==='none')flags.push('未扣背景');if(!f.acquisition)flags.push('未填写采集条件');
  const intersects=(a,b)=>a.x<b.x+b.w&&a.x+a.w>b.x&&a.y<b.y+b.h&&a.y+a.h>b.y;
  if(f.rois.some((other,j)=>i!==j&&intersects(r,other)))flags.push('ROI 重叠，可能重复测量');if(c.settings.bgMode==='roi'&&f.backgrounds.some(b=>intersects(r,b)))flags.push('背景与 ROI 几何重叠');if(backgroundStats.saturatedPercent>0)flags.push('背景区域也含饱和像素');if(c.source?.warnings?.length)flags.push(...c.source.warnings);return flags;
 }
 function metadata(c){return {id:c.id,name:c.name,bitDepth:c.bitDepth,maxValue:c.maxValue,source:snapshot(c.source),settings:snapshot(c.settings)};}
 function measureField(f,batchId,time,{withPairs,withCombo,withCells,pairMode,pairA,pairB}){
  const ds=dataset(f),channels=selected(f),markerChannels=markers(f);
  if(!channels.length)throw Error(f.name+'：请在通道表勾选至少一个定量通道');if(!f.rois.length)throw Error(f.name+'：请先框选 ROI');if(!f.sample||!f.group)throw Error(f.name+'：请填写生物学样本 ID 和组别');
  if(withPairs||withCombo||withCells&&markerChannels.length)requireAligned(f);
  const pairIds=pairMode==='all'?channels.map(c=>c.id):[pairA,pairB];
  if(withPairs&&(pairIds.length<2||new Set(pairIds).size!==pairIds.length||pairIds.some(id=>!channel(id,f).data)))throw Error(f.name+'：共定位请选择至少两个不同且已导入的通道');
  if(withCombo&&(markerChannels.length<2||markerChannels.length>8))throw Error(f.name+'：同时阳性组合需选择 2–8 个已导入的非核标记');
  if(withCells&&(!f.counts||f.countSignature!==countSignature(f)))throw Error(f.name+'：核计数参数、数据或选区已变化，请重新检测并检查');
  const bgCache=new Map();for(const c of loaded(f))if(channels.includes(c)||(withCombo||withCells)&&markerChannels.includes(c)||withPairs&&pairIds.includes(c.id))bgCache.set(c.id,background(f,c));
  const fresh=[],freshObjects=[];
  const base=(i)=>({image:f.name,fieldId:f.id,sample:f.sample,group:f.group,acquisition:f.acquisition,roiIndex:i+1,roi:snapshot(f.rois[i]),exclusions:snapshot(f.exclusions),backgroundRegions:snapshot(f.backgrounds),scale:f.scale,analysisVersion:VERSION,batchId,time});
  for(let i=0;i<f.rois.length;i++){
   const roi=f.rois[i];
   for(const c of channels){const bg=bgCache.get(c.id),result=m.measure(ds,c.id,roi,{...c.settings,background:bg.mean,positiveThreshold:c.settings.positiveThreshold,scale:f.scale,exclusions:f.exclusions});fresh.push({...base(i),kind:'channel',channel:label(c),channelId:c.id,channelMetadata:[metadata(c)],...result,backgroundStats:bg,qualityFlags:qc(f,c,roi,i,result,bg)});}
   if(withPairs)for(let a=0;a<pairIds.length;a++)for(let b=a+1;b<pairIds.length;b++){
    const ca=channel(pairIds[a],f),cb=channel(pairIds[b],f),ba=bgCache.get(ca.id),bb=bgCache.get(cb.id);const result=m.colocalization(ds,ca.id,cb.id,roi,{backgroundA:ba.mean,backgroundB:bb.mean,thresholdA:ca.settings.positiveThreshold,thresholdB:cb.settings.positiveThreshold,exclusions:f.exclusions});
    fresh.push({...base(i),kind:'pair',channel:label(ca)+' → '+label(cb),channelMetadata:[metadata(ca),metadata(cb)],...result,backgroundStats:ba,backgroundStatsB:bb,qualityFlags:result.pearsonR===null?['通道无变化，Pearson 未定义']:[]});
   }
   if(withCombo){const ids=markerChannels.map(c=>c.id),result=m.combination(ds,ids,roi,{backgrounds:Object.fromEntries(ids.map(id=>[id,bgCache.get(id).mean])),thresholds:Object.fromEntries(markerChannels.map(c=>[c.id,c.settings.positiveThreshold])),scale:f.scale,exclusions:f.exclusions});fresh.push({...base(i),kind:'combination',channel:markerChannels.map(label).join(' ∧ '),channelMetadata:markerChannels.map(metadata),...result,combinationPercent:result.positivePercent,qualityFlags:[]});}
   if(withCells){
    const count=f.counts[i],{live,patterns}=patternsFor(count),nuclear=channel(f.nuclearId,f),markerMetadata=count.markerIds.map(id=>metadata(channel(id,f))),comps=count.compartments??Object.fromEntries(count.markerIds.map(id=>[id,'nucleus'])),allNucleus=Object.values(comps).every(v=>v==='nucleus'),nuclearSettings={channel:metadata(nuclear),threshold:f.nuclearThreshold,minArea:f.minArea,maxArea:f.maxArea,excludeEdge:f.excludeEdge,split:!!f.split,seedDistance:f.split?f.seedDistance:null,expansion:f.expansion??0,compartments:comps,method:f.split?'threshold-distance-watershed-reviewed':'threshold-8-connected-reviewed',measurementCompartment:allNucleus?'nucleus':'per-marker-compartment'};
    fresh.push({...base(i),kind:'nuclearTotal',channel:label(nuclear)+' / 核对象数',channelMetadata:[metadata(nuclear)],nuclearSettings,markerIds:count.markerIds,cellTotal:live.length,qualityFlags:[]});
    for(const p of patterns)fresh.push({...base(i),kind:'nuclearPattern',channel:patternLabel(count.markerIds,p.pattern,f),channelMetadata:markerMetadata,nuclearSettings,markerIds:count.markerIds,pattern:p.pattern,cellPatternCount:p.count,cellPatternPercent:p.percent,denominator:live.length,qualityFlags:[]});
    count.objects.forEach((obj,j)=>freshObjects.push({...base(i),objectId:j+1,x:obj.x,y:obj.y,pixels:obj.area,area:f.scale===null?null:obj.area*f.scale*f.scale,cytoplasmPixels:obj.cytoplasmArea??null,cellPixels:obj.cellArea??null,split:obj.split??false,excluded:!!obj.excluded,markerIds:count.markerIds,pattern:obj.pattern,positiveIds:obj.positiveIds,signals:snapshot(obj.signals),channelMetadata:markerMetadata,nuclearSettings,compartment:allNucleus?'nucleus':'per-marker-compartment'}));
   }
  }
  return {fresh,freshObjects,channelsCount:channels.length};
 }
 function measure(){
  saveEditor();const f=readField(),batchId='B'+Date.now().toString(36)+'-'+(++sequence),time=new Date().toISOString();
  const {fresh,freshObjects,channelsCount}=measureField(f,batchId,time,{withPairs:$('qColoc').checked,withCombo:$('qCombination').checked,withCells:$('qIncludeCells').checked,pairMode:$('qPairMode').value,pairA:$('qColocA').value,pairB:$('qColocB').value});
  rows.push(...fresh);objects.push(...freshObjects);render();notify('已加入 '+fresh.length+' 条结果，覆盖 '+channelsCount+' 个独立定量通道。重复测量会新增记录，可撤销上次测量。');
 }
 function measureAll(){
  saveEditor();readField();
  const ready=fields.filter(f=>loaded(f).length);if(!ready.length)throw Error('没有已导入独立通道的视野可批量测量');
  const batchId='B'+Date.now().toString(36)+'-'+(++sequence),time=new Date().toISOString(),allFresh=[],allObjects=[];
  for(const f of ready){
   const cellsOk=!!(f.cellsReviewed&&f.counts&&f.countSignature===countSignature(f));
   const {fresh,freshObjects}=measureField(f,batchId,time,{withPairs:$('qColoc').checked,withCombo:$('qCombination').checked,withCells:cellsOk,pairMode:$('qPairMode').value,pairA:$('qColocA').value,pairB:$('qColocB').value});
   allFresh.push(...fresh);allObjects.push(...freshObjects);
  }
  rows.push(...allFresh);objects.push(...allObjects);render();notify('已批量测量 '+ready.length+' 个视野，共加入 '+allFresh.length+' 条结果（可一键撤销整批）。');
 }
 function download(name,body,type){const url=URL.createObjectURL(new Blob([body],{type})),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),10000);}
 function exportRecords(name,records,preferred=[]){const keys=Array.from(new Set([...preferred,...records.flatMap(Object.keys)]));download(name,q.csv([keys,...records.map(r=>keys.map(key=>r[key]!==null&&typeof r[key]==='object'?JSON.stringify(r[key]):r[key]))]),'text/csv;charset=utf-8');}
 function toBase64(bytes){const parts=[];for(let i=0;i<bytes.length;i+=16384)parts.push(String.fromCharCode(...bytes.subarray(i,i+16384)));return btoa(parts.join(''));}
 function fromBase64(text){if(typeof text!=='string')throw Error('项目像素编码损坏');const binary=atob(text);return Uint8Array.from(binary,c=>c.charCodeAt(0));}
 function encodePlane(c){if(!c.data)return null;if(c.bitDepth===8)return toBase64(c.data);const bytes=new Uint8Array(c.data.length*2),view=new DataView(bytes.buffer);for(let i=0;i<c.data.length;i++)view.setUint16(i*2,c.data[i],true);return toBase64(bytes);}
 function decodePlane(text,bitDepth,n){const bytes=fromBase64(text);if(bytes.length!==n*(bitDepth/8))throw Error('项目通道像素长度损坏');if(bitDepth===8)return bytes;const data=new Uint16Array(n),view=new DataView(bytes.buffer);for(let i=0;i<n;i++)data[i]=view.getUint16(i*2,true);return data;}
 function saveProject(){
  saveEditor();readField();
  const payload={format:'BioQuant-IF',version:3,softwareVersion:VERSION,active,fields:fields.map(f=>({...f,channels:f.channels.map(c=>({...c,data:encodePlane(c)})),reference:f.reference?{...f.reference,rgba:toBase64(f.reference.rgba)}:null,counts:null,countSignature:null})),rows,objects,options:{coloc:$('qColoc').checked,pairMode:$('qPairMode').value,pairA:$('qColocA').value,pairB:$('qColocB').value,combination:$('qCombination').checked}};
  download('BioQuant-IF-v3-project.json',JSON.stringify(payload),'application/json');notify('v3 项目已导出，保留原位深通道与分析记录。');
 }
 function checkField(f){
  if(!f||typeof f.name!=='string'||!Array.isArray(f.channels)||f.channels.length<1||f.channels.length>MAX_CHANNELS||!Number.isInteger(f.w)||!Number.isInteger(f.h)||f.w<0||f.h<0||f.w*f.h>25000000||((f.w===0)!==(f.h===0)))throw Error('项目视野或通道结构损坏');
  if(new Set(f.channels.map(c=>c.id)).size!==f.channels.length)throw Error('项目通道 ID 重复');
  f.channels=f.channels.map((raw,i)=>{
   if(!raw||typeof raw.id!=='string'||!/^C\d+$/.test(raw.id)||typeof raw.name!=='string'||!/^#[\da-f]{6}$/i.test(raw.color)||![8,16].includes(raw.bitDepth)||!raw.settings)throw Error('项目通道信息损坏');
   const c={...makeChannel(i),...raw,autoName:raw.autoName===true,settings:{...makeChannel(i).settings,...raw.settings}};const max=2**c.bitDepth-1;
   if(!Number.isInteger(c.maxValue)||c.maxValue<1||c.maxValue>max||![c.settings.bgValue,c.settings.minThr,c.settings.maxThr,c.settings.positiveThreshold].every(v=>Number.isFinite(v)&&v>=0&&v<=max)||!Number.isInteger(c.settings.minThr)||!Number.isInteger(c.settings.maxThr)||c.settings.minThr>c.settings.maxThr||!['none','roi','manual'].includes(c.settings.bgMode)||!['raw','corrected'].includes(c.settings.thresholdSource)||!['nucleus','cytoplasm','cell'].includes(c.settings.compartment)||!Number.isFinite(c.settings.displayMin)||!Number.isFinite(c.settings.displayMax)||c.settings.displayMin<0||c.settings.displayMax>max||c.settings.displayMax<=c.settings.displayMin)throw Error('项目通道参数无效');
   c.data=raw.data===null?null:decodePlane(raw.data,c.bitDepth,f.w*f.h);if(c.data&&!c.data.length)throw Error('已导入通道不能为空');c.source=c.source??{name:'项目通道',kind:'project',warnings:[]};if(!Array.isArray(c.source.warnings))throw Error('项目通道来源信息无效');return c;
  });
  for(const key of ['rois','backgrounds','exclusions']){if(!Array.isArray(f[key]))throw Error('项目选区列表损坏');f[key]=f[key].map(r=>m.rectangle(r,f.w,f.h));}
  if(f.reference){const bytes=fromBase64(f.reference.rgba);if(bytes.length!==f.w*f.h*4)throw Error('项目参考图像损坏');f.reference={...f.reference,rgba:new Uint8ClampedArray(bytes)};}
  if(typeof f.sample!=='string'||typeof f.group!=='string'||typeof f.acquisition!=='string'||!f.channels.some(c=>c.id===f.nuclearId)||!Number.isFinite(f.nuclearThreshold)||f.nuclearThreshold<0||f.nuclearThreshold>2**channel(f.nuclearId,f).bitDepth-1||!Number.isInteger(f.minArea)||!Number.isInteger(f.maxArea)||f.minArea<1||f.maxArea<f.minArea||f.scale!==null&&(!Number.isFinite(f.scale)||f.scale<=0))throw Error('项目样本 / 计数 / 标定参数无效');
  f.split=f.split===true;f.seedDistance=f.seedDistance===undefined?6:f.seedDistance;f.expansion=f.expansion===undefined?0:f.expansion;
  if(!Number.isFinite(f.seedDistance)||f.seedDistance<1||f.seedDistance>500||!Number.isFinite(f.expansion)||f.expansion<0||f.expansion>200)throw Error('项目核拆分或核周扩展参数无效');
  f.aligned=f.aligned===true;f.counts=null;f.countSignature=null;f.cellsReviewed=false;return f;
 }
 function migrateLegacy(p){
  if(!Array.isArray(p.images)||!Array.isArray(p.rows))throw Error('旧项目结构不完整');const form=p.fields??{};
  const migrated=p.images.map((im,index)=>{
   if(!im||!Number.isInteger(im.w)||!Number.isInteger(im.h)||im.w<1||im.h<1||im.w*im.h>25000000||!Array.isArray(im.rois))throw Error('旧项目图像尺寸无效');
   const rgba=fromBase64(im.data);if(rgba.length!==im.w*im.h*4)throw Error('旧项目像素长度无效');
   const f=makeField(typeof im.name==='string'?im.name:'旧视野 '+(index+1));Object.assign(f,{w:im.w,h:im.h,sample:String(form.qSample??'sample-1'),group:String(form.qGroup??'control'),acquisition:String(form.qAcquisition??''),scale:im.scale??(Number(form.qScale)||null),nuclearId:'C'+(Number(form.qNuclear??2)+1),nuclearThreshold:Number(form.qNuclearThreshold??60),minArea:Number(form.qMinArea??20),maxArea:Number(form.qMaxArea??10000),excludeEdge:p.excludeEdge!==false,rois:im.rois,backgrounds:im.backgrounds??(im.bg?[im.bg]:[]),exclusions:im.exclusions??[],scaleLine:im.scaleLine??null,scaleLength:im.scaleLength??null});
   const oldTarget=Number(form.qChannel??0);
   for(let c=0;c<3;c++){
    const ch=f.channels[c],data=new Uint8Array(im.w*im.h);for(let i=0;i<data.length;i++)data[i]=rgba[i*4+c];
    ch.name=String(form[['qNameR','qNameG','qNameB'][c]]||['R','G','B'][c]);ch.autoName=false;ch.color=['#ff514b','#23c568','#3979ff'][c];ch.data=data;ch.marker=ch.id!==f.nuclearId;ch.source={name:im.name+' / '+['R','G','B'][c],kind:'legacy-rgb',bitDepth:8,warnings:['来自历史 RGB 项目，不是恢复的五个独立通道']};
    Object.assign(ch.settings,{bgMode:form.qBgMode??'none',bgValue:Number(c===oldTarget?form.qBgValue??0:form.qBgValueB??0),thresholdSource:form.qThresholdSource??'raw',minThr:Number(form.qMinThr??72),maxThr:Number(form.qMaxThr??255),positiveThreshold:Number(c===oldTarget?form.qColocThrA??form.qThreshold??30:form.qColocThrB??30)});
   }
   // Preserve the historical RGB display, while quantitative channels are explicitly labeled as legacy.
   f.reference={rgba:new Uint8ClampedArray(rgba),source:{name:im.name,kind:'legacy-rgb-reference',warnings:[]}};
   // checkField reads the same serialized byte contract for migrated and native projects.
   for(const c of f.channels)c.data=encodePlane(c);
   f.reference.rgba=toBase64(f.reference.rgba);
   return f;
  });
  return {fields:migrated,rows:p.rows.map(r=>({...r,kind:'legacy',analysisVersion:r.analysisVersion??'legacy',batchId:r.batchId??'legacy',channelMetadata:r.channelMetadata??[],qualityFlags:[...(r.qualityFlags??[]),'历史 RGB 结果，未恢复额外通道']})),objects:[],options:{coloc:false,combination:false,pairMode:'all'}};
 }
 async function openProject(file){
  if(!file)return;if(file.size>600*1024*1024)throw Error('项目超过 600 MB，请按样本拆分项目');const p=JSON.parse(await file.text());
  if(p.format!=='BioQuant-IF'||![1,2,3].includes(p.version))throw Error('项目格式不受支持');
  const restored=p.version===3?p:migrateLegacy(p);if(!Array.isArray(restored.fields)||!Array.isArray(restored.rows)||!Array.isArray(restored.objects??[]))throw Error('项目结构不完整');
  const next=restored.fields.map(f=>checkField({...f}));if(!next.length)next.push(makeField('视野 1'));if(totalBytes(next)>MAX_BYTES)throw Error('项目原始像素超过 350 MB，请拆分项目');
  if(!restored.rows.every(r=>r&&typeof r.sample==='string'&&typeof r.group==='string'&&typeof r.channel==='string'&&typeof r.kind==='string')||!(restored.objects??[]).every(o=>o&&typeof o.sample==='string'&&typeof o.group==='string'&&Array.isArray(o.markerIds)))throw Error('项目结果损坏');
  if((fields.some(f=>loaded(f).length||f.reference)||rows.length)&&!confirm('打开项目会替换当前 IF 工作区，未保存内容将丢失。继续？'))return;
  fields=next;active=Number.isInteger(p.active)?Math.max(0,Math.min(p.active,fields.length-1)):0;rows=restored.rows;objects=restored.objects??[];
  const options=restored.options??{};$('qColoc').checked=options.coloc===true;$('qCombination').checked=options.combination===true;$('qPairMode').value=options.pairMode==='selected'?'selected':'all';
  list();if(options.pairA&&current().channels.some(c=>c.id===options.pairA))$('qColocA').value=options.pairA;if(options.pairB&&current().channels.some(c=>c.id===options.pairB))$('qColocB').value=options.pairB;render();notify('项目已恢复（'+(p.version===3?'v3 原位深':'旧 RGB 项目迁移')+'）。核对象需重新检测检查，历史结果保留原数值。');
 }
 function methodExport(){
  const meta={software:'BioQuant',version:VERSION,exportedAt:new Date().toISOString(),metric:$('qMetric').value,measurementCount:rows.length,objectRecords:objects.length,conditions:groups().map(g=>({id:conditionId(g.analysisKey),parameters:JSON.parse(g.analysisKey)})),groupTests:groupTests(),fields:fields.map(f=>({id:f.id,name:f.name,w:f.w,h:f.h,sample:f.sample,group:f.group,acquisition:f.acquisition,aligned:f.aligned,scale:f.scale,split:!!f.split,seedDistance:f.seedDistance,expansion:f.expansion,channels:loaded(f).map(metadata),reference:f.reference?.source??null,rois:f.rois,backgrounds:f.backgrounds,exclusions:f.exclusions})),measurements:rows,objects};
  const notes=['# BioQuant 多标记 IF 方法与参数记录','独立灰度通道按原位深测量；合并 RGB 图仅参考显示，伪彩 / 显示范围不改变原始强度。每个通道分别记录来源、位深、背景、阈值与有效饱和上限。支持矩形与多边形 ROI / 背景 / 排除区。','CTCF = Σ I_raw − N × mean(background)。全 ROI 保留负值；阈值范围 minThr ≤ I_source ≤ maxThr，I_source 为原始或未截零扣背景强度。','RawIntDen 为像素和，IntDen 为像素和 × 像素面积；未标定用 px²。阳性面积要求扣背景强度严格 > 通道阳性阈值。可按背景均值 + k·SD 或 Otsu 估算建议阈值，正式分析需依据对照确认。','二维 Pearson 使用全部有效 ROI 的未截零扣背景像素。tM1 = Σ[A_i × 1(A_i>tA 且 B_i>tB)] / Σ[A_i × 1(A_i>tA)]，tM2 交换 A/B；此处 A/B 为非负扣背景信号，零分母和恒定通道系数为 NA。','多标记像素组合 = 所选全部标记同一像素同时阳性 / 全部有效 ROI 像素，不能当作多阳性细胞比例。','核对象由核通道阈值的 8 连通域及面积 / 触边规则确定；开启粘连核拆分时在精确欧氏距离变换局部极大值上执行标记分水岭（种子最小间距由用户指定）。开启核周扩展时，核外指定像素距离内的有效像素按最近欧氏距离分配给各核形成胞质环（几何近似，不等同于真实膜边界）。每个标记按所选区室（核 / 胞质环 / 全细胞）的扣背景均值 > 对应阈值分类；四标记 16 个互斥模式含全阴性。手动排除的核在逐核导出中保留 excluded=true，并从核数和模式分母中移除。','同一样本视野 / ROI 等权平均，再按独立生物学样本计算 n、均值、样本 SD / SEM；不同相关条件分开汇总。同通道同条件下两组执行双侧 Welch t 检验，三组及以上执行 Welch 单因素方差分析及两两 Welch t（Holm 校正），均以生物学样本为单位。无像素级 p、自动强弱判断、光谱解混或自动配准。','历史 v1/v2 结果保留旧算法数值，不能套用全部新版定义或补造未采集通道。','## 方法依据','- Waters 2009 https://doi.org/10.1083/jcb.200903097','- Dunn 2011 https://doi.org/10.1152/ajpcell.00462.2010','- Taube et al. 2025 https://doi.org/10.1136/jitc-2024-008875','- Laberiano-Fernández et al. 2021 https://doi.org/10.3389/fmolb.2021.660202','- Lazic et al. 2018 https://doi.org/10.1371/journal.pbio.2005282','- Bankhead et al. 2017 (QuPath) https://doi.org/10.1038/s41598-017-17204-5','- Stirling et al. 2021 (CellProfiler 4) https://doi.org/10.1186/s12859-021-04344-9','- Malpica et al. 1997 (Watershed) https://doi.org/10.1002/(SICI)1097-0320(19970801)28:4<289::AID-CYTO3>3.0.CO;2-7','- Felzenszwalb & Huttenlocher 2012 (Exact EDT) https://doi.org/10.4086/toc.2012.v008a019','- Welch 1947 / 1951; Holm 1979 (生物学样本层面组间检验)','## 实际分析记录','```json',JSON.stringify(meta,null,2),'```'];
  download('IF-multiplex-methods.md',notes.join('\n\n'),'text/markdown;charset=utf-8');
 }
 function setBusy(value){busy=value;for(const el of panel.querySelectorAll('button,input,select'))el.disabled=value;}
 async function importPlanes(files){
  if(!files.length)return;saveEditor();const f=readField(),start=f.channels.findIndex(c=>c.id===$('qImportStart').value),ordered=Array.from(files).sort((a,b)=>a.name.localeCompare(b.name,undefined,{numeric:true}));
  if(start<0||start+ordered.length>MAX_CHANNELS)throw Error('通道数量不能超过 12，请选择正确的起始通道');
  setBusy(true);notify('正在读取独立原位深通道…');
  try{
   const decoded=[];for(const file of ordered)decoded.push(await reader.readPlane(file));
   const w=f.w||decoded[0].w,h=f.h||decoded[0].h;if(decoded.some(p=>p.w!==w||p.h!==h))throw Error('通道尺寸不一致，整批取消导入；请提供已配准、同尺寸的独立通道');
   const next={...f,channels:f.channels.map(c=>({...c,settings:{...c.settings}})),w,h};while(next.channels.length<start+decoded.length)next.channels.push(makeChannel(next.channels.length));
   const replaced=[],changedUnits=[];decoded.forEach((plane,i)=>{
    const c=next.channels[start+i];if(c.data)replaced.push(label(c));
    const changedDepth=c.bitDepth!==plane.bitDepth;c.data=plane.data;c.bitDepth=plane.bitDepth;c.source=plane.source;
    if(changedDepth){c.maxValue=plane.maxValue;c.settings={...c.settings,bgValue:0,minThr:0,maxThr:plane.maxValue,positiveThreshold:30,displayMin:0,displayMax:plane.maxValue};changedUnits.push(c.id);if(c.id===next.nuclearId)next.nuclearThreshold=60;}
    if(c.autoName){c.name=ordered[i].name.replace(/\.[^.]+$/,'');c.autoName=false;}
   });
   const proposed=fields.map(it=>it===f?next:it);if(totalBytes(proposed)>MAX_BYTES)throw Error('当前工作区原始像素将超过 350 MB，请按样本拆分项目');
   if(replaced.length&&!confirm('将替换 '+replaced.join('、')+' 的原始图像。已有测量记录保留来源。继续？'))return;
   Object.assign(f,next);f.aligned=false;dirty();list();notify('已原子导入 '+decoded.length+' 个独立通道；同位深保留标记名称与分析参数。'+(changedUnits.length?'位深变化的 '+changedUnits.join('、')+' 已初始化原始单位阈值，请按对照重设。':'')+'请核对核通道、配准与阈值。');
  }finally{setBusy(false);}
 }
 async function importReference(file){
  if(!file)return;const f=readField();setBusy(true);
  try{const ref=await reader.readReference(file);if(f.w&&(ref.w!==f.w||ref.h!==f.h))throw Error('参考图尺寸与本视野不一致，不会自动缩放或参与测量');const next={...f,w:ref.w,h:ref.h,reference:ref};if(totalBytes(fields.map(it=>it===f?next:it))>MAX_BYTES)throw Error('参考图使工作区原始像素超过 350 MB');f.w=ref.w;f.h=ref.h;f.reference=ref;list();$('qView').value='reference';draw();notify('合并参考图已导入，仅用于显示；五通道定量仍需各独立灰度图。');}finally{setBusy(false);}
 }
 function detect(){
  saveEditor();const f=readField(),ds=dataset(f),nuclear=channel(f.nuclearId),chs=markers(f);if(!nuclear.data)throw Error('请导入所选核通道');if(!f.rois.length)throw Error('请先框选 ROI');if(chs.length>8)throw Error('核内组合最多选择 8 个非核标记');if(chs.length)requireAligned(f);
  const backgrounds=Object.fromEntries(chs.map(c=>[c.id,background(f,c).mean])),thresholds=Object.fromEntries(chs.map(c=>[c.id,c.settings.positiveThreshold])),compartments=Object.fromEntries(chs.map(c=>[c.id,c.settings.compartment||'nucleus']));
  const found=f.rois.map(r=>m.countNuclei(ds,f.nuclearId,r,{nuclearThreshold:f.nuclearThreshold,minArea:f.minArea,maxArea:f.maxArea,excludeEdge:f.excludeEdge,exclusions:f.exclusions,markerIds:chs.map(c=>c.id),backgrounds,thresholds,compartments,split:f.split,seedDistance:f.seedDistance,expansion:f.expansion}));
  f.counts=found;f.countSignature=countSignature(f);f.cellsReviewed=false;$('qIncludeCells').checked=false;showCounts();draw();notify('核对象已检测；请检查后勾选加入测量。'+(f.expansion>0?'已启用核周扩展 '+f.expansion+' px（几何近似，不等同于真实膜边界）。':'当前仅按核区判定；胞质 / 膜标记可设置核周扩展并选择区室。'));
 }
 function demo(){
  const f=makeField('四标五色合成示例（非实验数据）');f.w=480;f.h=320;f.aligned=true;f.nuclearThreshold=3000;f.acquisition='合成数据，非实验采集';
  for(let c=0;c<5;c++){const ch=f.channels[c];ch.data=new Uint16Array(f.w*f.h);ch.data.fill(200);ch.bitDepth=16;ch.maxValue=65535;ch.source={name:'synthetic-C'+(c+1)+'.tif',kind:'synthetic',bitDepth:16,warnings:[]};ch.settings={bgMode:'roi',bgValue:0,thresholdSource:'corrected',minThr:1000,maxThr:65535,positiveThreshold:1000,displayMin:0,displayMax:14000};}
  for(let n=0;n<12;n++){const cx=70+n%4*105,cy=60+Math.floor(n/4)*95;for(let y=cy-13;y<=cy+13;y++)for(let x=cx-13;x<=cx+13;x++)if((x-cx)**2+(y-cy)**2<14**2){const p=y*f.w+x;f.channels[0].data[p]=12000;for(let j=1;j<5;j++)f.channels[j].data[p]=(n&(1<<(j-1)))?10000+j*500:400;}}
  f.rois=[{x:30,y:25,w:410,h:270}];f.backgrounds=[{x:5,y:5,w:20,h:15}];fields.push(f);active=fields.length-1;list();notify('合成示例：5 个独立 16 位通道、12 个分离核，四个标记用于演示 16 种互斥组合。');
 }
 tab.onclick=()=>{for(const id of ['wbWrap','ifWrap','qpcrWrap'])$(id).style.display='none';document.querySelectorAll('.tabs .tab').forEach(b=>b.classList.remove('on'));tab.classList.add('on');panel.style.display='';draw();};
 for(const id of ['btnModeCtrl','btnModeTgt','btnModeIF','btnModeQpcr'])$(id).addEventListener('click',()=>{panel.style.display='none';tab.classList.remove('on');if(typeof window.applyModeUI==='function')window.applyModeUI();});
 click('qNew',()=>{saveEditor();const previous=readField(),next=makeField('视野 '+(fields.length+1));next.channels=previous.channels.map(c=>({...c,data:null,source:null,settings:{...c.settings}}));Object.assign(next,{sample:previous.sample,group:previous.group,acquisition:previous.acquisition,nuclearId:previous.nuclearId,nuclearThreshold:previous.nuclearThreshold,minArea:previous.minArea,maxArea:previous.maxArea,excludeEdge:previous.excludeEdge,split:previous.split,seedDistance:previous.seedDistance,expansion:previous.expansion});fields.push(next);active=fields.length-1;list();notify('新视野已建立，沿用标记与参数。请导入本视野的各独立通道。');});
 on('qImages','change',e=>{const next=Number(e.target.value);readField();active=next;list();});
 on('qFiles','change',async e=>{try{await importPlanes(e.target.files);}finally{e.target.value='';}});
 on('qReference','change',async e=>{try{await importReference(e.target.files[0]);}finally{e.target.value='';}});
 click('qClearReference',()=>{current().reference=null;syncField();draw();});
 click('qAddChannel',()=>{if(current().channels.length>=MAX_CHANNELS)throw Error('最多 12 个独立通道');saveEditor();current().channels.push(makeChannel(current().channels.length));renderChannels();draw();});
 click('qRemoveChannel',()=>{const f=current();if(f.channels.length<=1)throw Error('至少保留一个通道');const last=f.channels.at(-1);if(last.data&&!confirm('删除 '+label(last)+' 的原始通道？已有结果仍保留。'))return;f.channels.pop();if(f.nuclearId===last.id)f.nuclearId=f.channels[0].id;dirty();renderChannels();draw();});
 on('qChannels','change',e=>{const input=e.target,id=input.closest('tr[data-channel]')?.dataset.channel;if(!id)return;const c=channel(id),key=input.dataset.field;if(key==='compartment'){if(!['nucleus','cytoplasm','cell'].includes(input.value))return;c.settings.compartment=input.value;dirty();draw();return;}if(!['name','color','visible','enabled','marker'].includes(key))return;c[key]=input.type==='checkbox'?input.checked:key==='name'?(input.value.trim()||c.id):input.value;if(key==='name')c.autoName=false;if(!['color','visible','enabled'].includes(key))dirty();renderChannels();draw();});
 on('qChannel','change',()=>{showEditor();draw();});
 for(const id of ['qBgMode','qBgValue','qThresholdSource','qMinThr','qMaxThr','qThreshold','qNativeMax','qDisplayMin','qDisplayMax'])on(id,'change',()=>{saveEditor();draw();});
 click('qDisplayAuto',()=>{const c=channel($('qChannel').value);if(!c.data)throw Error('请先导入该通道');let lo=Infinity,hi=-Infinity;for(const v of c.data){lo=Math.min(lo,v);hi=Math.max(hi,v);}if(lo===hi){lo=0;hi=Math.max(1,hi);}c.settings.displayMin=lo;c.settings.displayMax=hi;showEditor();draw();notify('显示范围已更新，原始定量像素未改变。');});
 for(const id of ['qMask','qView'])on(id,'change',draw);
 function finishPoly(){
  const f=current();if(!f?.w||!poly||poly.length<3)return;
  const r=m.rectangle({points:poly},f.w,f.h);
  f[tool==='bg'?'backgrounds':tool==='exclude'?'exclusions':'rois'].push(r);
  poly=null;dirty();draw();notify('多边形选区已添加，请重新测量。');
 }
 for(const [id,next] of [['qRoi','roi'],['qBg','bg'],['qExclude','exclude'],['qScaleTool','scale'],['qManual','manual']])click(id,()=>{tool=next;poly=null;draw();notify(next==='manual'?'点击已检测核对象，切换排除 / 恢复。':($('qShape').value==='polygon'&&['roi','bg','exclude'].includes(next)?'单击添加多边形顶点，点回起点或按 Enter 闭合，Esc 取消。':'请在图像上拖动绘制 '+next+'。'));});
 on('qShape','change',()=>{poly=null;draw();});
 click('qFull',()=>{const f=current();if(!f.w)throw Error('请先导入图像');f.rois=[{x:0,y:0,w:f.w,h:f.h}];dirty();draw();});
 for(const [id,key] of [['qClearRoi','rois'],['qUndoBg','backgrounds'],['qUndoExclude','exclusions']])click(id,()=>{poly=null;current()[key].pop();dirty();draw();});
 canvas.addEventListener('pointerdown',e=>{const f=current();if(!f?.w||busy)return;const p=position(e);if(tool==='manual'){const candidates=(f.counts??[]).flatMap(c=>c.objects).map(o=>({o,d:Math.hypot(o.x-p.x,o.y-p.y)})).sort((a,b)=>a.d-b.d);if(candidates[0]?.d<=Math.max(6,f.w/80)){candidates[0].o.excluded=!candidates[0].o.excluded;f.cellsReviewed=false;$('qIncludeCells').checked=false;showCounts();draw();}return;}if($('qShape').value==='polygon'&&['roi','bg','exclude'].includes(tool)){if(poly?.length>=3&&Math.hypot(p.x-poly[0].x,p.y-poly[0].y)<=Math.max(8,f.w/60)){try{finishPoly();}catch(err){poly=null;fail(err);draw();}return;}poly=poly?[...poly,p]:[p];draw();return;}drag={...p,ex:p.x,ey:p.y};canvas.setPointerCapture(e.pointerId);});
 canvas.addEventListener('dblclick',()=>{if(poly?.length>=3){try{finishPoly();}catch(err){poly=null;fail(err);draw();}}});
 document.addEventListener('keydown',e=>{if(!poly?.length||panel.style.display==='none')return;if(e.key==='Escape'){poly=null;draw();notify('已取消多边形绘制。');}else if(e.key==='Enter'&&poly.length>=3){try{finishPoly();}catch(err){poly=null;fail(err);draw();}}});
 canvas.addEventListener('pointermove',e=>{if(!drag)return;const p=position(e);drag.ex=p.x;drag.ey=p.y;draw();});
 canvas.addEventListener('pointerup',e=>{if(!drag)return;const f=current(),p=position(e);try{if(tool==='scale'){if(Math.hypot(p.x-drag.x,p.y-drag.y)<1)throw Error('请画出至少 1 像素长的标尺线');f.scaleLine={x:drag.x,y:drag.y,ex:p.x,ey:p.y};f.scale=null;syncField();}else{const r=m.rectangle({x:drag.x,y:drag.y,w:p.x-drag.x,h:p.y-drag.y},f.w,f.h);f[tool==='bg'?'backgrounds':tool==='exclude'?'exclusions':'rois'].push(r);dirty();}notify('选区已更新，请重新测量。');}catch(error){fail(error);}finally{drag=null;draw();}});
 canvas.addEventListener('pointercancel',()=>{drag=null;draw();});
 click('qCalibrate',()=>{const f=current(),length=$('qScaleLength').valueAsNumber;if(!f.scaleLine||!Number.isFinite(length)||length<=0)throw Error('请画标尺线并填写实际长度');f.scaleLength=length;f.scale=length/Math.hypot(f.scaleLine.ex-f.scaleLine.x,f.scaleLine.ey-f.scaleLine.y);syncField();notify('标定已应用：'+f.scale+' μm/px。');});
 click('qScaleClear',()=>{const f=current();f.scale=null;f.scaleLine=null;f.scaleLength=null;syncField();draw();});
 for(const id of ['qSample','qGroup','qAcquisition','qImageName','qScale'])on(id,'change',()=>{readField();setOptions('qImages',fields.map((f,i)=>[String(i),f.name]),String(active));});
 for(const id of ['qNuclear','qNuclearThreshold','qMinArea','qMaxArea','qEdge','qSplit','qSeedDistance','qExpand','qAligned'])on(id,'change',()=>{readField();dirty();draw();});
 on('qIncludeCells','change',()=>{const f=current();if(f)f.cellsReviewed=$('qIncludeCells').checked;});
 click('qThrSuggest',()=>{saveEditor();const f=readField(),c=channel($('qChannel').value),method=$('qThrMethod').value,k=$('qThrK').valueAsNumber,bg=background(f,c).mean;const res=m.suggestThreshold(dataset(f),c.id,method,{rois:f.rois,backgrounds:f.backgrounds,exclusions:f.exclusions,background:bg,k});const val=Number(res.value.toFixed(4));c.settings.positiveThreshold=val;c.settings.thresholdOrigin=method==='bgsd'?'bg+'+k+'SD':'otsu';$('qThreshold').value=val;$('qThrInfo').textContent=method==='bgsd'?'建议阳性阈值 '+fmt(val)+'（背景均值 '+fmt(res.backgroundMean)+' + '+k+'×SD '+fmt(res.backgroundSd)+'，原始截断 '+fmt(res.rawCutoff)+'）；请结合对照确认。':'建议阳性阈值 '+fmt(val)+'（Otsu 原始 '+res.raw+' − 背景 '+fmt(bg)+'）；请结合对照确认。';dirty();draw();notify('已估算 '+label(c)+' 阳性阈值 '+fmt(val)+'。');});
 click('qOtsu',()=>{const f=readField();f.nuclearThreshold=m.otsuThreshold(dataset(f),f.nuclearId,f.rois,{exclusions:f.exclusions});$('qNuclearThreshold').value=f.nuclearThreshold;dirty();notify('已估算核阈值 '+f.nuclearThreshold+'；需检查并按对照确认。');});
 for(const id of ['qScatterX','qScatterY','qScatterLog'])on(id,'change',drawScatter);
 click('qScatterPng',()=>{const a=document.createElement('a');a.href=$('qScatter').toDataURL('image/png');a.download='IF-cell-scatter.png';a.click();});
 click('qCount',detect);click('qMeasure',measure);click('qMeasureAll',measureAll);click('qDemo',demo);
 click('qDelete',()=>{const last=rows.at(-1)?.batchId;if(last){rows=rows.filter(r=>r.batchId!==last);objects=objects.filter(o=>o.batchId!==last);render();}});
 click('qExport',()=>exportRecords('IF-multiplex-measurements.csv',rows,['kind','image','sample','group','roiIndex','channel','channelId','channelAId','channelBId','bitDepth','mean','correctedMean','ctcf','positivePercent','pearsonR','tM1','tM2','overlapPercent','pattern','cellPatternCount','cellPatternPercent']));
 click('qObjectCsv',()=>{const records=objects.flatMap(o=>o.markerIds.map(id=>{const signal=o.signals[id],c=o.channelMetadata.find(c=>c.id===id);return {image:o.image,fieldId:o.fieldId,sample:o.sample,group:o.group,roiIndex:o.roiIndex,objectId:o.objectId,x:o.x,y:o.y,pixels:o.pixels,area:o.area,cytoplasmPixels:o.cytoplasmPixels??null,cellPixels:o.cellPixels??null,split:o.split??false,excluded:o.excluded,compartment:signal.compartment??o.compartment,markerId:id,markerName:c.name,...signal,pattern:o.pattern,positiveIds:o.positiveIds,batchId:o.batchId,analysisVersion:o.analysisVersion,time:o.time};}));exportRecords('IF-nuclear-markers.csv',records,['image','fieldId','sample','group','roiIndex','objectId','x','y','pixels','area','cytoplasmPixels','cellPixels','split','excluded','compartment','markerId','markerName','mean','correctedMean','nucleusMean','cytoplasmMean','cellMean','integrated','ctcf','positive','pattern','positiveIds','batchId','analysisVersion','time']);});
 click('qSampleCsv',()=>exportRecords('IF-samples.csv',groups().flatMap(g=>g.samples.map(s=>({metric:$('qMetric').value,group:g.group,channel:g.channel,sample:s.sample,ROI_measurements:s.fields,sample_mean:s.value,condition_id:conditionId(g.analysisKey),condition_parameters:g.analysisKey})))));
 click('qSummaryCsv',()=>exportRecords('IF-groups.csv',groups().map(g=>({metric:$('qMetric').value,group:g.group,channel:g.channel,biological_n:g.n,mean:g.mean,SD:g.sd,SEM:g.sem,condition_id:conditionId(g.analysisKey),condition_parameters:g.analysisKey}))));
 click('qStatsCsv',()=>exportRecords('IF-group-tests.csv',groupTests().map(r=>({metric:$('qMetric').value,...r}))));
 on('qMetric','change',summary);click('qChartPng',()=>{const a=document.createElement('a');a.href=$('qChart').toDataURL('image/png');a.download='IF-groups.png';a.click();});
 click('qSave',saveProject);click('qMethods',methodExport);click('qOpen',()=>$('qProject').click());
 on('qProject','change',async e=>{try{await openProject(e.target.files[0]);}finally{e.target.value='';}});
 loadNew();render();
})();
