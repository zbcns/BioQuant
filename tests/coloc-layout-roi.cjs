// Page ③ coordinate-title layout, axis display ranges, and original-size ROI image export.
// BIOQUANT_BROWSER=1 uses Edge. BIOQUANT_EXE must point to the unpacked app.
const {_electron:electron,chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {deflateSync}=require('node:zlib');

function crc32(bytes){let crc=0xffffffff;for(const byte of bytes){crc^=byte;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}return(crc^0xffffffff)>>>0;}
function png(w,h,pixel){
 const chunk=(name,data)=>{const type=Buffer.from(name),length=Buffer.alloc(4),crc=Buffer.alloc(4);length.writeUInt32BE(data.length);crc.writeUInt32BE(crc32(Buffer.concat([type,data])));return Buffer.concat([length,type,data,crc]);};
 const header=Buffer.alloc(13);header.writeUInt32BE(w);header.writeUInt32BE(h,4);header[8]=8;header[9]=6;
 const raw=Buffer.alloc(h*(1+w*4));for(let y=0;y<h;y++)for(let x=0;x<w;x++)raw.set([...pixel(x,y),255],y*(1+w*4)+1+x*4);
 return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),chunk('IDAT',deflateSync(raw)),chunk('IEND',Buffer.alloc(0))]);
}
function csvRecords(text){
 const rows=[],row=[];let value='',quoted=false;text=text.replace(/^\uFEFF/,'');
 for(let i=0;i<text.length;i++){
  const c=text[i];
  if(c==='"'){if(quoted&&text[i+1]==='"'){value+='"';i++;}else quoted=!quoted;}
  else if(c===','&&!quoted){row.push(value);value='';}
  else if((c==='\r'||c==='\n')&&!quoted){row.push(value);rows.push(row.splice(0));value='';if(c==='\r'&&text[i+1]==='\n')i++;}
  else value+=c;
 }
 if(value||row.length){row.push(value);rows.push(row);}assert.equal(quoted,false);return rows;
}
const profileRows=rows=>rows.slice(0,rows.findIndex(row=>row.every(value=>value==='')));

(async()=>{
 const browserMode=process.env.BIOQUANT_BROWSER==='1',env={...process.env};delete env.ELECTRON_RUN_AS_NODE;
 if(!browserMode&&/-Windows\.exe$/i.test(process.env.BIOQUANT_EXE||''))throw Error('Use dist/win-unpacked/BioQuant.exe; portable launchers cannot forward Playwright injection.');
 const app=browserMode?await chromium.launch({channel:'msedge',headless:true}):await electron.launch({timeout:30000,...(process.env.BIOQUANT_EXE?{executablePath:process.env.BIOQUANT_EXE,args:[]}:{args:[path.join(__dirname,'..','main.cjs')]}),env});
 const scratch=fs.mkdtempSync(path.join(os.tmpdir(),'bioquant-layout-roi-')),outputs=[];let sequence=0;
 try{
  const page=browserMode?await app.newPage({viewport:{width:1680,height:1100},acceptDownloads:true}):await app.firstWindow(),errors=[],dialogs=[];
  page.on('pageerror',error=>errors.push(error.message));page.on('dialog',dialog=>{dialogs.push(dialog.message());dialog.accept();});
  if(browserMode)await page.goto(require('node:url').pathToFileURL(path.join(__dirname,'..','app','index.html')).href);
  await page.locator('#btnModeIF').click();await page.locator('#ifWrap').waitFor({state:'visible'});
  const capture=async(id,extension)=>{
   const destination=path.join(scratch,`export-${++sequence}.${extension}`);outputs.push(destination);
   if(browserMode){const pending=page.waitForEvent('download');await page.locator(id).click();await(await pending).saveAs(destination);}
   else{
    await app.evaluate(({dialog,session},file)=>{dialog.showSaveDialogSync=()=>file;globalThis.__layoutRoiDownloadState=null;session.defaultSession.once('will-download',(_event,item)=>item.once('done',(_event,state)=>{globalThis.__layoutRoiDownloadState=state;}));},destination);
    await page.locator(id).click();let done;for(let i=0;i<200;i++){done=await app.evaluate(()=>globalThis.__layoutRoiDownloadState);if(done)break;await new Promise(resolve=>setTimeout(resolve,25));}assert.equal(done,'completed');
   }
   return fs.readFileSync(destination);
  };
  const importFile=async file=>{await page.locator('#ifImportStatus').evaluate(element=>element.textContent='等待本次导入');await page.locator('#ifFileInput').setInputFiles(file);await page.waitForFunction(()=>/已识别|导入失败/.test(document.getElementById('ifImportStatus').textContent));assert.doesNotMatch(await page.locator('#ifImportStatus').innerText(),/导入失败/);};
  const line=async(w,h,x0,y0,x1,y1)=>{
   await page.locator('#ifToolRoi').click();const canvas=page.locator('#ifCanvas');await canvas.scrollIntoViewIfNeeded();const box=await canvas.boundingBox();
   await page.mouse.move(box.x+box.width*x0/w,box.y+box.height*y0/h);await page.mouse.down();await page.mouse.move(box.x+box.width*x1/w,box.y+box.height*y1/h,{steps:4});await page.mouse.up();
  };
  const setting=async(id,value)=>page.locator(id).evaluate((element,value)=>{element.value=String(value);element.dispatchEvent(new Event('input',{bubbles:true}));element.dispatchEvent(new Event('change',{bubbles:true}));},value);
  const imageInfo=async(buffer,points=[])=>page.evaluate(async({base64,points})=>{
   const bytes=Uint8Array.from(atob(base64),c=>c.charCodeAt(0)),bitmap=await createImageBitmap(new Blob([bytes],{type:'image/png'})),canvas=document.createElement('canvas');canvas.width=bitmap.width;canvas.height=bitmap.height;const context=canvas.getContext('2d');context.drawImage(bitmap,0,0);bitmap.close();
   const values=context.getImageData(0,0,canvas.width,canvas.height).data,pixel=(x,y)=>Array.from(values.slice((y*canvas.width+x)*4,(y*canvas.width+x)*4+4));
   return {w:canvas.width,h:canvas.height,samples:points.map(([x,y])=>pixel(x,y))};
  },{base64:buffer.toString('base64'),points});
  const cyanNear=async(buffer,x,y)=>page.evaluate(async({base64,x,y})=>{
   const bitmap=await createImageBitmap(new Blob([Uint8Array.from(atob(base64),c=>c.charCodeAt(0))],{type:'image/png'})),canvas=document.createElement('canvas');canvas.width=bitmap.width;canvas.height=bitmap.height;const context=canvas.getContext('2d');context.drawImage(bitmap,0,0);bitmap.close();const data=context.getImageData(Math.max(0,x-3),Math.max(0,y-4),7,9).data;let count=0;for(let i=0;i<data.length;i+=4)if(data[i]<100&&data[i+1]>120&&data[i+2]>120&&data[i+3]===255)count++;return count;
  },{base64:buffer.toString('base64'),x,y});
  await page.evaluate(()=>{
   const proto=CanvasRenderingContext2D.prototype,original=proto.fillText;globalThis.__axisLabels=[];
   proto.fillText=function(value,x,y,...rest){if(this.canvas.id==='lpCanvas'){const transform=this.getTransform(),point=new DOMPoint(x,y).matrixTransform(transform);globalThis.__axisLabels.push({text:String(value),x:point.x/2,y:point.y/2});}return original.call(this,value,x,y,...rest);};
  });
  const label=text=>page.evaluate(text=>globalThis.__axisLabels.findLast(label=>label.text===text),text);
  const plot=()=>page.locator('#lpCanvas').evaluate(canvas=>{const p=JSON.parse(canvas.dataset.plotLayout);return{x:p.left,y:p.top,w:p.width,h:p.height};});
  assert.equal(await page.locator('#ifExportRoi').isDisabled(),true,'No annotated image is exported before a source and ROI exist');
  const palette=[[255,0,0],[0,255,0],[0,0,255],[200,0,255]],w=400,h=120,pixel=(x,y)=>y>=20&&y<100?palette[Math.min(3,Math.floor(x/100))]:[9,9,9];
  await importFile({name:'four-color-layout.png',mimeType:'image/png',buffer:png(w,h,pixel)});assert.equal(await page.locator('#ifExportRoi').isDisabled(),true);
  await line(w,h,20,60,380,60);assert.equal(await page.locator('#ifExportRoi').isDisabled(),false,'Drawing the ROI enables image export even before quantification');
  const annotated=await capture('#ifExportRoi','png'),annotatedInfo=await imageInfo(annotated,[[5,115],[395,115]]);assert.deepEqual(annotatedInfo,{w,h,samples:[[9,9,9,255],[9,9,9,255]]});assert.ok(await cyanNear(annotated,40,60)>0,'The downloaded image contains the actual cyan ROI line on its red region');
  await page.locator('#ifAnalyze').click();assert.equal(await page.locator('#lpSeries .if-chrow').count(),4);
  const automaticXTitle=await page.locator('#lpXtitle').inputValue(),automaticYTitle=await page.locator('#lpYtitle').inputValue(),initialX=await label(automaticXTitle),initialY=await label(automaticYTitle);
  const customXTitle='距离 (μm) / 自定义横坐标',customYTitle='荧光信号强度 (a.u.)';
  await page.locator('#lpXtitle').fill(customXTitle);await page.locator('#lpYtitle').fill(customYTitle);assert.ok(await label(customXTitle));assert.ok(await label(customYTitle));
  await page.locator('#ifChList .if-chrow').first().locator('.if-name').fill('aSMA');await page.locator('#ifAnalyze').click();assert.equal(await page.locator('#lpXtitle').inputValue(),customXTitle,'Re-extraction preserves user-written axis content');assert.equal(await page.locator('#lpYtitle').inputValue(),customYTitle,'Channel updates preserve user-written axis content');
  const beforeCsv=profileRows(csvRecords((await capture('#ifExport','csv')).toString('utf8'))),beforeData=await page.locator('#lpData').inputValue();
  const xTitle=await page.locator('#lpXtitle').inputValue(),yTitle=await page.locator('#lpYtitle').inputValue(),defaultX=await label(xTitle),defaultY=await label(yTitle),defaultPlot=await plot();assert.ok(defaultX&&defaultY);
  await setting('#lpXAlong',70);await setting('#lpXGap',60);await setting('#lpYAlong',70);await setting('#lpYGap',70);
  const movedX=await label(xTitle),movedY=await label(yTitle),movedPlot=await plot();assert.ok(Math.abs(movedX.x-defaultX.x)>5,'The X title can move along its axis');assert.ok(movedX.y>defaultX.y+10,'The X title can move farther from its axis');assert.ok(Math.abs(movedY.y-defaultY.y)>5,'The Y title can move along its axis');assert.ok((movedPlot.x-movedY.x)>(defaultPlot.x-defaultY.x)+10,'The Y title gap changes relative to its vertical axis while keeping text inside the image');
  const movedPng=await capture('#lpPng','png');assert.equal(movedPng.subarray(0,8).toString('hex'),'89504e470d0a1a0a');fs.writeFileSync(path.join(__dirname,'..','preview-coloc-axis-position.png'),movedPng);
  await setting('#lpXMin',50);await setting('#lpXMax',250);await setting('#lpYMin',0);await setting('#lpYMax',300);
  await page.evaluate(()=>{globalThis.__axisLabels=[];});await page.locator('#lpLegend').uncheck();await page.locator('#lpLegend').check();
  const displayedNumbers=await page.evaluate(()=>globalThis.__axisLabels.map(label=>Number(label.text)).filter(Number.isFinite));for(const endpoint of [50,250,300])assert.ok(displayedNumbers.includes(endpoint),'Requested axis endpoint '+endpoint+' is actually drawn');
  assert.equal(await page.locator('#lpData').inputValue(),beforeData,'Display limits never rewrite sampled numbers');assert.deepEqual(profileRows(csvRecords((await capture('#ifExport','csv')).toString('utf8'))),beforeCsv,'Changing axis positions or display ranges does not change measured CSV values');
  const validCanvas=await page.locator('#lpCanvas').evaluate(canvas=>canvas.toDataURL());await setting('#lpXMin',350);assert.match(await page.locator('#lpStatus').innerText(),/范围|最小|小于|坐标|无效/);assert.equal(await page.locator('#lpCanvas').evaluate(canvas=>canvas.toDataURL()),validCanvas,'Invalid axis limits preserve the last valid plot');assert.equal(await page.locator('#lpPng').isDisabled(),true,'A stale chart cannot be exported while axis settings are invalid');
  await page.locator('#lpAxisReset').click();for(const id of ['#lpXMin','#lpXMax','#lpYMin','#lpYMax'])assert.equal(await page.locator(id).inputValue(),'');assert.equal(await page.locator('#lpPng').isDisabled(),false);
  assert.equal(await page.locator('#lpXtitle').inputValue(),automaticXTitle);assert.equal(await page.locator('#lpYtitle').inputValue(),automaticYTitle);
  const resetX=await label(automaticXTitle),resetY=await label(automaticYTitle);assert.ok(Math.abs(resetX.x-initialX.x)<1&&Math.abs(resetX.y-initialX.y)<1);assert.ok(Math.abs(resetY.x-initialY.x)<1&&Math.abs(resetY.y-initialY.y)<1);

  // The analysis preview is resampled above 1400 px. The exported ROI image
  // must retain all 1600 source pixels and map the analysis line back correctly.
  const bigW=1600,bigH=200;
  await importFile({name:'original-1600.png',mimeType:'image/png',buffer:png(bigW,bigH,(x,y)=>y>=20&&y<180?palette[Math.min(3,Math.floor(x/400))]:[9,9,9])});assert.equal(await page.locator('#ifExportRoi').isDisabled(),true);await line(bigW,bigH,200,100,1400,100);
  const largeAnnotated=await capture('#ifExportRoi','png');const largeInfo=await imageInfo(largeAnnotated,[[5,195],[1595,195]]);assert.deepEqual(largeInfo,{w:bigW,h:bigH,samples:[[9,9,9,255],[9,9,9,255]]});assert.ok(await cyanNear(largeAnnotated,250,100)>0,'The ROI is mapped back onto the original-size image');
  fs.writeFileSync(path.join(__dirname,'..','preview-coloc-roi-export.png'),largeAnnotated);
  await page.locator('#ifClearLines').click();assert.equal(await page.locator('#ifExportRoi').isDisabled(),true,'Clearing the analysis line disables stale annotated-image export');
  assert.deepEqual(errors,[]);assert.deepEqual(dialogs,[]);
  console.log(`PASS (${browserMode?'Edge':process.env.BIOQUANT_EXE?'packaged Electron':'Electron source'}): persistent custom axis content, title position and range controls, unchanged measured CSV, invalid-range preservation/reset, original-size ROI image export and 1600-pixel coordinate mapping.`);
 }finally{await app.close();for(const file of outputs)if(fs.existsSync(file))fs.unlinkSync(file);fs.rmdirSync(scratch);}
})().catch(error=>{console.error(error);process.exitCode=1;});
