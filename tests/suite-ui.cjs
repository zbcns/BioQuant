const {chromium}=require('playwright');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{
 const p=await browser.newPage({viewport:{width:1360,height:838},acceptDownloads:true});
 const errors=[],outgoing=[];
 p.on('request',r=>{if(/^(https?|wss?):/.test(r.url()))outgoing.push(r.url())});
 p.on('console',msg=>{if(msg.type()==='error'&&/Content Security Policy/i.test(msg.text()))errors.push(msg.text())});
 p.on('pageerror',e=>{errors.push(e.message);console.error(e.stack)});
 p.on('dialog',async d=>{if(d.type()!=='confirm'){errors.push(d.message());console.error(d.message())}await d.accept()});
 p.setDefaultTimeout(5500);
 const nav=k=>p.click('[data-nav='+k+']');
 const click=id=>p.click('#'+id);
 const download=async locator=>{
   const [d]=await Promise.all([p.waitForEvent('download'),locator.first().click()]);
   return fs.readFileSync(await d.path());
 };
 await p.goto(require('url').pathToFileURL(path.resolve('app/index.html')).href);
 await p.waitForSelector('#suiteHome');
 for(const k of ['home','rel','abs','studio','wb','tgt','profile','merged','layout','plan','plot','library','plot','home','tgt','home','tgt']){
   await nav(k);
   assert.equal(await p.locator('body>.suite-panel:visible,body>.wrap:visible,#quantWrap:visible').count(),1,k);
 }
 await nav('rel');await click('qpcrExample');await click('qpcrCalc');await click('relCompare');
 assert.equal(await p.locator('#qpcrResult svg').count(),2);
 const xml=(await download(p.locator('#relFiles .primary'))).toString();
 assert.equal(await p.evaluate(s=>new DOMParser().parseFromString(s,'application/xml').querySelectorAll('Table YColumn d').length,xml),18);
 const template=await p.evaluate(x=>{
   const tables=Array.from({length:2},()=>({groups:['A&B','B','C'].map((name,i)=>({name,values:[i+1,2]}))}));
   const t=BQ.fillTemplate(x.replace('</GraphPadPrismFile>','<TemplateMarker>abc</TemplateMarker></GraphPadPrismFile>'),tables);
   const doc=new DOMParser().parseFromString(t,'application/xml');
   let rejected=false;
   try{BQ.fillTemplate(x,[tables[0]])}catch{rejected=true}
   return [doc.querySelectorAll('YColumn d').length,doc.querySelector('YColumn Title').textContent,doc.querySelector('TemplateMarker').textContent,rejected];
 },xml);
 assert.deepEqual(template,[12,'A&B','abc',true]);
 const report=(await download(p.locator('#relFiles button').filter({hasText:'HTML'}))).toString();
 assert.match(report,/Gene A/);assert.match(report,/ΔCt/);
 const relCsv=(await download(p.locator('#qpcrCsv'))).toString();
 assert.equal(relCsv.split('\n').length,19);
 const json=await download(p.locator('#exportProject'));
 await click('saveLocal');await p.fill('#projectName','Test ∆∆Ct');await click('okDialog');await p.waitForSelector('#projectDialog',{state:'hidden'});
 await p.reload();await p.click('#recent button');await p.waitForSelector('#qpcrResult svg');
 assert.equal((await download(p.locator('#qpcrCsv'))).toString(),relCsv);
 const inProgress='Temporary unsaved changes';
 await p.fill('#qpcrPaste',inProgress);
 await nav('library');
 await p.getByRole('button',{name:'只读预览',exact:true}).click();
 await p.waitForSelector('#projectPreview[open]');
 assert.equal(await p.textContent('#previewName'),'Test ∆∆Ct');
 assert.match(await p.textContent('#previewMeta'),/只读预览/);
 assert.match(await p.textContent('#previewData'),/Gene A/);
 const backup=JSON.parse((await download(p.locator('#previewExport'))).toString().replace(/^\uFEFF/,''));
 const expected=JSON.parse(json.toString().replace(/^\uFEFF/,''));
 assert.deepEqual(backup.data,expected.data);
 assert.equal(backup.name,'Test ∆∆Ct');
 await click('previewClose');
 await nav('rel');assert.equal(await p.inputValue('#qpcrPaste'),inProgress);
 assert.deepEqual(outgoing,[]);
 await nav('library');await click('addFolder');await p.fill('#projectName','实验 A');await click('okDialog');
 const by=(el,t)=>p.locator(el+' button').filter({hasText:t}).first().click();
 await by('#folders','全部项目');await by('#projectList','重命名');await p.selectOption('#projectFolder',{label:'实验 A'});await click('okDialog');
 await by('#folders','实验 A');await by('#projectList','移入');await by('#folders','回收站');await by('#projectList','恢复');await by('#folders','实验 A');
 await p.waitForSelector('#projectList .projectRow');
 await p.setInputFiles('#openJson',{name:'project.json',mimeType:'application/json',buffer:json});
 await p.waitForSelector('#qpcrResult svg');
 await p.fill('#qpcrPaste','组名\t目的Ct\t内参Ct\nA\t25\t20\nB\t24\t20');await click('qpcrCalc');
 assert.match(await p.innerText('#qpcrResult'),/目的基因/);
 await nav('abs');await click('absDemo');await click('absRun');
 assert.equal(await p.locator('#absResult svg').count(),5);
 const absXml=(await download(p.locator('#absFiles .primary'))).toString();
 assert.equal(await p.evaluate(s=>new DOMParser().parseFromString(s,'application/xml').querySelectorAll('Table').length,absXml),4);
 assert.match((await download(p.locator('#absGraphs button').filter({hasText:'SVG'}))).toString(),/标准曲线/);
 assert.equal((await download(p.locator('#absGraphs button').filter({hasText:'PNG'}))).toString('ascii',1,4),'PNG');
 const round=k=>p.evaluate(async key=>{const a=BQ.adapters[key],d=JSON.stringify(a.save());await a.load(JSON.parse(d));return !!a.save()},k);
 await round('abs');
 console.log('PASS qPCR, project storage, reload, folder, trash, JSON, CSV, XML, SVG, PNG, HTML');
 await nav('studio');await p.selectOption('#stPlate','384');await click('stBuild');
 assert.equal(await p.locator('#stPlateView tbody tr').count(),16);
 await p.fill('#stRaw','Well,Target,Sample,Cq\nA01,GAPDH,Control,20\nA02,GAPDH,Control,22\nA03,Target,Control,23');
 await click('stConvert');await click('stDemo');await round('studio');await click('stSend');
 await click('qpcrCalc');assert.equal(await p.locator('#qpcrResult svg circle').count(),1);
 await nav('plan');await p.fill('#count1','2');await click('planRun');await round('plan');
 assert.equal(await p.locator('#planResult tbody tr').count(),3);
 await nav('wb');
 const png=Buffer.from(await p.evaluate(()=>{
  const c=document.createElement('canvas');c.width=450;c.height=160;
  const ctx=c.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,450,160);
  ctx.fillStyle='black';for(let i=0;i<6;i++)ctx.fillRect(17+i*70,61,32,16);
  return c.toDataURL().split(',')[1];
 }),'base64');
 const load=async()=>{
   await p.setInputFiles('#fileInput',{name:'wb.png',mimeType:'image/png',buffer:png});
   await p.waitForFunction(()=>imgW===450);
 };
 await load();await click('btnDraw');
 await p.locator('#mainCanvas').scrollIntoViewIfNeeded();
 const box=await p.locator('#mainCanvas').boundingBox();
 const move=(x,y)=>p.mouse.move(box.x+x*box.width/450,box.y+y*box.height/160);
 await move(11,54);await p.mouse.down();await move(54,82);await p.mouse.up();
 await click('btnCompute');assert.equal(await p.evaluate(()=>ctrlAreas.length),6);
 await nav('tgt');await load();await click('copyAll');await click('btnCompute');await click('btnCalcGroup');
 assert.deepEqual(await p.evaluate(()=>groupStats.norm),[1,1,1,1,1,1]);
 await round('wb');assert.equal(await p.evaluate(()=>groupStats.norm.length),6);
 await click('wbLayout');await p.waitForSelector('#lyList button');await round('layout');
 assert.equal(await p.locator('#lyList .row').count(),2);
 await nav('merged');await click('qDemo');await round('merged');
 await nav('profile');await p.setInputFiles('#ifFileInput',{name:'profile.png',mimeType:'image/png',buffer:png});
 await p.waitForFunction(()=>document.querySelector('#ifImportStatus').textContent.startsWith('profile.png：450'));await round('profile');
 await nav('plot');await round('plot');
 for(const k of ['wb','merged','profile']){
   await nav('home');await click('newHome');await p.selectOption('#projectKind',k);await click('okDialog');
   await p.waitForSelector('#projectDialog',{state:'hidden'});
 }
 await p.setViewportSize({width:760,height:560});
 for(const k of ['home','abs','rel','library','plan']){
   await nav(k);assert.equal(await p.evaluate(()=>document.body.scrollWidth<=innerWidth),true,k);
 }
 assert.deepEqual(errors,[]);
 console.log('PASS Studio 384 and CFX tables, WB paired ROI and group stats, layout, IF, scheduling, new projects and small window');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
