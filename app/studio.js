(() => {
  const S=BioQuantSuite,{esc,table,guard,button,inputs,restore,csv,fmt,adapters}=BQ;
  const ids='stGenes stSamples stReps stPlate stBy stNtc stRaw stCurve stThreshold';
  const status=$('stOut');
  $('stRaw').insertAdjacentHTML('beforebegin',`<div class="row"><input id="stImport" type="file" accept=".csv,.txt,.tsv"><span class="sub">支持 CFX96 导出的 Well、Target、Sample、Cq 列</span></div>`);
  $('stRaw').closest('div.card').insertAdjacentHTML('beforeend','<div id="stQc"></div>');
  $('stRaw').closest('div.card').insertAdjacentHTML('afterend',`<section class="card">
    <h2>扩增曲线与教学模拟</h2><p class="sub">首列 Cycle，其余列为各孔荧光值。显示首次向上跨过指定阈值的线性插值位置，仅供观察。</p>
    <textarea rows="4" id="stCurve" placeholder="Cycle,A1,A2"></textarea>
    <div class="row"><input id="curveFile" type="file" accept=".csv,.txt,.tsv"><label>阈值<input type="number" id="stThreshold" value="200"></label>
    <button id="stDemo">模拟曲线</button><button class="primary" id="stDraw">查看曲线</button></div><div id="stPlot"></div></section>`);
  const invalidate=()=>{status.value='';$('stQc').replaceChildren()};
  for(const id of ids.split(' ').slice(0,6))$(id).addEventListener('input',()=>{
    BQ.invalidatePlate();invalidate();$('stStat').replaceChildren();$('stPlateView').replaceChildren();$('stStatus').textContent='参数已修改，请重新生成板位';
  });
  $('stRaw').oninput=invalidate;
  for(const [input,area] of [['stImport','stRaw'],['curveFile','stCurve']])$(input).onchange=async e=>{
    const file=e.target.files[0];if(!file)return;
    $(area).value=await file.text();$(area).dispatchEvent(new Event('input'));e.target.value='';
  };
  function convert(){
    invalidate();
    const rows=S.matrix($('stRaw').value);
    const index=rows.findIndex(r=>r.some(x=>/^(c[tq]|c[tq] value)$/i.test(x)));
    const h=index<0?[]:rows.splice(0,index+1).at(-1);
    const col=re=>h.findIndex(x=>re.test(x));
    const well=col(/^(well|well position|孔位)$/i),ct=col(/^(c[tq]|c[tq] value)$/i),sample=col(/^(sample|sample name|样本名?)$/i),gene=col(/^(target|target name|gene|基因)$/i);
    const needsMap=index<0?rows[0]?.length===2:sample<0||gene<0;
    if(needsMap&&!BQ.plate())BQ.stRun();
    const map=new Map((BQ.plate()?.wells||[]).map(w=>[w.pos,w]));
    const seen=new Set(),readings=[],warnings=[];
    for(const [i,r] of rows.entries()){
      const pos=(r[index<0&&needsMap?0:well]||'').toUpperCase().replace(/^([A-P])0+(\d)/,'$1$2');
      const w=map.get(pos);
      if(pos&&seen.has(pos))throw Error('重复孔位 '+pos+'，请先按通道拆分');
      if(pos)seen.add(pos);
      const name=needsMap?w?.sample:r[index<0?0:sample],target=needsMap?w?.gene:r[index<0?1:gene],v=r[index<0?r.length-1:ct];
      if(!name||!target)throw Error('第 '+(i+1)+' 行没有匹配的样本或基因，请检查表头与孔位');
      if(/^(ntc|no template control)$/i.test(name)){if(Number.isFinite(S.parseSci(v)))warnings.push((pos||target)+' NTC 有读数');continue}
      if(!v||/^(undetermined|n\/a|na|no ct)$/i.test(v)){warnings.push((pos||name)+' 缺少 Ct，已排除');continue}
      readings.push({name,target,ct:S.positive(v,name+' Ct')});
    }
    if(!readings.length)throw Error('没有可分析的 Ct 记录');
    const qc=S.groupBy(readings,r=>JSON.stringify([r.name,r.target])).map(({items})=>{
      const {name,target}=items[0],stats=S.summarize(items.map(r=>r.ct));
      return [name,target,stats.n,stats.mean,stats.sd];
    });
    status.value=[['样本','基因','孔数','平均 Ct','SD'],...qc].map(r=>r.join('\t')).join('\n');
    $('stQc').innerHTML='<p class="warn">'+esc(warnings.join(' · '))+'</p><p class="sub">每个样本 ID 对应一个生物学样本。请核对下表组名，技术孔不会增加生物学 n。</p>';
    const guides=new Map();
    S.unique(readings.map(r=>r.name)).forEach(name=>{
      const label=document.createElement('label'),input=document.createElement('input');
      label.textContent=name+' → ';input.type='text';input.value=name;label.append(input);$('stQc').append(label);guides.set(name,input);
    });
    BQ.sendCt=()=>{
      const data=readings.map(r=>[guides.get(r.name).value.trim(),r.name,r.target,String(r.ct)]);
      if(data.some(r=>!r[0]))throw Error('请补全组名');
      if(confirm('将替换相对定量的输入表，继续？'))BQ.toRelative(data);
    };
    button($('stQc'),'导出 QC CSV',()=>csv('Ct_QC',[['Sample','Gene','n','Ct','SD'],...qc]));
  }
  $('stConvert').onclick=guard(convert);
  $('stSend').onclick=guard(()=>{if(!status.value)convert();BQ.sendCt()});
  $('stDemo').onclick=()=>{
    $('stCurve').value=['Cycle,Demo A,Demo B,Demo C',...Array.from({length:40},(_,i)=>[i+1,...[17,22,28].map(k=>(10+700/(1+Math.exp((k-i)*.73))).toFixed(2))].join(','))].join('\n');
    $('stDraw').click();
  };
  function draw(){
    const rows=S.matrix($('stCurve').value),start=rows.findIndex(r=>/^(cycle|循环)$/i.test(r[0]));
    if(start<0)throw Error('首行需包含 Cycle 列标题');
    const h=rows.splice(0,start+1).at(-1),level=S.parseSci($('stThreshold').value);
    if(!Number.isFinite(level)||rows.length<2||h.length<2||rows.some(r=>r.length!==h.length))throw Error('请检查阈值与曲线表格的行列');
    const lines=h.slice(1).map((name,i)=>{
      const pts=rows.map(r=>({x:S.parseSci(r[0]),y:S.parseSci(r[i+1])}));
      if(pts.some((p,j)=>!Number.isFinite(p.x+p.y)||j&&p.x<=pts[j-1].x))throw Error('循环数必须递增，荧光值必须为数值');
      const j=pts.findIndex((p,j)=>j&&p.y>=level&&pts[j-1].y<level),a=pts[j-1],b=pts[j];
      return {name,pts,cross:j<1?null:a.x+(b.x-a.x)*(level-a.y)/(b.y-a.y)};
    });
    const plot=$('stPlot'),x=lines[0].pts;
    const svg=BQ.curves([...lines,{pts:[x[0],x.at(-1)].map(p=>({x:p.x,y:level})),color:'#92a0af'}],{title:'荧光随循环变化',xlabel:'Cycle',ylabel:'RFU'});
    plot.innerHTML=svg+table(['孔位','首次越过阈值'],lines.map((l,i)=>['<span style="color:'+['#265fc6','#049b88','#db9132','#8561c3','#bc3155','#359ab9'][i%6]+'">● </span>'+esc(l.name),fmt(l.cross)]));
    BQ.actions(plot,'curves',svg);button(plot,'CSV',()=>csv('curves',[['Well','Crossing'],...lines.map(l=>[l.name,l.cross])]));
  }
  for(const id of ['stThreshold','stCurve'])$(id).oninput=()=>$('stPlot').replaceChildren();
  $('stDraw').onclick=guard(draw);
  adapters.studio={save:()=>({values:inputs(ids),qc:!!status.value,plate:!!BQ.plate(),chart:!!$('stPlot').firstChild,groups:[...$('stQc').querySelectorAll('input')].map(x=>x.value)}),
    load:d=>{restore(ids,d.values);$('stGenes').dispatchEvent(new Event('input'));$('stPlot').replaceChildren();if(d.plate)BQ.stRun();if(d.qc){convert();$('stQc').querySelectorAll('input').forEach((x,i)=>x.value=d.groups[i])}if(d.chart)draw()}};

  const vessels=['6 cm 皿','3 cm 皿','6 孔板','12 孔板','24 孔板','96 孔板','384 孔板'];
  const now=new Date();
  $('suitePlan').innerHTML=`<div class="pageTitle"><h2>孔板日程</h2><p>按器皿记录使用数量和自定时间点，生成离线日程表。</p></div>
    <div class="grid"><section class="card"><h2>使用记录</h2>
    <div class="row"><label>开始时间 <input type="datetime-local" id="planStart"></label>
    <label>间隔小时（以逗号分隔） <input type="text" id="planTimes" value="0, 24, 48" style="width:135px"></label></div>
    ${table(['规格','数量（皿或孔）','备注'],vessels.map((v,i)=>[v,`<button data-step="-1">−</button> <input type="number" min="0" value="0" id="count${i}"> <button data-step="1">＋</button>`,`<input type="text" id="label${i}">`]))}
    <div class="row"><button class="primary" id="planRun">生成日程</button></div><div id="planResult"></div></section>
    <aside class="card"><h2>记录说明</h2><p class="sub">按本机时区显示日期。时间点均相对于开始时间，可跨天。只记录你指定的时间与数量。</p></aside></div>`;
  $('planStart').value=new Date(+now-now.getTimezoneOffset()*60000).toISOString().slice(0,16);
  const planIds='planStart planTimes '+vessels.map((_,i)=>'count'+i+' label'+i).join(' ');
  const reset=()=>$('planResult').replaceChildren();
  $('suitePlan').oninput=reset;
  $('suitePlan').querySelectorAll('[data-step]').forEach(b=>b.onclick=()=>{b.parentElement.querySelector('input').stepUp(+b.dataset.step);reset()});
  function plan(){
    const date=new Date($('planStart').value),rows=[];
    for(const t of S.unique($('planTimes').value.split(/[,，]/).map(S.parseSci)).sort((a,b)=>a-b)){
      const time=new Date(+date+t*3600000);
      if(t<0||isNaN(+time))throw Error('请检查时间');
      vessels.forEach((name,i)=>{
        const c=Number($('count'+i).value);if(!Number.isInteger(c)||c<0)throw Error('数量应为非负整数');
        if(c)rows.push([time.toLocaleString('zh-CN',{hour12:false}),t,name,c,$('label'+i).value]);
      });
    }
    if(!rows.length)throw Error('请填入使用数量');
    const head=['本地时间','小时','器皿','数量','备注'];
    $('planResult').innerHTML=table(head,rows.map(r=>r.map(esc)));
    button($('planResult'),'导出 CSV',()=>csv('schedule',[head,...rows]));
  }
  $('planRun').onclick=guard(plan);
  adapters.plan={save:()=>({values:inputs(planIds),done:!!$('planResult').firstChild}),load:d=>{restore(planIds,d.values);reset();if(d.done)plan()}};
})();
