(() => {
  const {guard,inputs,restore,button,adapters,download,esc}=BQ;
  const values=cls=>[...document.querySelectorAll(cls)].map(el=>el.value);
  const fill=(cls,list)=>document.querySelectorAll(cls).forEach((el,i)=>{if(list[i]!=null)el.value=list[i]});
  function image(src){
    if(!/^data:image\/(png|jpeg|bmp|webp|gif);base64,/i.test(src))throw Error('项目图片格式不支持');
    const img=new Image();img.src=src;return img.decode().then(()=>img);
  }
  function encode(img,x=0,y=0,w=img.width,h=img.height){
    const c=document.createElement('canvas');c.width=w;c.height=h;
    c.getContext('2d').drawImage(img,x,y,w,h,0,0,w,h);
    return c.toDataURL('image/png');
  }
  function invalidateGroup(){
    groupStats=null;$('groupResult').textContent='尚未计算。';drawGroupChart();
  }
  function invalidateWB(){
    invalidateGroup();tgtAreas=[];
    if(mode==='ctrl'){
      ctrlAreas=[];ctrlFactor=[];loadOrig=[];loadAdj=[];$('loadResult').textContent='尚未计算。';
    }
    chart.width=chart.width;$('resultBox').textContent='选区或图片已变更，请重新计算。';
  }
  BQ.invalidateWB=invalidateWB;
  for(const id of ['btnAlign','btnClear','btnCompute'])$(id).addEventListener('click',invalidateWB,true);
  for(const id of ['pitch','bgRadius','refLane','laneCount'])$(id).addEventListener('input',invalidateWB);
  for(const id of ['groupInputs','baseGroup'])$(id).addEventListener('input',invalidateGroup);
  $('btnGrpAB').addEventListener('click',invalidateGroup);
  main.addEventListener('pointerup',()=>{if(drawing||draggingBox>=0)invalidateWB()},true);
  main.addEventListener('dblclick',invalidateWB);
  $('btnDraw').parentElement.insertAdjacentHTML('afterend',`<div class="row">
    <label>统一 ROI 宽 <input type="number" min="1" id="roiWidth" placeholder="px"></label>
    <label>高 <input type="number" min="1" id="roiHeight" placeholder="px"></label>
    <button id="resizeAll">应用尺寸</button><button id="copyAll">从另一张图复制 ROI</button>
    <button id="wbLayout">送到排版</button></div>`);
  $('resizeAll').onclick=guard(()=>{
    const w=+$('roiWidth').value,h=+$('roiHeight').value;
    if(!boxes.length||![w,h].every(v=>Number.isInteger(v)&&v>0)||w>imgW||h>imgH)throw Error('请先框选并填写有效的像素尺寸');
    boxes=boxes.map(b=>({x:clamp(Math.round(b.x+(b.w-w)/2),0,imgW-w),y:clamp(Math.round(b.y+(b.h-h)/2),0,imgH-h),w,h}));
    invalidateWB();computeSignal();redrawMain();drawProfile();
  });
  $('copyAll').onclick=guard(()=>{
    const source=S[mode==='ctrl'?'tgt':'ctrl'];
    if(!imgEl||!source.boxes?.length)throw Error('需先在另一张图上框选，并导入本图');
    if(source.imgW!==imgW||source.imgH!==imgH)throw Error('图像尺寸不同，无法直接复制 ROI');
    boxes=structuredClone(source.boxes);$('laneCount').value=boxes.length;
    invalidateWB();computeSignal();redrawMain();drawProfile();
  });
  function prism(grouped){
    let title,groups;
    if(grouped){
      if(!groupStats)throw Error('请先完成分组归一化');
      title='Normalized WB';
      groups=groupStats.stats.map(s=>({name:s.g,values:groupStats.norm.filter((_,i)=>groupStats.grps[i]===s.g)}));
    }else{
      if(!ctrlAreas.length||mode==='tgt'&&!tgtAreas.length)throw Error('请先计算');
      title=mode==='ctrl'?'Loading factors':'Target / Reference';
      groups=(mode==='ctrl'?ctrlFactor:tgtAreas.map((v,i)=>v/ctrlAreas[i])).map((v,i)=>({name:'Lane '+(i+1),values:[v]}));
    }
    return {title,groups};
  }
  for(const [id,group] of [['btnExport',false],['btnGroupExport',true]]){
    const holder=$(id).parentElement;
    button(holder,'Prism .pzfx',()=>download('WB.pzfx',BioQuantSuite.pzfx([prism(group)]),'application/xml'));
    button(holder,'复制 Prism 数据',()=>BQ.prismDialog(BioQuantSuite.prismColumn(prism(group).groups),'WB',prism(group).title));
    BQ.templateButton(holder,'WB',()=>[prism(group)]);
    button(holder,'导出 SVG',()=>{
      const {groups,title}=prism(group);
      download('WB.svg',BQ.bars(groups.map(g=>({...g,...BioQuantSuite.summarize(g.values)})),{title,ylabel:title}),'image/svg+xml');
    });
  }
  // Both WB tabs share one project. Store pixels and ROI geometry, then recompute on load.
  adapters.wb={
    clear(){
      mode='ctrl';S.ctrl={};S.tgt={};loadState();invalidateWB();$('fileInput').value='';
      $('loadInputs').replaceChildren();$('groupInputs').replaceChildren();$('btnModeCtrl').click();
    },
    save:()=>{
      if(mode==='ctrl'||mode==='tgt')saveState();
      const states={};
      for(const m of ['ctrl','tgt']){
        const {imgEl,boxes,bgRadius,laneCount,pitch,refLane}=S[m];
        if(imgEl)states[m]={src:encode(imgEl),boxes,bgRadius,laneCount,pitch,refLane};
      }
      if(!Object.keys(states).length)throw Error('请先导入图片');
      return {states,mode,ctrl:!!ctrlAreas.length,tgt:!!tgtAreas.length,names:values('.gname'),groups:values('.ggrp'),base:$('baseGroup').value,
        normalized:!!groupStats,loads:values('.ld'),adjusted:!!loadAdj.length};
    },
    async load(d){
      const states={ctrl:{},tgt:{}};
      for(const m of ['ctrl','tgt']){
        const s=d.states[m];if(!s)continue;
        const im=await image(s.src);
        if(!Array.isArray(s.boxes)||s.boxes.length>384||s.boxes.some(b=>![b.x,b.y,b.w,b.h].every(Number.isInteger)||b.w<1||b.h<1))throw Error('项目 ROI 损坏');
        states[m]={imgEl:im,imgW:im.width,imgH:im.height,boxes:s.boxes,bgRadius:s.bgRadius,laneCount:s.laneCount,pitch:s.pitch,refLane:s.refLane};
      }
      if(!states.ctrl.imgEl&&!states.tgt.imgEl)throw Error('未找到 WB 图片');
      mode='ctrl';invalidateWB();$('groupInputs').replaceChildren();$('loadInputs').replaceChildren();
      Object.assign(S,states);
      for(const m of ['ctrl','tgt']){
        mode=m;loadState();applyModeUI();
        if(imgEl){buildImage();fitCanvas();if(d[m]&&boxes.length)doCompute();saveState()}
        if(m==='ctrl'){fill('.ld',d.loads);if(d.adjusted&&ctrlAreas.length)calcLoad()}
        else if(tgtAreas.length){
          fill('.gname',d.names);fill('.ggrp',d.groups);refreshBaseGroupOptions();$('baseGroup').value=d.base;
          if(d.normalized)calcGroup();
        }
      }
      $(d.mode==='tgt'?'btnModeTgt':'btnModeCtrl').click();
    }
  };
  const lyIds='lyCols lyW lyH lyGap lyLabels lyScale lyFit lyColor lyTop lyFont lyBorder';
  $('lyFiles').accept='image/png,image/jpeg,image/webp,image/bmp,.tiff,.tif';
  $('lyLabels').insertAdjacentHTML('afterend',`<div class="row">
    <label>顶栏标注 <input type="text" id="lyTop" style="width:210px" placeholder="按列填写，逗号分隔"></label>
    <label>字号 <input type="number" min="8" max="20" id="lyFont" value="13"></label>
    <label><input type="checkbox" checked id="lyBorder">图框</label></div>
    <div class="row"><select id="lyFit"><option value="contain">完整显示</option><option value="cover">居中裁切</option></select>
    <select id="lyColor"><option value="white">白色背景</option><option value="clear">透明背景</option></select>
    <select id="lyScale"><option value="2">2× PNG</option><option value="1">1× PNG</option><option value="3">3× PNG</option><option value="4">4× PNG</option></select></div><div id="lyList"></div>`);
  function list(){
    const host=$('lyList');host.replaceChildren();
    BQ.layout().forEach((it,i)=>{
      const row=document.createElement('div');row.className='row';row.textContent=it.name;
      for(const [label,delta] of [['↑',-1],['↓',1],['移除',0]])button(row,label,()=>{
        const a=BQ.layout().slice(),j=i+delta;
        if(j<0||j>=a.length)return;
        const labels=$('lyLabels').value.split('\n');
        if(delta){[a[j],a[i]]=[a[i],a[j]];[labels[j],labels[i]]=[labels[i],labels[j]]}
        else{a.splice(i,1);labels.splice(i,1)}
        $('lyLabels').value=labels.join('\n');BQ.setLayout(a);
      });
      host.append(row);
    });
  }
  BQ.listImages=list;
  const toItem=async(name,src)=>({name,img:await image(src)});
  $('lyFiles').onchange=async e=>{
    try{
      const imgs=await Promise.all([...e.target.files].map(async file=>{
        if(/\.tiff?$/i.test(file.name)){
          const {w,h,rgba}=await BioQuantImport.readMerged(file),c=document.createElement('canvas');
          c.width=w;c.height=h;c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(rgba),w,h),0,0);
          return toItem(file.name,c.toDataURL());
        }
        const base=await createImageBitmap(file);return toItem(file.name,encode(base));
      }));
      $('lyLabels').value=imgs.map(it=>it.name).join('\n');BQ.setLayout(imgs);
    }catch(err){alert('导入失败，'+err.message)}finally{e.target.value=''}
  };
  $('wbLayout').onclick=async()=>{
    try{
      saveState();const imgs=[];
      for(const m of ['tgt','ctrl']){
        const {imgEl,boxes}=S[m];if(!imgEl)continue;
        const top=boxes.length?Math.max(0,Math.min(...boxes.map(b=>b.y))-5):0;
        const end=boxes.length?Math.min(imgEl.height,Math.max(...boxes.map(b=>b.y+b.h))+5):imgEl.height;
        imgs.push(await toItem(m==='tgt'?'Target':'Reference',encode(imgEl,0,top,imgEl.width,end-top)));
      }
      if(!imgs.length)throw Error('请先导入 WB 图片');
      if(BQ.layout().length&&!confirm('替换当前排版中的素材？'))return;
      $('lyCols').value=1;$('lyW').value=650;$('lyH').value=Math.max(40,...imgs.map(it=>Math.round(it.img.height/it.img.width*650)));
      $('lyLabels').value=imgs.map(it=>it.name).join('\n');$('lyTop').value=values('.gname').join(',');$('lyFit').value='contain';
      BQ.activate('suiteLayout');BQ.setLayout(imgs);
    }catch(err){alert(err.message)}
  };
  adapters.layout={save:()=>({settings:inputs(lyIds),images:BQ.layout().map(it=>({name:it.name,src:encode(it.img)}))}),
    async load(d){const imgs=await Promise.all(d.images.map(it=>toItem(it.name,it.src)));restore(lyIds,d.settings);BQ.setLayout(imgs)}};
  adapters.merged=window.mergedProjects;
  adapters.profile=window.profileProjects;
  const plotIds=[...$('plotPreview').closest('.wrap').querySelectorAll('select[id],textarea[id],input[id]:not([type=file])')].map(el=>el.id).join(' ');
  adapters.plot={save:()=>inputs(plotIds),load:d=>{restore(plotIds,d);$('plotLayout').onchange();restore(plotIds,d);$('plotDraw').click()}};
})();
