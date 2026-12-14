// Page ③ red/purple calibration regression. Use BIOQUANT_BROWSER=1 for Edge,
// or BIOQUANT_EXE=dist/win-unpacked/BioQuant.exe for packaged Electron.
const {_electron:electron,chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {deflateSync}=require('node:zlib');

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
function crc32(bytes){let crc=0xffffffff;for(const byte of bytes){crc^=byte;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}return(crc^0xffffffff)>>>0;}
function png(w,h,pixel){
 const chunk=(name,data)=>{const type=Buffer.from(name),length=Buffer.alloc(4),crc=Buffer.alloc(4);length.writeUInt32BE(data.length);crc.writeUInt32BE(crc32(Buffer.concat([type,data])));return Buffer.concat([length,type,data,crc]);};
 const header=Buffer.alloc(13);header.writeUInt32BE(w);header.writeUInt32BE(h,4);header[8]=8;header[9]=6;
 const raw=Buffer.alloc(h*(1+w*4));for(let y=0;y<h;y++)for(let x=0;x<w;x++)raw.set([...pixel(x,y),255],y*(1+w*4)+1+x*4);
 return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),chunk('IDAT',deflateSync(raw)),chunk('IEND',Buffer.alloc(0))]);
}
const fixture=(name,w,h,pixel)=>({name,mimeType:'image/png',buffer:png(w,h,pixel)});
const profileRows=records=>records.slice(1,records.findIndex(row=>row.every(value=>value==='')));
const meta=(records,key)=>records.find(row=>row[0]===key)?.[1];
const definitions=records=>JSON.parse(meta(records,'detected_colors'));

(async()=>{
 const browserMode=process.env.BIOQUANT_BROWSER==='1',env={...process.env};delete env.ELECTRON_RUN_AS_NODE;
 if(!browserMode&&/-Windows\.exe$/i.test(process.env.BIOQUANT_EXE||''))throw Error('Use dist/win-unpacked/BioQuant.exe; portable launchers cannot forward Playwright injection.');
 const app=browserMode?await chromium.launch({channel:'msedge',headless:true}):await electron.launch({timeout:30000,...(process.env.BIOQUANT_EXE?{executablePath:process.env.BIOQUANT_EXE,args:[]}:{args:[path.join(__dirname,'..','main.cjs')]}),env});
 const scratch=fs.mkdtempSync(path.join(os.tmpdir(),'bioquant-red-purple-')),outputs=[];let sequence=0;
 try{
  const page=browserMode?await app.newPage({viewport:{width:1680,height:1100},acceptDownloads:true}):await app.firstWindow(),errors=[],dialogs=[];
  page.on('pageerror',error=>errors.push(error.message));page.on('dialog',dialog=>{dialogs.push(dialog.message());dialog.accept();});
  if(browserMode)await page.goto(require('node:url').pathToFileURL(path.join(__dirname,'..','app','index.html')).href);
  await page.locator('#btnModeIF').click();await page.locator('#ifWrap').waitFor({state:'visible'});
  const status=()=>page.locator('#ifImportStatus').innerText();
  const states=()=>page.locator('#ifChList .if-chrow').evaluateAll(rows=>rows.map(row=>({name:row.querySelector('.if-name').value,color:row.querySelector('input[type=color]').value,matchedPixels:Number(row.dataset.matchedPixels),enabled:row.querySelector('input[type=checkbox]').checked})));
  const importFile=async file=>{
   await page.locator('#ifImportStatus').evaluate(element=>element.textContent='等待本次导入');await page.locator('#ifFileInput').setInputFiles(file);
   await page.waitForFunction(()=>/已识别|导入失败/.test(document.getElementById('ifImportStatus').textContent));assert.doesNotMatch(await status(),/导入失败/);
  };
  const clickSource=async(x,y,w,h)=>{const canvas=page.locator('#ifCanvas');await canvas.scrollIntoViewIfNeeded();const box=await canvas.boundingBox();await page.mouse.click(box.x+box.width*x/w,box.y+box.height*y/h);};
  const pick=async(index,x,y,w=140,h=80)=>{await page.locator('#ifChList .if-chrow').nth(index).locator('.ch-pick-btn').click();await clickSource(x,y,w,h);};
  const line=async(x0,y0,x1,y1,w,h)=>{
   await page.locator('#ifToolRoi').click();const canvas=page.locator('#ifCanvas');await canvas.scrollIntoViewIfNeeded();const box=await canvas.boundingBox();
   await page.mouse.move(box.x+box.width*x0/w,box.y+box.height*y0/h);await page.mouse.down();await page.mouse.move(box.x+box.width*x1/w,box.y+box.height*y1/h,{steps:4});await page.mouse.up();await page.locator('#ifAnalyze').click();
  };
  const capture=async()=>{
   const destination=path.join(scratch,`profile-${++sequence}.csv`);outputs.push(destination);
   if(browserMode){const pending=page.waitForEvent('download');await page.locator('#ifExport').click();await(await pending).saveAs(destination);}
   else{
    await app.evaluate(({dialog,session},file)=>{dialog.showSaveDialogSync=()=>file;globalThis.__redPurpleDownloadState=null;session.defaultSession.once('will-download',(_event,item)=>item.once('done',(_event,value)=>{globalThis.__redPurpleDownloadState=value;}));},destination);
    await page.locator('#ifExport').click();let done;for(let i=0;i<200;i++){done=await app.evaluate(()=>globalThis.__redPurpleDownloadState);if(done)break;await new Promise(resolve=>setTimeout(resolve,25));}assert.equal(done,'completed');
   }
   return csvRecords(fs.readFileSync(destination,'utf8'));
  };

  // A real pair of peaks twenty degrees apart must survive instead of being
  // averaged into a single magenta class. This does not claim two fluorophores.
  const narrow=fixture('red-purple-nearby.png',160,60,(x,y)=>y>=10&&y<50?(x<80?[255,0,128]:[255,0,43]):[0,0,0]);
  await importFile(narrow);let colors=await states();assert.equal(colors.length,2,'Separated hue 330/350 peaks must remain two display colors');assert.ok(colors.every(c=>c.matchedPixels===3200));
  await line(5,30,155,30,160,60);let csv=await capture();assert.equal(meta(csv,'classification_origin'),'auto');assert.ok(definitions(csv).every(c=>c.referenceSample===null));

  // One magenta input stays one actual class. A manual red candidate may be
  // present, but both its matched-pixel count and exported intensities stay 0.
  await importFile(fixture('single-magenta.png',120,60,(x,y)=>x>=10&&x<110&&y>=10&&y<50?[255,0,255]:[0,0,0]));
  assert.equal((await states()).length,1);await page.locator('#ifRedPurple').click();colors=await states();assert.deepEqual(colors.map(c=>c.name),['红色','紫色']);assert.equal(colors[0].matchedPixels,0);assert.equal(colors[1].matchedPixels,4000);
  await line(5,30,115,30,120,60);csv=await capture();assert.equal(meta(csv,'classification_origin'),'manual');assert.equal(definitions(csv)[0].matchedPixels,0);assert.ok(profileRows(csv).every(row=>Number(row[1])===0),'The preset cannot manufacture a red profile from magenta');assert.ok(profileRows(csv).some(row=>Number(row[2])===255));assert.ok(!csv.some(row=>row.includes('pearson_r')));

  const red=[255,0,60],purple=[200,0,255];
  // Correcting red/purple must retain the other colors in a four-marker,
  // five-color merge rather than replacing the entire image's color list.
  const fivePalette=[red,purple,[0,255,0],[0,0,255],[255,255,0]];
  await importFile(fixture('five-colors-red-purple.png',220,80,(x,y)=>x>=10&&x<210&&y>=15&&y<55?fivePalette[Math.floor((x-10)/40)]:[0,0,0]));
  const otherColors=(await states()).filter(c=>['#00ff00','#0000ff','#ffff00'].includes(c.color));assert.equal(otherColors.length,3);
  await page.locator('#ifRedPurple').click();assert.equal((await states()).length,5,'Red/purple correction retains the other three colors');
  await pick(0,30,30,220,80);await pick(1,70,30,220,80);colors=await states();assert.deepEqual(colors.slice(0,2).map(c=>c.color),['#ff003c','#c800ff']);assert.ok(colors.every(c=>c.matchedPixels===1600));
  assert.deepEqual(colors.filter(c=>['#00ff00','#0000ff','#ffff00'].includes(c.color)),otherColors,'Other colors keep their original definitions and counts');
  await line(15,30,205,30,220,80);csv=await capture();assert.equal(definitions(csv).length,5);assert.ok(definitions(csv).every(c=>c.matchedPixels===1600));

  // A dark magenta reference has the same hue as #ff00ff. Adding a color
  // must compare hues, not hexadecimal equality, and enter a usable picker.
  const threePalette=[[255,0,0],[255,0,255],[128,0,255]];
  await importFile(fixture('add-color-hue-duplicate.png',120,60,(x,y)=>y>=10&&y<50?threePalette[Math.floor(x/40)]:[0,0,0]));
  await page.locator('#ifRedPurple').click();assert.equal((await states()).length,2);
  await page.locator('#ifChList .if-chrow').nth(1).locator('input[type=color]').evaluate(element=>{element.value='#800080';element.dispatchEvent(new Event('change',{bubbles:true}));});
  assert.deepEqual((await states()).map(c=>c.color),['#ff0000','#800080']);await page.locator('#ifAddColor').click();assert.equal((await states()).length,3,'Adding a reference must skip an existing magenta hue despite different hex values');assert.equal((await states())[2].color,'#8000ff');
  await clickSource(100,30,120,60);assert.match(await status(),/RGB 128,0,255/);assert.equal((await states())[2].matchedPixels,1600);
  await line(5,30,115,30,120,60);await page.locator('#ifChList .if-chrow').first().locator('.ch-pick-btn').click();await page.locator('#ifRedPurple').click();assert.match(await page.locator('#ifHint').innerText(),/分析线/,'Applying a preset while sampling restores the previous analysis-line tool');await clickSource(20,30,120,60);assert.doesNotMatch(await status(),/取色未应用|候选已变化/,'Cancelled sampling does not leave a picker with no candidate');

  const pair=fixture('actual-source-red-purple.png',140,80,(x,y)=>{
   if(y>=15&&y<55&&x>=10&&x<130)return x<70?red:purple;
   if(y>=65&&y<75&&x>=5&&x<20)return[100,100,100];
   if(y>=65&&y<75&&x>=20&&x<35)return[255,255,255];return[0,0,0];
  });
  await importFile(pair);await page.locator('#ifRedPurple').click();await pick(0,30,30);assert.match(await status(),/RGB 255,0,60/);await pick(1,100,30);assert.match(await status(),/RGB 200,0,255/);
  colors=await states();assert.deepEqual(colors.map(c=>c.color),['#ff003c','#c800ff']);assert.deepEqual(colors.map(c=>c.matchedPixels),[2400,2400]);
  await line(15,30,125,30,140,80);csv=await capture();assert.equal(meta(csv,'classification_origin'),'manual');let defs=definitions(csv);assert.deepEqual(defs.map(c=>c.referenceSample.rgb),[red,purple]);assert.deepEqual(defs.map(c=>c.matchedPixels),[2400,2400]);assert.ok(defs.every(c=>c.sourceKind==='display-color-manual'));
  const profile=profileRows(csv);assert.ok(profile.some(row=>+row[1]===255&&+row[2]===0));assert.ok(profile.some(row=>+row[1]===0&&+row[2]===255));

  for(const [x,y]of[[10,70],[25,70],[3,3]]){await pick(0,x,y);assert.match(await status(),/灰.*白.*黑/);assert.deepEqual(await states(),colors,'Achromatic sample rejection must preserve references and masks');}
  await pick(1,30,30);assert.match(await status(),/未应用|重复|相同/);assert.deepEqual(await states(),colors,'Duplicate reference hue rejection is transactional');

  await page.locator('#ifColorTolerance').evaluate(element=>{element.value='14';element.dispatchEvent(new Event('change',{bubbles:true}));});
  assert.deepEqual(await states(),colors,'Changing tolerance must keep manually sampled red/purple references');
  csv=await capture();assert.equal(meta(csv,'classification_origin'),'manual');assert.equal(JSON.parse(meta(csv,'classification_settings')).toleranceDeg,14);assert.deepEqual(definitions(csv).map(c=>c.referenceSample.rgb),[red,purple]);
  await page.locator('#ifRecognize').click();csv=await capture();assert.equal(meta(csv,'classification_origin'),'auto');assert.ok(definitions(csv).every(c=>c.referenceSample===null),'Explicit auto-detection clears manual sample provenance');

  // Sampling a dim colored pixel must include that source pixel by lowering
  // the default brightness gate, while preserving its original RGB metadata.
  await importFile(fixture('dim-purple.png',80,40,()=>[8,0,5]));assert.equal((await states()).length,0);await page.locator('#ifRedPurple').click();await pick(1,40,20,80,40);assert.equal(await page.locator('#ifColorMinValue').inputValue(),'8');assert.equal((await states())[1].matchedPixels,3200);await line(5,20,75,20,80,40);csv=await capture();defs=definitions(csv);assert.deepEqual(defs[1].referenceSample.rgb,[8,0,5]);assert.ok(profileRows(csv).every(row=>+row[2]===8),'The sampled dim source keeps intensity 8 rather than normalized 255');

  await importFile(narrow);await line(5,30,155,30,160,60);csv=await capture();assert.equal(meta(csv,'classification_origin'),'auto');assert.ok(definitions(csv).every(c=>c.referenceSample===null),'New images must not inherit prior manual sample metadata');
  assert.deepEqual(errors,[]);assert.deepEqual(dialogs,[]);
  console.log(`PASS (${browserMode?'Edge':process.env.BIOQUANT_EXE?'packaged Electron':'Electron source'}): red/purple nearby peaks, five-color preservation, hue-safe add-color, picker cancellation, actual-source calibration, zero-match honesty, CSV provenance, achromatic/duplicate rejection, manual threshold retention, dim-source gate and reset.`);
 }finally{await app.close();for(const file of outputs)if(fs.existsSync(file))fs.unlinkSync(file);fs.rmdirSync(scratch);}
})().catch(error=>{console.error(error);process.exitCode=1;});
