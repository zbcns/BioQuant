(() => {
  const S=BioQuantSuite,{esc,table,guard,fmt,download,actions,formats}=BQ;
  const adapters=BQ.adapters={};
  const csv=(name,rows)=>download(name+'.csv',BQ.csvRows(rows),'text/csv;charset=utf-8');
  const all=(el,s)=>Array.from(el.querySelectorAll(s));
  const inputs=(ids)=>Object.fromEntries(ids.split(' ').map(id=>[id,$(id).type==='checkbox'?$(id).checked:$(id).value]));
  const restore=(ids,obj)=>ids.split(' ').forEach(id=>{if(obj&&Object.hasOwn(obj,id))$(id)[$(id).type==='checkbox'?'checked':'value']=obj[id]});
  const options=(id,list,def)=>{
    const el=$(id),old=el.value;
    el.replaceChildren(...list.map(v=>new Option(v,v)));
    el.value=list.includes(old)?old:list.includes(def)?def:list[0]||'';
  };
  function button(el,label,fn){
    const b=document.createElement('button');b.textContent=label;b.onclick=guard(fn);el.append(b);return b;
  }
  function editor(id,headers,placeholder,parse,change){
    const root=$(id+'Input');
    root.innerHTML=`<textarea rows="5" id="${id}" placeholder="${esc(placeholder)}"></textarea>
      <div class="row"><button id="${id}Parse">解析到表格</button><button id="${id}Add">＋ 添加行</button><button id="${id}Clear">清空</button></div>
      <div class="editTable" id="${id}Grid"></div>`;
    const grid=$(id+'Grid'),area=$(id);
    const read=()=>all(grid,'tbody tr').map(tr=>all(tr,'input').map(input=>input.value.trim())).filter(r=>r.some(Boolean));
    const set=(rows,update=true)=>{
      if(!Array.isArray(rows)||rows.some(r=>!Array.isArray(r)||r.some(v=>typeof v!=='string'&&typeof v!=='number')))throw Error('表格内容无效');
      if(rows.some(r=>r.length!==headers.length))throw Error('列数不符合表头，请检查粘贴内容');
      grid.innerHTML=table([...headers,''],rows.map(r=>[...r.map((v,i)=>`<input aria-label="${headers[i]}" value="${esc(v)}">`),'<button title="删除行">×</button>']));
      if(update)area.value=rows.map(r=>r.join('\t')).join('\n');
      dirty=false;change();
    };
    let dirty=false;
    const run=()=>{const rows=parse(area.value);set(rows,false)};
    const sync=()=>{area.value=read().map(r=>r.join('\t')).join('\n');if(id==='qpcrPaste')$('relFormat').value='auto';if(id==='absSamples')$('absFormat').value='single';change()};
    grid.oninput=sync;
    grid.onclick=e=>{if(e.target.closest('button')){e.target.closest('tr').remove();sync()}};
    area.oninput=()=>{dirty=true;grid.replaceChildren();change()};
    $(id+'Parse').onclick=guard(run);
    $(id+'Clear').onclick=()=>set([]);
    $(id+'Add').onclick=guard(()=>{
      if(dirty&&area.value.trim())run();
      const rows=all(grid,'tbody tr').map(tr=>all(tr,'input').map(i=>i.value));
      set([...rows,headers.map(()=> '')]);grid.querySelector('tbody tr:last-child input')?.focus();
    });
    return {set,read,get:()=>{if(dirty)run();return read()},data:()=>({raw:area.value,rows:read(),dirty}),
      load:d=>{set(d.rows);area.value=d.raw;dirty=d.dirty}};
  }
  Object.assign(BQ,{csv,inputs,restore,options,button});
  const title=(name,description)=>`<div class="pageTitle"><h2>${name}</h2><p>${description}</p></div>`;
  const fields=(id,def)=>`<div class="row"><label>纵轴标题 <input type="text" style="width:175px" id="${id}Y" value="${def}"></label><label>纵轴上限 <input type="number" id="${id}Max" placeholder="自动"></label></div>`;
  $('qpcrWrap').innerHTML=title('qPCR 相对定量','ΔΔCt 法 · 以对照组的平均 ΔCt 为基准，逐个生物学样本计算 RQ。')+`
  <div class="grid"><div>
    <section class="card"><h2><b class="step">01</b> 数据输入 <button id="qpcrExample">载入示例</button></h2>
      <div class="row"><select id="relFormat"><option value="auto">自动识别</option><option value="pairs">成对 Ct / 长表</option><option value="matrix">基因 × 组矩阵</option></select>
      <span class="sub">支持 Excel 粘贴，也可直接填写下表。</span></div>
      <p class="sub">三列按「组名、目的 Ct、内参 Ct」逐行配对，每行代表一个生物学重复。四列按下方表头，同一组内相同 ID 和基因的多孔 Ct 先取平均。矩阵用 Tab 分列、逗号分隔配对重复。</p>
      <div id="qpcrPasteInput"></div>
    </section>
    <div id="qpcrResult" class="card" hidden></div>
  </div><aside>
    <section class="card"><h2><b class="step">02</b> 计算设置</h2>
    <div class="formRows"><label>内参基因<select id="qpcrRef"></select></label><label>对照组<select id="qpcrCtrl"></select></label>
    <label>扩增效率 E<input type="number" id="qpcrE" value="1" min=".01" max="2" step=".01"></label>
    <label>误差线<select id="qpcrErr"><option value="sd">标准差 SD</option><option value="sem">标准误 SEM</option></select></label>
    <label>双侧 Welch t 检验<select id="qpcrTest"><option value="ttest">与对照比较</option><option value="none">不检验</option></select></label></div>
    <p class="sub">RQ = (1+E)⁻ΔΔCt。假定目的基因与内参效率相同。检验使用独立样本的 ΔCt，P 值未做多重校正。</p>
    <button class="primary full" id="qpcrCalc">计算相对表达量</button></section>
    <section class="card"><h2>图表与比较</h2>${fields('rel','Relative expression (RQ)')}
    <div class="row"><select id="relA"></select> 与 <select id="relB"></select><select id="relStyle"><option value="stars">星号</option><option value="p">P 值</option></select></div>
    <div class="row"><button id="relCompare">添加比较</button><button id="relReset">清除标注</button></div><div id="pairs"></div>
    <button id="relUpdate">更新图表</button></section>
  </aside></div>`;
  let pairs=[],relResult=null;
  function relDirty(){
    relResult=null;$('qpcrResult').hidden=true;
    const data=rel.read(),groups=S.unique(data.map(r=>r[0]).filter(Boolean)),genes=S.unique(data.map(r=>r[2]).filter(Boolean));
    options('qpcrRef',genes,genes.find(g=>/内参|GAPDH|ACTB/i.test(g)));
    for(const id of ['qpcrCtrl','relA','relB'])options(id,groups,groups[id==='relB'?1:0]);
    pairs=pairs.filter(p=>groups.includes(p.a)&&groups.includes(p.b));showPairs();
  }
  function showPairs(){
    $('pairs').replaceChildren();
    pairs.forEach((p,i)=>button($('pairs'),p.a+' / '+p.b+' ×',()=>{pairs.splice(i,1);showPairs();if(relResult)renderRel()}));
  }
  const rel=editor('qpcrPaste',['组名','样本 ID','基因','Ct'],'组名\t目的 Ct\t内参 Ct\nControl\t25.1\t20.4',t=>S.parseRelative(t,$('relFormat').value),relDirty);
  $('qpcrPasteParse').id='qpcrParse';$('qpcrPasteGrid').id='qpcrGrid';$('qpcrPasteClear').id='qpcrClear';
  const empty=[['对照组','1','目的基因',''],['对照组','1','内参',''],['实验组','1','目的基因',''],['实验组','1','内参','']];
  rel.set(empty,false);
  $('qpcrExample').onclick=()=>{pairs=[];rel.set(S.parseRelative('基因\tControl\tTreatment\tRecovery\nGAPDH\t20.1,20.3,20.0\t20.2,20,20.4\t20.1,20.2,20.4\nGene A\t25,25.4,25.2\t23,23.1,23.6\t24.4,24.6,24.1\nGene B\t24,24.2,23.9\t27.1,27.4,26.9\t24.9,25,25.2'))};
  function renderRel(){
    const out=$('qpcrResult');out.hidden=true;
    const ctrl=$('qpcrCtrl').value,err=$('qpcrErr').value,test=$('qpcrTest').value!=='none';
    const brief=`内参 ${$('qpcrRef').value} · 对照 ${ctrl} · E = ${$('qpcrE').value} · 均值 ± ${err.toUpperCase()} · 点为生物学重复。${test?'双侧 Welch t 检验基于 ΔCt，P 值未经校正。':''}`;
    out.innerHTML='<h2><b class="step">03</b> 相对表达量</h2><p>'+esc(brief)+'</p><div id="relFiles" class="row"></div>';
    const rows=[['gene','reference','group','sample','target_Cts','reference_Cts','deltaCt','deltaDeltaCt','RQ','percent','mean_RQ','SD','SEM','P_vs_control']];
    const tables=[];
    for(const {gene,samples,groups} of relResult){
      tables.push({title:gene+' · RQ',groups});
      const annotations=test?pairs.map(pair=>{
        const [a,b]=[pair.a,pair.b].map(s=>groups.findIndex(g=>g.name===s));
        const p=S.welch(groups[a].delta,groups[b].delta);
        return {a,b,label:p==null?'n/a':pair.style==='p'?'P = '+fmt(p):p<.001?'***':p<.01?'**':p<.05?'*':'ns'};
      }):[];
      const svg=BQ.bars(groups,{title:gene,ylabel:$('relY').value,limit:$('relMax').value,err,pairs:annotations});
      const details=samples.map(s=>{
        const g=groups.find(g=>g.name===s.group);
        rows.push([gene,$('qpcrRef').value,s.group,s.id,s.cts.join(';'),s.refs.join(';'),s.delta,s.dd,s.rq,s.rq*100,g.mean,g.sd,g.sem,test?g.p:null]);
        return [esc(s.group),esc(s.id),s.cts.length,s.refs.length,...[s.delta,s.dd,s.rq,s.rq*100].map(fmt)];
      });
      const section=document.createElement('section');out.append(section);
      section.innerHTML=svg+table(['组别','n','平均 RQ',err.toUpperCase(),...(test?['P vs 对照']:[])],groups.map(g=>[esc(g.name),g.n,fmt(g.mean),fmt(g[err]),...(test?[fmt(g.p)]:[])]))+
        '<details><summary>查看每个重复的 RQ 与百分比</summary>'+table(['组别','样本','目的孔','内参孔','ΔCt','ΔΔCt','RQ','RQ %'],details)+'</details>';
      actions(section,gene+'_RQ',svg);
    }
    button($('relFiles'),'导出 CSV',()=>csv('relative',rows)).id='qpcrCsv';
    formats($('relFiles'),'qPCR_relative',tables,()=>out.innerHTML);
    out.hidden=false;
  }
  function calcRel(){
    const rows=rel.get();
    relResult=S.relative(rows,$('qpcrRef').value,$('qpcrCtrl').value,Number($('qpcrE').value));renderRel();
  }
  $('qpcrCalc').onclick=guard(()=>{calcRel();$('qpcrResult').scrollIntoView({block:'start'})});
  $('relUpdate').onclick=$('qpcrCalc').onclick;
  $('relCompare').onclick=guard(()=>{
    const a=$('relA').value,b=$('relB').value;
    if(!a||a===b||$('qpcrTest').value==='none')throw Error('请选择两个不同组并启用检验');
    pairs=pairs.filter(p=>![a,b].includes(p.a)||![a,b].includes(p.b));pairs.push({a,b,style:$('relStyle').value});
    showPairs();if(relResult)renderRel();
  });
  $('relReset').onclick=guard(()=>{pairs=[];showPairs();if(relResult)renderRel()});
  const relIds='relFormat qpcrRef qpcrCtrl qpcrE qpcrErr qpcrTest relY relMax relA relB relStyle';
  for(const id of ['qpcrRef','qpcrCtrl','qpcrE','qpcrErr','qpcrTest'])$(id).oninput=relDirty;
  $('relFormat').onchange=()=>{if($('qpcrPaste').value)$('qpcrPaste').oninput()};
  BQ.toRelative=rows=>{pairs=[];$('relFormat').value='auto';rel.set(rows);$('btnModeQpcr').click()};
  adapters.rel={save:()=>({settings:inputs(relIds),data:rel.data(),pairs,done:!!relResult}),
    load:d=>{rel.load(d.data);restore(relIds,d.settings);pairs=d.pairs;showPairs();if(d.done)calcRel()}};


  $('suiteAbs').innerHTML=title('qPCR 绝对定量','标准曲线法 · 先反算单孔浓度，再按稀释倍数校正。')+`
    <div class="card"><h2><b class="step">01</b> 数据输入 <button id="absDemo">载入示例</button></h2>
    <div class="split"><section><h3>标准品</h3><p class="sub">浓度与 Ct 两列，同一浓度可录入多孔。</p><div id="absStdInput"></div></section>
    <section><h3>未知样本</h3><p class="sub">同组同 ID 为技术重复。ID 留空时同组按一个样本处理。</p>
    <select id="absFormat"><option value="single">组名、Ct、稀释倍数、样本 ID（后两列可选）</option><option value="legacy">旧格式 · 样本名、Ct 1、Ct 2…</option></select>
    <div id="absSamplesInput"></div></section></div>
    <div class="row"><label>归一化对照<select id="absCtrl"></select></label>
    <button class="primary" id="absRun">计算绝对定量</button></div>
    <p class="sub">采用所有标准孔拟合 Ct 与 log₁₀(浓度)。每个独立样本取校正后孔均值，组内等权汇总。归一化分母为对照组均值。</p></div>
    <div id="absResult" class="card" hidden></div>`;
  const absNames={well:'原始孔 · 稀释校正后',copies:'生物样本',log:'log10 结果',norm:'归一化'};
  const absAxes={well:'copies/µL',copies:'copies/µL',log:'log₁₀ (copies/µL)',norm:'Relative quantity'};
  let result=null;
  function dirty(){result=null;$('absResult').hidden=true;options('absCtrl',S.unique(unknown.read().map(r=>r[0]).filter(Boolean)))}
  const strip=t=>{const rows=S.matrix(t);if(/ct|cq/i.test(rows[0]?.[1]))rows.shift();return rows};
  const std=editor('absStd',['copies/µL','Ct'],'copies/µL\tCt\n10000\t22',t=>strip(t).flatMap(([c,...cts])=>{
    if(!cts.length)throw Error('标准品缺少 Ct');return cts.map(v=>[c,v]);
  }),dirty);
  const unknown=editor('absSamples',['组名','Ct','稀释倍数','样本 ID'],'组名\tCt\t稀释倍数\t样本 ID\nControl\t23\t1\tC1',t=>strip(t).flatMap(([g,...r])=>{
    if(!r.length)throw Error('样本缺少 Ct');
    if($('absFormat').value==='legacy')return r.map(ct=>[g,ct,'1',g]);
    if(r.length>3)throw Error('未知样本列数过多，多孔横排请切换旧格式');
    return [[g,r[0],r[1]||'1',r[2]||'']];
  }),dirty);
  $('absFormat').onchange=()=>{if($('absSamples').value)$('absSamples').oninput()};
  $('absCtrl').oninput=dirty;
  $('absDemo').onclick=()=>{
    $('absFormat').value='single';
    std.set([[1e6,18.1],[1e6,18.2],[1e5,21.4],[1e4,24.7],[1e3,28.1],[1e2,31.4]]);
    unknown.set([['对照',25.2,2,'C1'],['对照',25.4,2,'C1'],['对照',25.7,2,'C2'],['处理',22.1,2,'T1'],['处理',22.3,2,'T1'],['处理',21.9,2,'T2']]);
  };
  std.set([]);unknown.set([]);
  function calcAbs(axes={}){
    result=S.absolute(std.get(),unknown.get(),$('absCtrl').value);
    const {fit,eff,wells,bios,series,base}=result;
    const out=$('absResult'),n=wells.filter(r=>r.out).length;
    out.innerHTML=`<h2><b class="step">02</b> 结果分析</h2>
      <div class="kpi">${[[fit.slope,'斜率'],[fit.intercept,'截距'],[fit.r2,'R²'],[eff*100,'扩增效率 %'],[wells.length,'样本孔'],[bios.length,'独立样本']].map(([v,k])=>'<div><b>'+fmt(v)+'</b>'+k+'</div>').join('')}</div>
      <p class="${n?'warn':'sub'}">${n?'有 '+n+' 孔超出标准范围，外推结果仍计入汇总，请核查明细。':'全部样本孔均在标准范围内。'} 归一化对照为 ${esc(base)}。误差线为 SD。</p>
      <div id="absFiles" class="row"></div><div id="absGraphs" class="split"></div><div id="absData"></div>`;
    const sampleRows=[['group','sample','wells','mean_Ct','mean_copies/uL','SD','CV_pct','log10','normalized'],...bios.map(b=>[b.group,b.id,b.n,b.ct,b.mean,b.sd,b.cv,Math.log10(b.mean),b.mean/series.copies.find(g=>g.name===base).mean])];
    const wellRows=[['group','sample','Ct','dilution','before_correction','copies/uL','outside'],...wells.map(w=>[w.group,w.id,w.y,w.d,w.raw,w.value,w.out?'yes':'no'])];
    const summary=[['group','n','mean','SD','CV_pct','mean_log10','mean_normalized'],...series.copies.map((g,i)=>[g.name,g.n,g.mean,g.sd,g.cv,series.log[i].mean,series.norm[i].mean])];
    const standardRows=[['copies/uL','Ct','predicted_Ct','residual'],...result.pts.map(p=>{const pred=p.x*fit.slope+fit.intercept;return [10**p.x,p.y,pred,p.y-pred]})];
    const files=$('absFiles'),graphs=$('absGraphs');
    const tables=Object.keys(series).map(k=>({title:absNames[k],groups:series[k]}));
    formats(files,'qPCR_absolute',tables,()=>out.innerHTML);
    for(const [name,rows] of [['汇总',summary],['原始孔',wellRows],['生物样本',sampleRows],['标准品残差',standardRows]]){
      button(files,name+' CSV',()=>csv(name,rows));
      $('absData').insertAdjacentHTML('beforeend','<details '+(rows===summary?'open':'')+'><summary>'+name+'</summary>'+table(rows[0],rows.slice(1).map(row=>row.map(x=>typeof x==='string'?esc(x):fmt(x))))+'</details>');
    }
    const curve=document.createElement('section');graphs.append(curve);
    const svg=BQ.standard(result);
    curve.innerHTML=svg+'<p class="sub">蓝点为标准品，橙点为样本孔反算位置。</p>';
    actions(curve,'standard',svg);
    for(const k of ['copies','log','norm','well']){
      const section=document.createElement('section');graphs.append(section);
      section.innerHTML=`<div></div><div class="row"><label>纵轴 <input id="axis_${k}" type="text" style="width:145px"></label></div>`;
      const axis=$('axis_'+k);axis.value=axes[k]??absAxes[k];
      const draw=()=>{
        const svg=BQ.bars(series[k],{title:absNames[k],ylabel:axis.value});
        section.firstChild.innerHTML=svg;actions(section.firstChild,k,svg);
        const row=section.firstChild.lastChild;
        button(row,'CSV',()=>csv(k,[['group','id',k],...(k==='well'?wells:bios).map((b,i)=>[b.group,b.id,k==='well'?b.value:sampleRows[i+1][{copies:4,log:7,norm:8}[k]]])]));
        button(row,'.pzfx',()=>download(k+'.pzfx',S.pzfx([{title:absNames[k],groups:series[k]}]),'application/xml'));
      };
      axis.oninput=guard(draw);draw();
    }
    out.hidden=false;
  }
  $('absRun').onclick=guard(()=>{calcAbs();$('absResult').scrollIntoView({block:'start'})});
  const absIds='absCtrl absFormat';
  adapters.abs={save:()=>({std:std.data(),unknown:unknown.data(),settings:inputs(absIds),done:!!result,axes:Object.fromEntries(Object.keys(absNames).map(k=>[k,$('axis_'+k)?.value]))}),
    load:d=>{std.load(d.std);unknown.load(d.unknown);restore(absIds,d.settings);if(d.done)calcAbs(d.axes)}};
})();
