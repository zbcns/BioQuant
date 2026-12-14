// Page ③ four-to-six-channel chart synchronization and manual X/Y regression.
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

(async()=>{
 const browserMode=process.env.BIOQUANT_BROWSER==='1',env={...process.env};delete env.ELECTRON_RUN_AS_NODE;
 if(!browserMode&&/-Windows\.exe$/i.test(process.env.BIOQUANT_EXE||''))throw Error('Use dist/win-unpacked/BioQuant.exe; portable launchers cannot forward Playwright injection.');
 const app=browserMode?await chromium.launch({channel:'msedge',headless:true}):await electron.launch({timeout:30000,...(process.env.BIOQUANT_EXE?{executablePath:process.env.BIOQUANT_EXE,args:[]}:{args:[path.join(__dirname,'..','main.cjs')]}),env});
 const scratch=fs.mkdtempSync(path.join(os.tmpdir(),'bioquant-multiseries-')),outputs=[];let sequence=0;
 try{
  const page=browserMode?await app.newPage({viewport:{width:1680,height:1100},acceptDownloads:true}):await app.firstWindow(),errors=[],dialogs=[];
  page.on('pageerror',error=>errors.push(error.message));page.on('dialog',dialog=>{dialogs.push(dialog.message());dialog.accept();});
  if(browserMode)await page.goto(require('node:url').pathToFileURL(path.join(__dirname,'..','app','index.html')).href);
  await page.locator('#btnModeIF').click();await page.locator('#ifWrap').waitFor({state:'visible'});
  const channels=()=>page.locator('#ifChList .if-chrow').evaluateAll(rows=>rows.map(row=>({name:row.querySelector('.if-name').value,color:row.querySelector('input[type=color]').value,enabled:row.querySelector('input[type=checkbox]').checked})));
  const chartSeries=()=>page.locator('#lpSeries .if-chrow').evaluateAll(rows=>rows.map(row=>({name:row.querySelector('.lp-name').value,color:row.querySelector('.lp-color').value,status:row.querySelector('.ch-status').textContent})));
  const importFile=async file=>{
   await page.locator('#ifImportStatus').evaluate(element=>element.textContent='等待本次导入');await page.locator('#ifFileInput').setInputFiles(file);
   await page.waitForFunction(()=>/已识别|导入失败/.test(document.getElementById('ifImportStatus').textContent));assert.doesNotMatch(await page.locator('#ifImportStatus').innerText(),/导入失败/);
  };
  const analyzeLine=async(w,h)=>{
   await page.locator('#ifToolRoi').click();const canvas=page.locator('#ifCanvas');await canvas.scrollIntoViewIfNeeded();const box=await canvas.boundingBox();
   await page.mouse.move(box.x+box.width*5/w,box.y+box.height*.5);await page.mouse.down();await page.mouse.move(box.x+box.width*(w-5)/w,box.y+box.height*.5,{steps:4});await page.mouse.up();await page.locator('#ifAnalyze').click();
  };
  const capture=async(id,extension)=>{
   const destination=path.join(scratch,`export-${++sequence}.${extension}`);outputs.push(destination);
   if(browserMode){const pending=page.waitForEvent('download');await page.locator(id).click();await(await pending).saveAs(destination);}
   else{
    await app.evaluate(({dialog,session},file)=>{dialog.showSaveDialogSync=()=>file;globalThis.__multiSeriesDownloadState=null;session.defaultSession.once('will-download',(_event,item)=>item.once('done',(_event,state)=>{globalThis.__multiSeriesDownloadState=state;}));},destination);
    await page.locator(id).click();let done;for(let i=0;i<200;i++){done=await app.evaluate(()=>globalThis.__multiSeriesDownloadState);if(done)break;await new Promise(resolve=>setTimeout(resolve,25));}assert.equal(done,'completed');
   }
   return fs.readFileSync(destination);
  };
  // Record the actual canvas draw calls without changing drawing behavior.
  // This catches a clipped or omitted series even when its settings row exists.
  await page.evaluate(()=>{
   const proto=CanvasRenderingContext2D.prototype,originalText=proto.fillText,originalStroke=proto.stroke,originalBegin=proto.beginPath,originalLine=proto.lineTo;
   globalThis.__lpDrawn={labels:[],strokes:[]};
   proto.fillText=function(value,...args){if(this.canvas.id==='lpCanvas')globalThis.__lpDrawn.labels.push({text:String(value),x:args[0],y:args[1],textWidth:this.measureText(String(value)).width,width:this.canvas.width,height:this.canvas.height});return originalText.call(this,value,...args);};
   proto.beginPath=function(...args){this.__lpSegments=0;return originalBegin.apply(this,args);};
   proto.lineTo=function(...args){this.__lpSegments=(this.__lpSegments||0)+1;return originalLine.apply(this,args);};
   proto.stroke=function(...args){if(this.canvas.id==='lpCanvas')globalThis.__lpDrawn.strokes.push({color:this.strokeStyle,segments:this.__lpSegments||0});return originalStroke.apply(this,args);};
  });

  assert.equal(await page.locator('#lpAutoSync').isChecked(),true,'Current IF results are linked to the chart by default');
  assert.equal(await page.locator('#lpSeries .if-chrow').count(),0,'The initial chart must not masquerade as Jurkat/HeLa sample results');
  assert.equal(await page.locator('#lpData').inputValue(),'');
  const palette=[[255,0,0],[0,255,0],[0,0,255],[255,255,0],[255,0,255],[0,255,255]],w=300,h=80;
  for(const count of [4,5,6]){
   await importFile({name:`merge-${count}-colors.png`,mimeType:'image/png',buffer:png(w,h,(x,y)=>y>=15&&y<65?palette[Math.min(count-1,Math.floor(x*count/w))]:[0,0,0])});
   assert.equal((await channels()).length,count);
   for(let i=0;i<count;i++)await page.locator('#ifChList .if-chrow').nth(i).locator('.if-name').fill(`Marker channel ${i+1}`);
   await analyzeLine(w,h);
   assert.deepEqual((await chartSeries()).map(({name,color})=>({name,color})),(await channels()).map(({name,color})=>({name,color})),`${count} IF results reach the chart without a second import button`);
   assert.equal((await page.locator('#lpData').inputValue()).split('\n')[0].split('\t').length,count+1,'Text data exposes one X and every measured Y column');
   assert.match(await page.locator('#lpStatus').innerText(),new RegExp(String(count)),'The chart reports the actual channel count');
  }
  const allSix=await chartSeries();
  await page.locator('#ifChList .if-chrow').nth(2).locator('input[type=checkbox]').uncheck();assert.equal((await chartSeries()).length,5,'Disabling an IF result updates the linked chart');
  await page.locator('#ifChList .if-chrow').nth(2).locator('input[type=checkbox]').check();assert.equal((await chartSeries()).length,6);
  // Plot-only visibility must not delete a measured channel or change values.
  const measuredData=await page.locator('#lpData').inputValue();await page.locator('#lpSeries .if-chrow').nth(4).locator('.lp-visible').uncheck();
  assert.equal((await chartSeries()).length,6);assert.equal((await channels()).filter(c=>c.enabled).length,6);assert.equal(await page.locator('#lpData').inputValue(),measuredData);
  await page.locator('#lpSeries .if-chrow').nth(4).locator('.lp-visible').check();
  // Display overrides belong to a stable source channel, even if a channel
  // in the middle of the source list is temporarily excluded from analysis.
  await page.locator('#lpSeries .if-chrow').nth(5).locator('.lp-name').fill('Last channel custom');
  await page.locator('#lpSeries .if-chrow').nth(5).locator('.lp-color').evaluate(element=>{element.value='#b000b5';element.dispatchEvent(new Event('input',{bubbles:true}));});
  await page.locator('#lpSeries .if-chrow').nth(5).locator('.lp-visible').uncheck();
  await page.locator('#ifChList .if-chrow').nth(2).locator('input[type=checkbox]').uncheck();let custom=(await chartSeries()).at(-1);assert.equal(custom.name,'Last channel custom');assert.equal(custom.color,'#b000b5');assert.equal(await page.locator('#lpSeries .if-chrow').last().locator('.lp-visible').isChecked(),false);
  await page.locator('#ifChList .if-chrow').nth(2).locator('input[type=checkbox]').check();custom=(await chartSeries()).at(-1);assert.equal(custom.name,'Last channel custom');assert.equal(custom.color,'#b000b5');assert.equal(await page.locator('#lpSeries .if-chrow').last().locator('.lp-visible').isChecked(),false);
  assert.equal((await channels()).at(-1).name,allSix.at(-1).name,'Plot naming cannot rename the measured channel');
  await page.locator('#lpImportProf').click();assert.deepEqual(await chartSeries(),allSix,'An explicit profile import restores all channel labels, colors and visibility');
  // Six long legends have to wrap at a narrow canvas width, rather than
  // starting outside the left edge as the previous single-row legend did.
  await page.locator('#lpLegendPosition').selectOption('bottom');
  await page.locator('#lpCanvas').evaluate(canvas=>{canvas.style.width='320px';canvas.style.maxWidth='320px';});
  await page.evaluate(()=>{globalThis.__lpDrawn={labels:[],strokes:[]};});
  await page.locator('#lpLegend').uncheck();await page.locator('#lpLegend').check();
  const drawn=await page.evaluate(()=>globalThis.__lpDrawn),legend=allSix.map(s=>drawn.labels.findLast(label=>label.text===s.name));
  assert.ok(legend.every(Boolean),'All six channel names are drawn into the legend');assert.ok(legend.every(label=>label.x>=0&&label.x+label.textWidth<=label.width&&label.y>=0&&label.y<label.height),'Every complete legend fits inside the exported canvas');
  assert.ok(new Set(legend.map(label=>label.y)).size>1,'Six legends wrap across rows at 320 pixels');
  for(const {color}of allSix)assert.ok(drawn.strokes.some(stroke=>stroke.color===color&&stroke.segments>10),`A complete sampled curve is drawn in ${color}, not just its legend swatch`);
  const exported=await capture('#lpPng','png');assert.equal(exported.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
  fs.writeFileSync(path.join(__dirname,'..','preview-coloc-six-channel-chart.png'),exported);
  const pngColors=await page.evaluate(async({base64,colors})=>{
   const bytes=Uint8Array.from(atob(base64),c=>c.charCodeAt(0)),bitmap=await createImageBitmap(new Blob([bytes],{type:'image/png'})),canvas=document.createElement('canvas');canvas.width=bitmap.width;canvas.height=bitmap.height;const context=canvas.getContext('2d');context.drawImage(bitmap,0,0);bitmap.close();const values=context.getImageData(0,0,canvas.width,canvas.height).data;
   return colors.map(color=>{const rgb=[1,3,5].map(at=>parseInt(color.slice(at,at+2),16));let pixels=0;for(let i=0;i<values.length;i+=4)if(rgb.every((v,j)=>Math.abs(v-values[i+j])<=3)&&values[i+3]>240)pixels++;return{color,pixels};});
  },{base64:exported.toString('base64'),colors:allSix.map(s=>s.color)});assert.ok(pngColors.every(c=>c.pixels>10),`The downloaded PNG retains all six curve/legend colors: ${JSON.stringify(pngColors)}`);

  const manual='Distance\tRed marker\tGreen marker\tBlue marker\tPurple marker\n0\t1\t2\t3\t4\n1\t5\t6\t7\t8\n2\t9\t10\t11\t12';
  await page.locator('#lpData').fill(manual);assert.equal(await page.locator('#lpAutoSync').isChecked(),false,'Editing pasted data deliberately unlinks IF updates');assert.equal(await page.locator('#lpPng').isDisabled(),true,'Unparsed edited data cannot export a stale plot');await page.locator('#lpParse').click();
  assert.deepEqual((await chartSeries()).map(s=>s.name),['Red marker','Green marker','Blue marker','Purple marker']);assert.ok((await chartSeries()).every(s=>/3/.test(s.status)));
  const manualSeries=await chartSeries();await page.locator('#ifChList .if-chrow').first().locator('.if-name').fill('Changed IF name');assert.deepEqual(await chartSeries(),manualSeries,'New IF result labels cannot silently overwrite manually pasted data');assert.equal(await page.locator('#lpData').inputValue(),manual);
  const originalCanvas=await page.locator('#lpCanvas').evaluate(canvas=>canvas.toDataURL());
  for(const malformed of [
   'Distance\tA\tB\tC\tD\n0\t1\t2\t3\t4\n1\t5\t6\t7',
   'Distance\tA\tB\tC\tD\n0\t1\t2\t3\t4\n1\t5\t\t7\t8',
   'Distance\tA\tB\tC\tD\n0\t1\t2\t3\t4\n1\t5oops\t6\t7\t8'
  ]){await page.locator('#lpData').fill(malformed);await page.locator('#lpParse').click();assert.match(await page.locator('#lpStatus').innerText(),/失败|错误|无效|列|数值|为空/);assert.deepEqual(await chartSeries(),manualSeries,'A malformed table cannot drop a channel or replace missing intensities with zero');assert.equal(await page.locator('#lpCanvas').evaluate(canvas=>canvas.toDataURL()),originalCanvas,'Rejected input preserves the last valid chart');assert.equal(await page.locator('#lpPng').isDisabled(),true);}
  await page.locator('#lpImportProf').click();assert.equal(await page.locator('#lpAutoSync').isChecked(),true);assert.equal((await chartSeries()).length,6);assert.equal((await chartSeries())[0].name,'Changed IF name');
  await page.locator('#lpExample').click();assert.equal((await chartSeries()).length,4,'The explicit example demonstrates four channels');assert.equal(await page.locator('#lpAutoSync').isChecked(),false);
  assert.deepEqual(errors,[]);assert.deepEqual(dialogs,[]);
  await page.screenshot({path:path.join(__dirname,'..','preview-coloc-multiseries.png'),fullPage:true});
  console.log(`PASS (${browserMode?'Edge':process.env.BIOQUANT_EXE?'packaged Electron':'Electron source'}): automatic four/five/six-channel charts, linked result updates, independent visibility, wrapped legend, six-color PNG, manual-data protection, atomic table validation and relinking.`);
 }finally{await app.close();for(const file of outputs)if(fs.existsSync(file))fs.unlinkSync(file);fs.rmdirSync(scratch);}
})().catch(error=>{console.error(error);process.exitCode=1;});
