// Reference-style IF plot regression: left/bottom axes, group caption and channel legend.
// BIOQUANT_BROWSER=1 uses Edge; BIOQUANT_EXE must name an unpacked Electron app.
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
const close=(a,b)=>Math.abs(a-b)<.1;

(async()=>{
 const browserMode=process.env.BIOQUANT_BROWSER==='1',env={...process.env};delete env.ELECTRON_RUN_AS_NODE;
 if(!browserMode&&/-Windows\.exe$/i.test(process.env.BIOQUANT_EXE||''))throw Error('Use dist/win-unpacked/BioQuant.exe; portable launchers cannot forward Playwright injection.');
 const app=browserMode?await chromium.launch({channel:'msedge',headless:true}):await electron.launch({timeout:30000,...(process.env.BIOQUANT_EXE?{executablePath:process.env.BIOQUANT_EXE,args:[]}:{args:[path.join(__dirname,'..','main.cjs')]}),env});
 const scratch=fs.mkdtempSync(path.join(os.tmpdir(),'bioquant-reference-style-')),outputs=[];let sequence=0;
 try{
  const page=browserMode?await app.newPage({viewport:{width:1680,height:1100},acceptDownloads:true}):await app.firstWindow(),errors=[],dialogs=[];
  page.on('pageerror',error=>errors.push(error.message));page.on('dialog',dialog=>{dialogs.push(dialog.message());dialog.accept();});
  if(browserMode)await page.goto(require('node:url').pathToFileURL(path.join(__dirname,'..','app','index.html')).href);
  await page.locator('#btnModeIF').click();await page.locator('#ifWrap').waitFor({state:'visible'});
  assert.equal(await page.locator('#lpXtitle').inputValue(),'Distance_(pixels)');
  assert.equal(await page.locator('#lpYtitle').inputValue(),'Fluorescence Intensity');
  assert.equal(await page.locator('#lpStyle').inputValue(),'solid');
  assert.equal(await page.locator('#lpLegendPosition').inputValue(),'right');
  assert.equal(await page.locator('#lpGroupTitle').inputValue(),'','The app does not invent a biological group assignment');
  await page.evaluate(()=>{
   const proto=CanvasRenderingContext2D.prototype,original={};for(const method of ['beginPath','moveTo','lineTo','stroke','strokeRect','fillText'])original[method]=proto[method];
   globalThis.__referenceFrame={strokes:[],rects:[],labels:[],layout:null};
   const draw=BioQuantIFPlot.draw;BioQuantIFPlot.draw=function(canvas,options){if(canvas.id==='lpCanvas')globalThis.__referenceFrame={strokes:[],rects:[],labels:[],layout:null};const result=draw.call(this,canvas,options);if(canvas.id==='lpCanvas')globalThis.__referenceFrame.layout=result;return result;};
   proto.beginPath=function(...args){this.__referencePath=[];return original.beginPath.apply(this,args);};
   for(const method of ['moveTo','lineTo'])proto[method]=function(x,y,...rest){(this.__referencePath??=[]).push({method,x,y});return original[method].call(this,x,y,...rest);};
   proto.stroke=function(...args){if(this.canvas.id==='lpCanvas')__referenceFrame.strokes.push({color:this.strokeStyle,width:this.lineWidth,dash:this.getLineDash(),path:(this.__referencePath??[]).slice()});return original.stroke.apply(this,args);};
   proto.strokeRect=function(...args){if(this.canvas.id==='lpCanvas')__referenceFrame.rects.push(args);return original.strokeRect.apply(this,args);};
   proto.fillText=function(text,x,y,...args){if(this.canvas.id==='lpCanvas'){const point=new DOMPoint(x,y).matrixTransform(this.getTransform());__referenceFrame.labels.push({text:String(text),x:point.x/2,y:point.y/2});}return original.fillText.call(this,text,x,y,...args);};
  });
  const capture=async(id,extension)=>{
   const destination=path.join(scratch,`export-${++sequence}.${extension}`);outputs.push(destination);
   if(browserMode){const pending=page.waitForEvent('download');await page.locator(id).click();await(await pending).saveAs(destination);}
   else{
    await app.evaluate(({dialog,session},file)=>{dialog.showSaveDialogSync=()=>file;globalThis.__referenceDownloadState=null;session.defaultSession.once('will-download',(_event,item)=>item.once('done',(_event,state)=>{globalThis.__referenceDownloadState=state;}));},destination);
    await page.locator(id).click();let done;for(let i=0;i<200;i++){done=await app.evaluate(()=>globalThis.__referenceDownloadState);if(done)break;await new Promise(resolve=>setTimeout(resolve,25));}assert.equal(done,'completed');
   }
   return fs.readFileSync(destination);
  };
  const importFile=async file=>{await page.locator('#ifImportStatus').evaluate(element=>element.textContent='等待本次导入');await page.locator('#ifFileInput').setInputFiles(file);await page.waitForFunction(()=>/已识别|导入失败/.test(document.getElementById('ifImportStatus').textContent));assert.doesNotMatch(await page.locator('#ifImportStatus').innerText(),/导入失败/);};
  const analyze=async()=>{
   await page.locator('#ifToolRoi').click();const canvas=page.locator('#ifCanvas');await canvas.scrollIntoViewIfNeeded();const box=await canvas.boundingBox();
   await page.mouse.move(box.x+box.width*.02,box.y+box.height*.5);await page.mouse.down();await page.mouse.move(box.x+box.width*.98,box.y+box.height*.5,{steps:4});await page.mouse.up();await page.locator('#ifAnalyze').click();
  };
  const series=()=>page.locator('#lpSeries .if-chrow').evaluateAll(rows=>rows.map(row=>({name:row.querySelector('.lp-name').value,color:row.querySelector('.lp-color').value})));
  const frame=()=>page.evaluate(()=>globalThis.__referenceFrame);
  const assertReferenceAxes=drawn=>{
   const p=drawn.layout.plot,right=p.left+p.width,bottom=p.top+p.height;
   assert.deepEqual(drawn.rects,[],'The exported plot does not draw a rectangular enclosing border');
   assert.ok(!drawn.strokes.some(s=>s.color==='#eef1f5'),'The reference-style plot has no background grid');
   const blackSegments=[];for(const stroke of drawn.strokes.filter(s=>s.color==='#000000'||s.color==='#1f2329')){let from=null;for(const point of stroke.path){if(point.method==='lineTo'&&from)blackSegments.push({from,to:point});from=point;}}
   assert.ok(blackSegments.some(({from,to})=>close(from.x,p.left)&&close(to.x,p.left)&&close(Math.min(from.y,to.y),p.top)&&close(Math.max(from.y,to.y),bottom)),'The full left axis is drawn');
   assert.ok(blackSegments.some(({from,to})=>close(from.y,bottom)&&close(to.y,bottom)&&close(Math.min(from.x,to.x),p.left)&&close(Math.max(from.x,to.x),right)),'The full bottom axis is drawn');
   assert.ok(!blackSegments.some(({from,to})=>close(from.y,p.top)&&close(to.y,p.top)&&Math.abs(from.x-to.x)>p.width*.9),'No full top border is present');
   assert.ok(!blackSegments.some(({from,to})=>close(from.x,right)&&close(to.x,right)&&Math.abs(from.y-to.y)>p.height*.9),'No full right border is present');
   assert.ok(!blackSegments.some(({from,to})=>from.y>p.top+1&&from.y<bottom-1&&close(from.y,to.y)&&Math.abs(from.x-to.x)>p.width*.9),'No horizontal grid crosses the plot area');
  };
  const palette=[[255,0,0],[0,255,0],[0,0,255],[255,255,0],[255,0,255],[0,255,255]],names=['aSMA','MPO','DAPI','CK23','CK7','PanCK'];
  for(const count of [4,5,6]){
   await importFile({name:`reference-${count}-channels.png`,mimeType:'image/png',buffer:png(300,90,(x,y)=>y>=15&&y<75?palette[Math.min(count-1,Math.floor(x*count/300))]:[0,0,0])});
   for(let i=0;i<count;i++)await page.locator('#ifChList .if-chrow').nth(i).locator('.if-name').fill(names[i]);
   await analyze();assert.equal((await series()).length,count);assert.equal(await page.locator('#lpXtitle').inputValue(),'Distance_(pixels)');assert.equal(await page.locator('#lpYtitle').inputValue(),'Fluorescence Intensity');
   if(count===4)await page.locator('#lpGroupTitle').fill('BA');else assert.equal(await page.locator('#lpGroupTitle').inputValue(),'BA','The chosen group caption survives a replacement image');
   const drawn=await frame(),current=await series();assertReferenceAxes(drawn);
   assert.equal(drawn.layout.legendPosition,'right');assert.deepEqual(drawn.layout.legendItems.map(item=>item.name),names.slice(0,count),'The legend identifies channels rather than the group caption');
   assert.ok(drawn.layout.legendItems.every(item=>item.x>drawn.layout.plot.left+drawn.layout.plot.width&&item.x+item.width<=drawn.layout.width&&item.y+item.height<=drawn.layout.height),'Every right-side legend item is outside the plotting area and inside the PNG');
   const group=drawn.labels.find(label=>label.text==='BA');assert.ok(group&&group.y<drawn.layout.plot.top,'The editable group caption is above the axes');assert.ok(Math.abs(group.x-(drawn.layout.plot.left+drawn.layout.plot.width/2))<1,'The group caption is centered over the plotting area');
   assert.ok(!drawn.layout.legendItems.some(item=>item.name==='BA'));
   for(const channel of current){assert.ok(drawn.labels.some(label=>label.text===channel.name));assert.ok(drawn.strokes.some(stroke=>stroke.color===channel.color&&stroke.path.filter(point=>point.method==='lineTo').length>20&&stroke.dash.length===0),'Each channel is drawn as its own default solid line');}
  }
  const measuredBefore=profileRows(csvRecords((await capture('#ifExport','csv')).toString('utf8'))),dataBefore=await page.locator('#lpData').inputValue(),seriesBefore=await series();
  await page.locator('#lpGroupTitle').fill('Treatment BA');await page.locator('#ifAnalyze').click();assert.equal(await page.locator('#lpGroupTitle').inputValue(),'Treatment BA');assert.deepEqual(await series(),seriesBefore);assert.equal(await page.locator('#lpData').inputValue(),dataBefore);assert.deepEqual(profileRows(csvRecords((await capture('#ifExport','csv')).toString('utf8'))),measuredBefore,'The group caption does not change measurement values');
  const exported=await capture('#lpPng','png');fs.writeFileSync(path.join(__dirname,'..','preview-coloc-reference-style.png'),exported);
  const image=await page.evaluate(async base64=>{const bitmap=await createImageBitmap(new Blob([Uint8Array.from(atob(base64),c=>c.charCodeAt(0))],{type:'image/png'}));const result={width:bitmap.width,height:bitmap.height};bitmap.close();return result;},exported.toString('base64'));
  const exportedLayout=(await frame()).layout;assert.equal(image.width,exportedLayout.width*2);assert.equal(image.height,exportedLayout.height*2);assert.ok(image.width>=1200,'Export retains sufficient resolution even when the screen preview is narrow');
  await page.locator('#lpLegendPosition').selectOption('bottom');const below=await frame();assert.equal(below.layout.legendPosition,'bottom');assert.ok(below.layout.legendItems.every(item=>item.y>below.layout.axisTitles.x.y&&item.y+item.height<=below.layout.height),'The optional bottom legend remains complete and clear of the X title');assert.deepEqual(below.layout.legendItems.map(item=>item.name),names);
  await page.locator('#lpGroupTitle').fill('');assert.ok(!(await frame()).labels.some(label=>label.text==='Treatment BA'),'An empty group caption hides the group heading');assert.deepEqual(await series(),seriesBefore);
  assert.deepEqual(errors,[]);assert.deepEqual(dialogs,[]);
  console.log(`PASS (${browserMode?'Edge':process.env.BIOQUANT_EXE?'packaged Electron':'Electron source'}): reference-style left/bottom axes without frame/grid, English defaults, solid four/five/six-channel curves, persistent independent group caption, right/bottom channel legends, unchanged data and full-resolution PNG.`);
 }finally{await app.close();for(const file of outputs)if(fs.existsSync(file))fs.unlinkSync(file);fs.rmdirSync(scratch);}
})().catch(error=>{console.error(error);process.exitCode=1;});
