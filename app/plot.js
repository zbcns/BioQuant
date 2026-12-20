(() => {
 const nav = document.querySelector('.tabs');
 const button = document.createElement('button');
 button.className = 'tab';
 button.textContent = '数据作图';
 nav.append(button);
 const panel = document.createElement('section');
 panel.className = 'wrap'; panel.id='plotWrap';
 panel.hidden = true;
 panel.style.display = 'none';
 panel.innerHTML = `
 <div><section class="card">
  <h2>图表预览</h2><div id="plotPreview" style="background:white"></div>
  <p id="plotStatus" role="status" class="muted"></p>
  <div class="row"><button id="plotSvg">导出 SVG</button><button id="plotPng">导出 PNG（2×）</button><button id="plotStats">导出统计摘要 CSV</button></div>
 </section><section class="card">
  <h2>数据表</h2>
  <p class="muted">从 Excel 粘贴带表头的数据，或导入 CSV / TSV。列数据每列为一组。XY 数据第一列为 X，其余每列为一个 Y 系列。空单元格会跳过。</p>
  <textarea id="plotData" rows="8" aria-label="作图数据" style="width:100%;font:inherit;resize:vertical"></textarea>
  <div class="row"><button id="plotExample">载入示例</button><label>导入文件 <input id="plotFile" type="file" accept=".csv,.tsv,.txt"></label></div>
  <div id="plotSummary" style="overflow:auto"></div>
 </section></div>
 <aside><section class="card"><h2>图型和样式</h2>
 <div class="row"><label>数据结构 <select id="plotLayout"><option value="columns">列数据 · 单因素</option><option value="grouped">双因素 · X 类别 / 系列 / 数值</option><option value="xy">XY · 数值坐标</option></select></label></div>
 <p id="plotLayoutHint" class="muted"></p>
 <div class="row"><label>图型 <select id="plotKind"><option value="dots">分组散点</option><option value="bar">柱状图</option><option value="box">箱线图</option><option value="xy">XY 散点</option><option value="line">XY 折线</option></select></label></div>
 <div class="row"><label>误差线 <select id="plotError"><option>SD</option><option>SEM</option><option value="">无</option></select></label></div>
 <div class="row"><label><input type="checkbox" id="plotPoints" checked>在柱状图和箱线图上叠加原始数据点</label></div>
 <div class="row"><label>标题 <input id="plotTitle"></label><label>X 轴 <input id="plotX"></label><label>Y 轴 <input id="plotY"></label></div>
 <div class="row"><label>X 轴单位 <input id="plotXUnit"></label><label>Y 轴单位 <input id="plotYUnit"></label><label>图注 <input id="plotCaption"></label></div>
 <div class="row"><label>X 刻度分段 <input id="plotXTicks" type="number" min="2" max="12" value="5"></label><label>Y 刻度分段 <input id="plotYTicks" type="number" min="2" max="12" value="5"></label></div>
 <div class="row"><label>X 下限 <input id="plotXMin" type="number" step="any" placeholder="自动"></label><label>上限 <input id="plotXMax" type="number" step="any" placeholder="自动"></label></div>
 <div class="row"><label><input id="plotGrid" type="checkbox" checked>网格线</label><label><input id="plotLegend" type="checkbox" checked>图例</label></div>
 <div class="row"><label>Y 轴下限 <input id="plotMin" type="number" step="any" placeholder="自动"></label><label>上限 <input id="plotMax" type="number" step="any" placeholder="自动"></label></div>
 <div class="row"><label>配色 <select id="plotPalette"><option value="color">蓝橙绿紫</option><option value="gray">灰阶</option></select></label></div>
 <button id="plotDraw" class="primary">更新图表</button>
 <p class="muted">散点和柱状图展示均值，可加 SD 或 SEM。箱线图使用中位数、四分位数和 1.5×IQR 须线。输入独立样本值时，n 表示样本数。</p>
 </section></aside>`;
 document.body.append(panel);
 const el = id => document.getElementById(id);
 const escape = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
 const xy = () => ['xy','line'].includes(el('plotKind').value);
 const grouped = () => el('plotLayout').value === 'grouped';
 let svg = '', summary = [];
 button.onclick = () => {
  for (const id of ['wbWrap','ifWrap','qpcrWrap','quantWrap']) el(id).style.display = 'none';
  for (const item of nav.querySelectorAll('.tab')) item.classList.toggle('on', item === button);
  panel.hidden = false;
  panel.style.display = 'grid';
 };
 for (const item of nav.querySelectorAll('.tab')) if (item !== button) item.addEventListener('click', () => {
  panel.style.display = 'none';
  if (el('quantWrap').style.display === 'none') window.applyModeUI();
 });
 function parse(text) {
  const source = text.replace(/^\uFEFF/,'').trim();
  if (!source) throw Error('请粘贴数据或载入示例。');
  const delimiter = source.split('\n',1)[0].includes('\t') ? '\t' : ',';
  const rows = [[]];
  let cell = '', quoted = false;
  const push = () => { rows.at(-1).push(cell.trim()); cell = ''; };
  for (let i=0; i<source.length; i++) {
   const c = source[i];
   if (c === '"') {
    if (quoted && source[i+1] === '"') { cell += '"'; i++; }
    else quoted = !quoted;
   } else if (!quoted && c === delimiter) push();
   else if (!quoted && c === '\n') { push(); rows.push([]); }
   else cell += c;
  }
  if (quoted) throw Error('CSV 中存在未闭合的引号。');
  push();
  const headers = rows.shift();
  if(grouped()){
   if(headers.length!==3||headers.some(name=>!name))throw Error('双因素数据需要三列：X 类别、系列、数值。每个重复占一行。');
   const entries=new Map();
   for(const [i,row] of rows.entries()){
    if(!row.some(Boolean))continue;
    if(row.length!==3||!row[0]||!row[1])throw Error('第 '+(i+2)+' 行须填写类别和系列。');
    if(!row[2])continue;
    const y=Number(row[2]);
    if(!Number.isFinite(y))throw Error('第 '+(i+2)+' 行的数值无效。');
    const [category,series]=row,key=JSON.stringify([category,series]);
    if(!entries.has(key))entries.set(key,{name:category+' / '+series,category,series,points:[]});
    entries.get(key).points.push({y});
   }
   if(!entries.size)throw Error('双因素表没有可绘制的数值。');
   return [...entries.values()];
  }
  const offset = xy() ? 1 : 0;
  const series = headers.slice(offset).map(name => ({name,points:[]}));
  if (!series.length || headers.some(name => !name)) throw Error('请填写完整表头。');
  for (const [i,row] of rows.entries()) {
   if (!row.some(Boolean)) continue;
   if (row.length > headers.length) throw Error('第 '+(i+2)+' 行列数超出表头。');
   const x = xy() && row[0] ? Number(row[0]) : NaN;
   series.forEach((group,j) => {
    const value=row[j+offset];
    if (!value) return;
    const y=Number(value);
    if (!Number.isFinite(y) || (xy() && !Number.isFinite(x))) throw Error('第 '+(i+2)+' 行含无效数字或缺少 X。');
    group.points.push({x,y});
   });
  }
  if (series.some(group => !group.points.length)) throw Error('每个数据组至少需要一个值。');
  return series;
 }
 function stats(values) {
  const sorted = values.slice().sort((a,b)=>a-b), n=sorted.length;
  const mean = sorted.reduce((a,b)=>a+b,0)/n;
  const sd = n>1 ? Math.sqrt(sorted.reduce((a,b)=>a+(b-mean)**2,0)/(n-1)) : null;
  const quantile = p => {
   const index=(n-1)*p, i=Math.floor(index);
   return sorted[i]+(sorted[Math.ceil(index)]-sorted[i])*(index-i);
  };
  const q1=quantile(.25),median=quantile(.5),q3=quantile(.75),iqr=q3-q1;
  return {n,mean,sd,sem:sd===null?null:sd/Math.sqrt(n),q1,median,q3,
   low:sorted.find(v=>v>=q1-1.5*iqr),high:sorted.findLast(v=>v<=q3+1.5*iqr)};
 }
 const fmt = n => n==null?'—':Number(n.toPrecision(5)).toString();
 function draw() {
  try {
   const groups=parse(el('plotData').value),kind=el('plotKind').value;
   const colors=el('plotPalette').value==='gray'?['#222','#666','#999','#bbb']:['#2563a6','#c66a26','#178067','#8657a5'];
   const errorKey=el('plotError').value.toLowerCase();
   groups.forEach(g=>{g.stats=stats(g.points.map(p=>p.y));});
   const ys=groups.flatMap(g=>g.points.map(p=>p.y));
   if (['bar','dots'].includes(kind)) for(const {stats:s} of groups)ys.push(s.mean-(s[errorKey]??0),s.mean+(s[errorKey]??0));
   if(kind==='bar')ys.push(0);
   let lo=ys.reduce((a,b)=>Math.min(a,b)),hi=ys.reduce((a,b)=>Math.max(a,b));
   const pad=(hi-lo)*.08||Math.abs(hi)*.1||1;
   lo=el('plotMin').value===''?(kind==='bar'&&lo===0?0:lo-pad):el('plotMin').valueAsNumber;
   hi=el('plotMax').value===''?hi+pad:el('plotMax').valueAsNumber;
   if(!(hi>lo))throw Error('Y 轴上限须大于下限。');
   const xValues=groups.flatMap(g=>g.points.map(p=>p.x));
   const categories=[...new Set(groups.map(g=>grouped()?g.category:g.name))];
   const series=[...new Set(groups.map(g=>grouped()?g.series:g.name))];
   let xmin=xy()?xValues.reduce((a,b)=>Math.min(a,b)):0,xmax=xy()?xValues.reduce((a,b)=>Math.max(a,b)):categories.length;
   if(xmin===xmax){xmin-=1;xmax+=1;}
   if(xy()){
    if(el('plotXMin').value!=='')xmin=el('plotXMin').valueAsNumber;
    if(el('plotXMax').value!=='')xmax=el('plotXMax').valueAsNumber;
    if(!(xmax>xmin))throw Error('X 轴上限须大于下限。');
   }
   const X=x=>80+(x-xmin)/(xmax-xmin)*650,Y=y=>405-(y-lo)/(hi-lo)*340;
   const lines=[];
   const line=(x1,y1,x2,y2,color='#263247')=>lines.push(`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${color}" stroke-width="1.5"/>`);
   const label=(x,y,t,extra='')=>lines.push(`<text x="${x}" y="${y}" text-anchor="middle" ${extra}>${escape(t)}</text>`);
   const ticks=id=>Math.max(2,Math.min(12,Math.round(el(id).valueAsNumber)||5));
   const yTicks=ticks('plotYTicks'),xTicks=ticks('plotXTicks');
   for(let i=0;i<=yTicks;i++){const y=lo+(hi-lo)*i/yTicks;if(el('plotGrid').checked)line(80,Y(y),730,Y(y),'#e6ebf1');line(76,Y(y),80,Y(y));label(62,Y(y)+4,fmt(y));}
   line(80,65,80,405);line(80,405,730,405);
   label(405,33,el('plotTitle').value,'font-size="20"');
   const axis=id=>[el('plot'+id).value,el('plot'+id+'Unit').value? '（'+el('plot'+id+'Unit').value+'）':''].join('');
   label(405,460,axis('X'));
   label(19,235,axis('Y'),'transform="rotate(-90 19 235)"');
   label(405,486,el('plotCaption').value,'font-size="12"');
   if(xy())for(let i=0;i<=xTicks;i++){const x=xmin+(xmax-xmin)*i/xTicks;line(X(x),405,X(x),410);label(X(x),425,fmt(x));}
   else categories.forEach((name,i)=>label(X(i+.5),429,name));
   lines.push('<g clip-path="url(#plotBounds)">');
   groups.forEach((g,i)=>{
    const seriesIndex=grouped()?series.indexOf(g.series):i;
    const categoryIndex=grouped()?categories.indexOf(g.category):categories.indexOf(g.name);
    const offset=grouped()?((seriesIndex+.5)/series.length-.5)*.8:0;
    const color=colors[seriesIndex%colors.length],s=g.stats,cx=X(categoryIndex+.5+offset),w=Math.min(42,480/(categories.length*(grouped()?series.length:1)));
    const rect=(top,bottom)=>lines.push(`<rect x="${cx-w/2}" y="${Math.min(Y(top),Y(bottom))}" width="${w}" height="${Math.abs(Y(top)-Y(bottom))}" fill="${color}" fill-opacity=".24" stroke="${color}"/>`);
    if(kind==='bar')rect(s.mean,Math.max(lo,Math.min(hi,0)));
    if(kind==='box'){rect(s.q3,s.q1);line(cx-w/2,Y(s.median),cx+w/2,Y(s.median),color);line(cx,Y(s.high),cx,Y(s.q3),color);line(cx,Y(s.low),cx,Y(s.q1),color);for(const v of [s.low,s.high])line(cx-w/4,Y(v),cx+w/4,Y(v),color);}
    if(['dots','bar'].includes(kind)){
     line(cx-w/2,Y(s.mean),cx+w/2,Y(s.mean),color);
     const err=s[errorKey];
     if(err!=null){line(cx,Y(s.mean-err),cx,Y(s.mean+err),color);for(const v of [s.mean-err,s.mean+err])line(cx-6,Y(v),cx+6,Y(v),color);}
    }
    if(kind==='line'){
     const points=g.points.slice().sort((a,b)=>a.x-b.x);
     lines.push(`<polyline points="${points.map(p=>X(p.x)+','+Y(p.y)).join(' ')}" fill="none" stroke="${color}" stroke-width="2"/>`);
    }
    g.points.forEach((p,j)=>{
     if(kind==='dots'||xy()||el('plotPoints').checked||(kind==='box'&&(p.y<s.low||p.y>s.high))){
      const x=xy()?X(p.x):cx+(((j*7)%13)-6)*w/18;
      lines.push(`<circle cx="${x}" cy="${Y(p.y)}" r="3.4" fill="${color}" fill-opacity=".83"/>`);
     }
    });
   });
   lines.push('</g>');
   if((xy()||grouped())&&el('plotLegend').checked)series.forEach((name,i)=>label(765,70+i*21,name,`fill="${colors[i%colors.length]}" style="text-anchor:start"`));
   svg=`<svg xmlns="http://www.w3.org/2000/svg" width="960" height="500" viewBox="0 0 960 500" style="width:100%;height:auto;font:14px Arial,sans-serif" fill="#263247"><defs><clipPath id="plotBounds"><rect x="80" y="65" width="650" height="340"/></clipPath></defs><rect width="960" height="500" fill="white"/>${lines.join('')}</svg>`;
   el('plotPreview').innerHTML=svg;
   summary=xy()?[]:groups.map(g=>[g.name,g.stats.n,g.stats.mean,g.stats.sd,g.stats.sem,g.stats.median]);
   el('plotSummary').innerHTML=summary.length?'<table><tr><th>组别</th><th>n</th><th>均值</th><th>SD</th><th>SEM</th><th>中位数</th></tr>'+summary.map(row=>'<tr>'+row.map(v=>'<td>'+escape(typeof v==='number'||v===null?fmt(v):v)+'</td>').join('')+'</tr>').join('')+'</table>':'';
   el('plotStats').disabled=!summary.length;
   el('plotStatus').textContent=groups.length+' 个'+(xy()?'系列':'组')+'，'+groups.reduce((n,g)=>n+g.points.length,0)+' 个数据点。';
  } catch(error){svg='';summary=[];el('plotPreview').replaceChildren();el('plotSummary').replaceChildren();el('plotStats').disabled=true;el('plotStatus').textContent=error.message;}
 }
 function save(name, blob){
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),10000);
 }
 function example(){
  el('plotData').value=grouped()?'时间,处理组,强度\n第 1 天,对照,8\n第 1 天,对照,10\n第 1 天,给药,12\n第 1 天,给药,15\n第 7 天,对照,9\n第 7 天,对照,11\n第 7 天,给药,19\n第 7 天,给药,22':xy()?'时间,对照,处理\n0,1,1\n1,2,3\n2,3,5\n3,4,6':'对照,处理 A,处理 B\n8,13,18\n9,15,20\n12,16,24\n11,19,22\n10,17,26';
  draw();
 }
 el('plotDraw').onclick=draw;
 function syncLayout(){
  const isXY=el('plotLayout').value==='xy';
  for(const option of el('plotKind').options)option.hidden=(['xy','line'].includes(option.value)!==isXY);
  if(el('plotKind').selectedOptions[0].hidden)el('plotKind').value=isXY?'xy':'dots';
  el('plotLayoutHint').textContent=grouped()?'首列为 X 类别，第二列为系列，第三列为数值。相同类别与系列的重复值分行录入。':isXY?'首列为数值 X，其余列为 Y 系列。':'表头为组名，每列输入该组的重复值。';
  for(const id of ['plotXMin','plotXMax','plotXTicks'])el(id).disabled=!isXY;
 }
 el('plotLayout').onchange=()=>{syncLayout();draw();};
 el('plotKind').onchange=draw;
 el('plotExample').onclick=example;
 el('plotFile').onchange=async event=>{
  const file=event.target.files[0];
  if(file){el('plotData').value=await file.text();draw();}
 };
 el('plotSvg').onclick=()=>{draw();if(svg)save('BioQuant-plot.svg',new Blob([svg],{type:'image/svg+xml'}));};
 el('plotPng').onclick=()=>{
  draw();if(!svg)return;
  const image=new Image(),url=URL.createObjectURL(new Blob([svg],{type:'image/svg+xml'}));
  image.onload=()=>{
   const canvas=document.createElement('canvas');canvas.width=1920;canvas.height=1000;
   canvas.getContext('2d').drawImage(image,0,0,1920,1000);
   URL.revokeObjectURL(url);canvas.toBlob(blob=>{if(blob)save('BioQuant-plot.png',blob);});
  };
  image.onerror=()=>{URL.revokeObjectURL(url);el('plotStatus').textContent='PNG 生成失败。';};
  image.src=url;
 };
 el('plotStats').onclick=()=>{draw();if(summary.length)save('BioQuant-summary.csv',new Blob([BioQuant.csv([['group','n','mean','SD','SEM','median'],...summary])],{type:'text/csv;charset=utf-8'}));};
 syncLayout();
 example();
})();
