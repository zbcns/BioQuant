(() => {
  const {adapters,esc,button,download}=BQ;
  const nav=document.querySelector('.tabs');
  const paths={
    home:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
    library:'M2 6a2 2 0 0 1 2-2h6l3 3h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2z M2 10h20',
    rel:'M4 20V12H8V20 M11 20V4H15V20 M18 20V8H22V20 M2 20H23',
    abs:'M3 3v18h18 M7 6l12 10 M10 12h.1 M17 10h.1 M6 10h.1 M13 9h.1 M17 17h.1',
    studio:'M2 19h20 M2 16c10 0 7-11 14-11h6 M2 16c16 0 11-7 20-7',
    wb:'M3 5h18v14H3z M6 9h2 M11 9h2 M16 9h2 M6 14h2 M11 14h2 M16 14h2',
    tgt:'M3 12h18 M12 3v18 M5 12a7 7 0 1 0 14 0a7 7 0 1 0-14 0',
    profile:'M2 13h5l3-9 4 16 3-10 2 3h3',
    merged:'M3 12a6 6 0 1 0 12 0a6 6 0 1 0-12 0 M9 12a6 6 0 1 0 12 0a6 6 0 1 0-12 0',
    layout:'M3 4h18v16H3z M3 10h18 M11 10v10',
    plot:'M3 3v18h18 M7 16l4-5 4 2 6-8',
    plan:'M3 6h18v15H3z M7 3v6 M17 3v6 M3 11h18 M7 15h2 M12 15h2 M17 15h1'
  };
  const icon=k=>`<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[k]}"/></svg>`;
  const tabs={home:'suiteHome',library:'suiteLibrary',rel:'btnModeQpcr',abs:'suiteAbs',studio:'suiteStudio',wb:'btnModeCtrl',tgt:'btnModeTgt',
    profile:'btnModeIF',merged:'',layout:'suiteLayout',plot:'',plan:'suitePlan'};
  const names={home:'工作台',library:'本地项目',rel:'相对定量',abs:'绝对定量',studio:'Studio',wb:'内参图',tgt:'目标蛋白',profile:'荧光共定位',merged:'合并图定量',layout:'图片排版',plot:'数据作图',plan:'孔板日程'};
  const sections={rel:'qPCR 分析',wb:'WB 灰度分析',profile:'免疫荧光',layout:'通用工具'};
  const tabNodes={};
  const keyOf=k=>k==='tgt'?'wb':k;
  const title=k=>({rel:'qPCR 相对定量',abs:'qPCR 绝对定量',studio:'qPCR Studio',wb:'WB 灰度分析',tgt:'WB 目标蛋白',profile:'免疫荧光共定位',merged:'IF 合并图定量'}[k]||names[k]);
  const go=k=>tabNodes[k].click();
  let current,records=[],trash=false,folder='',metadata=new Map();
  const today=()=>new Date().toLocaleDateString('sv-SE');
  const date=t=>new Date(t).toLocaleString('sv-SE').slice(0,16);
  const makeId=()=>crypto.randomUUID();
  const busy=fn=>async(...args)=>{try{await fn(...args)}catch(e){alert(e.message||String(e))}};
  function navigate(k){
    current=keyOf(k);$('saveBar').hidden=!adapters[current];
    const project=metadata.get(current);
    $('crumb').textContent=title(k)+(project?'  /  '+project.name:'');
    if(k==='home'||k==='library')refresh();
  }
  const native=[...nav.children].filter(b=>!b.dataset.suiteTab&&!b.id);
  for(const [k,id] of Object.entries(tabs)){
    const node=nav.querySelector('[data-suite-tab="'+id+'"]')||$(id)||(k==='merged'?native[0]:native[1]);
    if(sections[k])nav.insertAdjacentHTML('beforeend','<span class="navLabel">'+sections[k]+'</span>');
    if(k==='merged')node.setAttribute('aria-label','⑤ IF 合并图定量');
    node.innerHTML=icon(k)+'<span>'+names[k]+'</span>';node.dataset.nav=k;
    nav.append(node);tabNodes[k]=node;
    if(!node.dataset.suiteTab)node.addEventListener('click',()=>navigate(k));
  }
  nav.insertAdjacentHTML('beforeend','<div class="version"><i></i> 离线免费版 <b>v0.6.0</b></div>');
  document.addEventListener('desk:navigate',e=>navigate(Object.keys(tabs).find(k=>tabs[k]===e.detail)));
  $('brand').onclick=()=>go('home');
  const cards=[
    ['rel','qPCR 定量','分析表达量与标准曲线，检查技术重复。',['rel','abs','studio']],
    ['wb','WB 灰度分析','识别条带，复用 ROI，按对照组归一化。',['wb','tgt','layout']],
    ['merged','免疫荧光','对比沿线强度，统计区域面积与信号。',['profile','merged']],
    ['plot','图表与记录','整理多组数据，输出矢量图，安排时间点。',['plot','plan']]
  ];
  const art={
    rel:'<path d="M2 52C40 52 27 9 67 9H91 M2 52C56 52 41 20 78 20H91 M2 52C72 51 54 31 91 31" fill="none" stroke="currentColor" stroke-width="2.5"/><path d="M2 38H92" stroke="currentColor" stroke-dasharray="3 4"/>',
    wb:Array.from({length:12},(_,i)=>`<rect x="${4+(i%6)*15}" y="${13+Math.floor(i/6)*21}" width="11" height="${6+i%4}" fill="currentColor" opacity="${.35+(i*3%7)/11}" rx="2"/>`).join(''),
    merged:'<g fill="currentColor" fill-opacity=".13" stroke="currentColor" stroke-width="2"><circle cx="36" cy="30" r="23"/><circle cx="58" cy="30" r="23"/></g><circle cx="47" cy="30" r="6" fill="currentColor"/>',
    plot:[21,34,25,45,37].map((v,i)=>`<rect x="${7+i*17}" y="${54-v}" width="11" height="${v}" fill="currentColor" rx="2" opacity="${.45+i/8}"/>`).join('')
  };
  $('suiteHome').innerHTML=`<div class="dashboard">
    <main><div class="hero"><div><h2>科研工作台</h2><p>从图像和数据开始分析，或继续本地项目。</p></div>
      <button class="primary" id="newHome">＋ 新建项目</button></div>
    <h3 class="sectionTitle">分析工具</h3><div class="tools">${cards.map(([k,t,desc,links])=>`<article class="tool ${k}">
      <svg class="art" viewBox="0 0 96 60">${art[k]}</svg>
      <div class="toolIcon">${icon(k)}</div><h3>${t}</h3><p>${desc}</p>
      <div>${links.map(x=>`<button data-go="${x}">${names[x]} <span>↗</span></button>`).join('')}</div>
    </article>`).join('')}</div>
    <div class="card history"><h2>最近项目 <button id="seeAll">查看全部 →</button></h2><div id="recent"></div></div></main>
    <aside>
    <div class="card tips"><h2>快速开始</h2><button data-go="studio">导入仪器 Ct 表 <span>→</span></button><button data-go="layout">拼排 WB / IF 图片 <span>→</span></button><button id="openHome">打开 JSON 项目 <span>→</span></button></div>
    <div class="card tips"><h2>本地项目</h2><p class="sub">所有工具均可离线使用。请手动保存项目，升级或换机前导出 JSON 备份。</p><button data-go="library">预览与备份 <span>→</span></button></div></aside></div>`;
  $('suiteHome').querySelectorAll('[data-go]').forEach(b=>b.onclick=()=>go(b.dataset.go));
  $('seeAll').onclick=()=>go('library');
  $('suiteLibrary').innerHTML=`<div class="pageTitle"><h2>本地项目</h2><p>管理已保存的项目，移入回收站后可随时恢复。</p></div>
    <div class="library"><aside class="card"><button id="newProject" class="primary full">＋ 新建项目</button>
      <div id="folders"></div><button class="full" id="addFolder">新建文件夹</button></aside>
    <div class="card"><div class="row"><input type="search" id="searchProjects" placeholder="搜索项目名、类型或日期"><span id="projectCount"></span></div>
    <div id="projectList"></div></div></div>`;
  document.body.insertAdjacentHTML('beforeend',`<dialog id="projectDialog"><form method="dialog"><h2 id="dialogLabel"></h2>
    <div class="formRows"><label>名称<input id="projectName" type="text" required maxlength="80" autocomplete="off"></label>
    <label id="projectKindLabel">类型<select id="projectKind">${Object.keys(adapters).map(k=>'<option value="'+k+'">'+title(k)+'</option>').join('')}</select></label>
    <label id="projectFolderLabel">文件夹<select id="projectFolder"></select></label><label id="copyLabel"><input type="checkbox" id="saveCopy">保存为副本</label></div>
    <div class="row"><button type="button" id="cancelDialog">取消</button><button type="submit" class="primary" id="okDialog">确定</button></div></form></dialog><div id="toast" role="status" hidden></div>`);
  let timer;
  function toast(msg){clearTimeout(timer);$('toast').textContent=msg;$('toast').hidden=false;timer=setTimeout(()=>$('toast').hidden=true,2600)}
  const db=new Promise((resolve,reject)=>{
    const r=indexedDB.open('BioQuant-Projects',1);
    r.onupgradeneeded=()=>{for(const n of ['index','data','folders'])r.result.createObjectStore(n)};
    r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);
  });
  async function tx(stores,write,fn){
    const conn=await db;
    return new Promise((resolve,reject)=>{
      const tr=conn.transaction(stores,write?'readwrite':'readonly');
      const res=fn(name=>tr.objectStore(name));
      tr.oncomplete=()=>resolve(res?.result);tr.onabort=()=>reject(tr.error);tr.onerror=()=>reject(tr.error);
    });
  }
  const get=id=>tx('data',false,s=>s('data').get(id));
  const preview=document.createElement('dialog');
  preview.id='projectPreview';
  preview.setAttribute('aria-labelledby','previewName');
  preview.innerHTML=`<h2 id="previewName"></h2><p id="previewMeta"></p>
    <p>只读预览仅展示部分已保存的记录。导出的 JSON 包含完整项目。</p>
    <pre id="previewData"></pre><div class="row"><button id="previewClose">关闭</button>
    <button id="previewExport" class="primary">导出完整 JSON</button></div>`;
  document.body.append(preview);
  $('previewClose').onclick=()=>preview.close();
  preview.onclose=()=>{$('previewData').textContent='';$('previewExport').onclick=null};
  async function previewRecord(p){
    const data=await get(p.id);
    if(!data)throw Error('项目数据不存在');
    let budget=160;
    function sample(v,depth=0){
      if(--budget<0||depth>6)return '…';
      if(typeof v==='string'&&v.length>500)return v.slice(0,80)+'…';
      if(ArrayBuffer.isView(v)||v instanceof ArrayBuffer)return '['+v.byteLength+' 字节]';
      if(Array.isArray(v))return v.slice(0,12).map(x=>sample(x,depth+1)).concat(v.length>12?['…']:[]);
      if(v&&typeof v==='object'){
        const keys=Object.keys(v);
        return Object.fromEntries(keys.slice(0,30).map(k=>[k.slice(0,100),sample(v[k],depth+1)]));
      }
      return v;
    }
    $('previewName').textContent=p.name;
    $('previewMeta').textContent=title(p.kind)+' · '+date(p.time)+' · 只读预览';
    $('previewData').textContent=JSON.stringify(sample(data),null,2);
    $('previewExport').onclick=busy(()=>exportFile(p,data));
    preview.showModal();
  }
  let folders=[];
  const refresh=busy(async()=>{
    [records,folders]=await Promise.all(['index','folders'].map(key=>tx(key,false,s=>s(key).getAll())));
    records.sort((a,b)=>b.time-a.time);
    const recent=$('recent');recent.replaceChildren();
    for(const p of records.filter(p=>!p.trash).slice(0,4)){
      const el=button(recent,'',busy(()=>openRecord(p)));
      el.innerHTML=`<strong>${esc(p.name)}</strong><small>${title(p.kind)} · ${date(p.time).slice(5)}</small>`;
    }
    if(!recent.firstChild)recent.innerHTML='<div class="empty">'+icon('library')+'<b>暂无项目</b>保存后会显示在这里</div>';
    render();
  });
  async function update(p,data,remove=false){
    await tx(['index','data'],true,s=>{
      if(remove){s('index').delete(p.id);s('data').delete(p.id)}
      else{s('index').put(p,p.id);if(data!==undefined)s('data').put(data,p.id)}
    });
    if(metadata.get(p.kind)?.id===p.id){
      if(p.trash||remove)metadata.delete(p.kind);else metadata.set(p.kind,p);
    }
    await refresh();
  }
  function render(){
    const host=$('folders');host.replaceChildren();
    for(const [id,name] of [['','全部项目'],['-','未分类'],...folders.map(f=>[f.id,f.name]),['trash','回收站']]){
      const b=button(host,name,()=>{folder=id;trash=id==='trash';render()});
      b.classList.toggle('selected',folder===id);
    }
    const active=folders.find(f=>f.id===folder);
    if(active){
      button(host,'重命名文件夹',()=>dialog('folder',active));
      button(host,'删除文件夹',busy(async()=>{
        if(!confirm('删除此文件夹？其中项目将移至未分类。'))return;
        await tx(['folders','index'],true,s=>{
          s('folders').delete(active.id);
          for(const p of records.filter(p=>p.folder===folder)){p.folder='-';s('index').put(p,p.id)}
        });
        folder='';await refresh();
      }));
    }
    const list=$('projectList');list.replaceChildren();
    const q=$('searchProjects').value.trim().toLowerCase();
    const items=records.filter(p=>!!p.trash===trash&&(trash||!folder||p.folder===folder)&&(p.name+' '+title(p.kind)+' '+date(p.time)).toLowerCase().includes(q));
    $('projectCount').textContent=items.length+' 个项目';
    if(!items.length)list.innerHTML='<div class="empty">这里还没有匹配的项目</div>';
    for(const p of items){
      const row=document.createElement('section');row.className='projectRow';list.append(row);
      row.innerHTML=`<div><strong>${esc(p.name)}</strong><small>${title(p.kind)} · ${esc(folders.find(f=>f.id===p.folder)?.name||'未分类')} · ${date(p.time)}</small></div>`;
      if(!trash){
        button(row,'打开项目',busy(()=>openRecord(p))).className='primary';
        button(row,'只读预览',busy(()=>previewRecord(p)));
        button(row,'重命名 / 移动',()=>dialog('rename',p));
        button(row,'导出',busy(async()=>exportFile(p,await get(p.id))));
      }
      button(row,trash?'恢复':'移入回收站',busy(()=>update({...p,trash:!p.trash})));
      if(trash)button(row,'永久删除',busy(async()=>{if(confirm('永久删除「'+p.name+'」？此操作无法撤销。'))await update(p,null,true)}));
    }
  }
  const initial=new Map();
  for(const [k,a] of Object.entries(adapters))if(!['wb','merged','profile'].includes(k))initial.set(k,structuredClone(a.save()));
  async function openRecord(p,data,external=false){
    if(!Object.hasOwn(adapters,p.kind)||!adapters[p.kind])throw Error('项目类型不支持');
    if(p.kind!=='merged'&&!confirm('打开「'+p.name+'」会替换同一工具内的当前内容。继续？'))return;
    go(p.kind);
    if(await adapters[p.kind].load(data??await get(p.id))===false)return;
    metadata.set(p.kind,external?{...p,id:null,folder:'-'}:p);
    navigate(p.kind);toast('已打开 '+p.name);
  }
  function exportFile(p,data){
    if(!data)throw Error('项目数据不存在');
    download(p.name.replace(/[\\/:*?"<>|]/g,'_')+'.json',JSON.stringify({format:'BioQuant-Desk',version:1,name:p.name,kind:p.kind,data}),'application/json');
  }
  const dlg=$('projectDialog');
  function dialog(action,record={}){
    const isFolder=action==='folder',create=action==='create';
    $('dialogLabel').textContent=isFolder?'文件夹名称':create?'新建项目':action==='save'?'保存项目':'编辑项目';
    $('projectKindLabel').hidden=!create;$('projectFolderLabel').hidden=isFolder;
    $('copyLabel').hidden=action!=='save'||!record.id;$('saveCopy').checked=false;
    $('projectKind').value=record.kind||'rel';
    $('projectName').value=record.name||(isFolder?'':title($('projectKind').value)+'_'+today());
    $('projectKind').onchange=()=>{$('projectName').value=title($('projectKind').value)+'_'+today()};
    $('projectFolder').replaceChildren(new Option('未分类','-'),...folders.map(f=>new Option(f.name,f.id)));
    $('projectFolder').value=record.folder||folder||'-';if(!$('projectFolder').value)$('projectFolder').value='-';
    dlg.querySelector('form').onsubmit=busy(async e=>{
      e.preventDefault();
      const name=$('projectName').value.trim(),kind=record.kind||$('projectKind').value;
      if(!name)throw Error('请填写名称');
      const id=record.id&&!$('saveCopy').checked?record.id:makeId();
      const p={name,id,kind,folder:$('projectFolder').value,time:Date.now(),trash:false};
      if(isFolder){
        if(folders.some(f=>f.name===name&&f.id!==id))throw Error('文件夹已存在');
        await tx('folders',true,s=>s('folders').put({name,id},id));folder=id;trash=false;await refresh();
      }else if(create){
        if(!confirm('开始新项目会清空同一工具中的当前内容。继续？'))return;
        go(kind);
        const activeView=document.querySelector('body>.suite-panel:not([style*="display: none"])');
        if(activeView)activeView.scrollTop=0;
        if(initial.has(kind))await adapters[kind].load(structuredClone(initial.get(kind)));
        else adapters[kind].clear();
        metadata.set(kind,{...p,id:null});navigate(kind);toast('已新建，请在录入后保存项目');
      }else if(action==='save'){
        const data=adapters[kind].save();
        await update(p,data);metadata.set(kind,p);navigate(kind);toast('已保存到本地项目');
      }else await update(p);
      dlg.close();
    });
    dlg.showModal();$('projectName').select();
  }
  $('cancelDialog').onclick=()=>dlg.close();
  $('searchProjects').oninput=render;
  $('newProject').onclick=$('newHome').onclick=()=>dialog('create');
  $('addFolder').onclick=()=>dialog('folder');
  $('saveLocal').onclick=()=>dialog('save',metadata.get(current)||{kind:current});
  $('exportProject').onclick=busy(()=>exportFile(metadata.get(current)||{kind:current,name:title(current)+'_'+today()},adapters[current].save()));
  $('importProject').onclick=$('openHome').onclick=()=>$('openJson').click();
  $('openJson').onchange=busy(async e=>{
    const file=e.target.files[0];e.target.value='';if(!file)return;
    const p=JSON.parse(await file.text());
    if(p.format==='BioQuant-IF')return openRecord({name:file.name,kind:'merged'},p,true);
    if(p.format!=='BioQuant-Desk'||p.version!==1||!p.data||typeof p.name!=='string')throw Error('不是可识别的 BioQuant 项目');
    await openRecord({name:p.name,kind:p.kind},p.data,true);
  });
  go('home');
})();
