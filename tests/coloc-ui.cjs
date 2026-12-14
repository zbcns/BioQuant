// Regression flow for page ③ merged-image automatic display-color detection.
// BIOQUANT_BROWSER=1 uses Edge. BIOQUANT_EXE points to an unpacked Electron app.
const {_electron:electron,chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {deflateSync}=require('node:zlib');

function csvRecords(text){
 const records=[],record=[];let value='',quoted=false;text=text.replace(/^\uFEFF/,'');
 for(let i=0;i<text.length;i++){
  const c=text[i];
  if(c==='"'){if(quoted&&text[i+1]==='"'){value+='"';i++;}else quoted=!quoted;}
  else if(c===','&&!quoted){record.push(value);value='';}
  else if((c==='\r'||c==='\n')&&!quoted){record.push(value);records.push(record.splice(0));value='';if(c==='\r'&&text[i+1]==='\n')i++;}
  else value+=c;
 }
 if(value||record.length){record.push(value);records.push(record);}
 assert.equal(quoted,false,'CSV escapes quoted display-color names correctly');return records;
}
function crc32(bytes){let crc=0xffffffff;for(const byte of bytes){crc^=byte;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}return (crc^0xffffffff)>>>0;}
function png(w,h,pixel){
 const chunk=(name,data)=>{const type=Buffer.from(name),length=Buffer.alloc(4),crc=Buffer.alloc(4);length.writeUInt32BE(data.length);crc.writeUInt32BE(crc32(Buffer.concat([type,data])));return Buffer.concat([length,type,data,crc]);};
 const ihdr=Buffer.alloc(13);ihdr.writeUInt32BE(w);ihdr.writeUInt32BE(h,4);ihdr[8]=8;ihdr[9]=6;
 const raw=Buffer.alloc(h*(1+w*4));for(let y=0;y<h;y++)for(let x=0;x<w;x++)raw.set([...pixel(x,y),255],y*(1+w*4)+1+x*4);
 return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',ihdr),chunk('IDAT',deflateSync(raw)),chunk('IEND',Buffer.alloc(0))]);
}
function tiff(w,h,pixel){
 const entries=[[256,4,[w]],[257,4,[h]],[258,3,[8,8,8]],[259,3,[1]],[262,3,[2]],[273,4,[0]],[274,3,[1]],[277,3,[3]],[278,4,[h]],[279,4,[w*h*3]],[284,3,[1]],[339,3,[1,1,1]]];
 const extras=new Map();let next=8+2+entries.length*12+4;
 for(const [tag,type,values]of entries)if(values.length*(type===3?2:4)>4){extras.set(tag,next);next+=values.length*(type===3?2:4);}
 entries.find(([tag])=>tag===273)[2][0]=next;
 const result=Buffer.alloc(next+w*h*3),view=new DataView(result.buffer,result.byteOffset,result.byteLength);
 result[0]=result[1]=73;view.setUint16(2,42,true);view.setUint32(4,8,true);view.setUint16(8,entries.length,true);
 entries.forEach(([tag,type,values],i)=>{const at=10+i*12;view.setUint16(at,tag,true);view.setUint16(at+2,type,true);view.setUint32(at+4,values.length,true);const offset=extras.get(tag)??at+8;if(extras.has(tag))view.setUint32(at+8,offset,true);values.forEach((value,j)=>type===3?view.setUint16(offset+j*2,value,true):view.setUint32(offset+j*4,value,true));});
 for(let y=0;y<h;y++)for(let x=0;x<w;x++)result.set(pixel(x,y),next+(y*w+x)*3);return result;
}
function profileRecords(records){const out=[];for(const record of records){if(out.length&&record.every(v=>v===''))break;out.push(record);}return out;}

(async()=>{
 const env={...process.env};delete env.ELECTRON_RUN_AS_NODE;
 const browserMode=process.env.BIOQUANT_BROWSER==='1';
 if(!browserMode&&/-Windows\.exe$/i.test(process.env.BIOQUANT_EXE||''))throw Error('Use dist/win-unpacked/BioQuant.exe; the portable launcher cannot forward Playwright injection.');
 const app=browserMode?await chromium.launch({channel:'msedge',headless:true}):await electron.launch({timeout:30000,...(process.env.BIOQUANT_EXE?{executablePath:process.env.BIOQUANT_EXE,args:[]}:{args:[path.join(__dirname,'..','main.cjs')]}),env});
 const scratch=fs.mkdtempSync(path.join(os.tmpdir(),'bioquant-coloc-ui-')),outputs=[];let exportNumber=0;
 try{
  const page=browserMode?await app.newPage({viewport:{width:1680,height:1100},acceptDownloads:true}):await app.firstWindow(),errors=[],dialogs=[];
  page.on('pageerror',error=>errors.push(error.message));page.on('dialog',dialog=>{dialogs.push(dialog.message());dialog.accept();});
  if(browserMode)await page.goto(require('node:url').pathToFileURL(path.join(__dirname,'..','app','index.html')).href);
  await page.locator('#btnModeIF').click();await page.locator('#ifWrap').waitFor({state:'visible'});
  await page.waitForSelector('#ifColorMode');assert.equal(await page.locator('#ifColorMode').inputValue(),'auto');
  const status=()=>page.locator('#ifImportStatus').innerText();
  const importFile=async(file,errorPattern)=>{
   await page.locator('#ifImportStatus').evaluate(element=>element.textContent='等待当前导入');
   await page.locator('#ifFileInput').setInputFiles(file);
   await page.waitForFunction(()=>/已导入|已识别|识别到|识别出|导入失败|读取失败|解码失败|操作未完成/.test(document.getElementById('ifImportStatus').textContent),null,{timeout:12000}).catch(async error=>{throw Error(await status(),{cause:error});});
   const text=await status();if(errorPattern)assert.match(text,errorPattern);else assert.ok(!/失败|操作未完成/.test(text),text);
   assert.equal(await page.locator('#ifFileInput').inputValue(),'','The same filename can be selected again after either outcome');
  };
  const state=async()=>page.locator('#ifChList .if-chrow').evaluateAll(rows=>rows.map(row=>({name:row.querySelector('.if-name')?.value,color:row.querySelector('input[type=color]')?.value,enabled:row.querySelector('input[type=checkbox]')?.checked,status:row.querySelector('.ch-status')?.textContent??''})));
  const loaded=async()=> (await state()).filter(c=>c.enabled&&/已导入|已识别|已提取/.test(c.status));
  const waitLoaded=expected=>page.waitForFunction(n=>[...document.querySelectorAll('#ifChList .if-chrow')].filter(row=>row.querySelector('input[type=checkbox]')?.checked&&/已导入|已识别|已提取/.test(row.querySelector('.ch-status')?.textContent??'')).length===n,expected,{timeout:8000});
  const capture=async()=>{
   const destination=path.join(scratch,`profile-${++exportNumber}.csv`);outputs.push(destination);
   if(browserMode){const pending=page.waitForEvent('download');await page.locator('#ifExport').click();await(await pending).saveAs(destination);}
   else{
    await app.evaluate(({dialog,session},file)=>{dialog.showSaveDialogSync=()=>file;globalThis.__colocDownloadState=null;session.defaultSession.once('will-download',(_event,item)=>item.once('done',(_event,value)=>{globalThis.__colocDownloadState=value;}));},destination);
    await page.locator('#ifExport').click();let done;for(let i=0;i<200;i++){done=await app.evaluate(()=>globalThis.__colocDownloadState);if(done)break;await new Promise(resolve=>setTimeout(resolve,25));}assert.equal(done,'completed');
   }
   return fs.readFileSync(destination,'utf8');
  };
  const line=async(tool,x0,y0,x1,y1)=>{
   await page.locator(tool).click();const canvas=page.locator('#ifCanvas');await canvas.scrollIntoViewIfNeeded();const box=await canvas.boundingBox();const dims=await canvas.evaluate(canvas=>({w:canvas.width,h:canvas.height}));
   await page.mouse.move(box.x+box.width*x0/dims.w,box.y+box.height*y0/dims.h);await page.mouse.down();await page.mouse.move(box.x+box.width*x1/dims.w,box.y+box.height*y1/dims.h,{steps:4});await page.mouse.up();
  };
  const analyze=async()=>{await page.locator('#ifAnalyze').click();await page.locator('#lpImportProf').click();};
  const dims=()=>page.locator('#ifCanvas').evaluate(canvas=>({w:canvas.width,h:canvas.height}));
  const sample=(x,y)=>page.locator('#ifCanvas').evaluate((canvas,{x,y})=>[...canvas.getContext('2d').getImageData(x,y,1,1).data],{x,y});

  const palette=[[255,0,0],[0,255,0],[0,0,255],[255,255,0],[255,0,255]],w=220,h=100;
  const pixel=(x,y)=>x>=10&&x<210&&y>=20&&y<80?palette[Math.floor((x-10)/40)]:[0,0,0];
  const five={name:'merge-five "A",1.png',mimeType:'image/png',buffer:png(w,h,pixel)};
  await importFile(five);assert.match(await status(),/merge-five/);assert.deepEqual(await dims(),{w,h});
  let channels=await loaded();assert.equal(channels.length,5,'The actual five visible colors are detected, rather than three fixed RGB slots');
  assert.equal(new Set(channels.map(c=>c.color)).size,5);assert.ok((await state()).filter(c=>!/已导入|已识别|已提取/.test(c.status)).every(c=>!c.enabled),'Unused slots are not enabled');
  assert.deepEqual(await sample(150,65),[255,255,0,255],'Main canvas preserves the imported merge colors');
  const previewValues=await page.locator('#ifPreview option').evaluateAll(options=>options.map(o=>o.value));
  assert.equal(previewValues.length,6,'Preview contains the original merge and five detected display-color channels');
  const firstPreview=previewValues.find(value=>value!=='merge');await page.locator('#ifPreview').selectOption(firstPreview);
  const previewEnergy=await page.locator('#ifChannelCanvas').evaluate(canvas=>{const data=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;let energy=0;for(let i=0;i<data.length;i+=4)energy+=data[i]+data[i+1]+data[i+2];return energy;});assert.ok(previewEnergy>0,'A detected-channel preview contains its matched signal');
  await page.locator('#ifPreview').selectOption('merge');
  await line('#ifToolScale',20,88,120,88);await page.locator('#ifKnown').fill('50');await page.locator('#ifKnown').dispatchEvent('input');assert.match(await page.locator('#ifScaleInfo').innerText(),/已标定/);
  await line('#ifToolRoi',15,50,205,50);await analyze();
  assert.equal(await page.locator('#lpSeries .if-chrow').count(),5,'Line profile contains one series per detected display color');
  assert.match(await page.locator('#ifColoc').innerText(),/显示颜色|可见颜色/);assert.equal(await page.locator('#ifColoc table').count(),0,'Mutually exclusive display colors are not reported as independent-marker Pearson/Manders');
  let exported=csvRecords(await capture());let profile=profileRecords(exported);assert.equal(profile[0].length,6);assert.ok(profile.length>100);assert.ok(exported.some(r=>r[0]==='analysis_domain'));assert.equal(exported.find(r=>r[0]==='source_mode')?.[1],'auto');assert.equal(exported.find(r=>r[0]==='analysis_domain')?.[1],'line_profile_display_color_distribution');assert.equal(JSON.parse(exported.find(r=>r[0]==='detected_colors')?.[1]??'null').length,5,'CSV records the actual detected-color definitions');assert.ok(!exported.some(r=>r.includes('pearson_r')),'Color-derived profiles do not export molecular colocalization coefficients');
  await page.locator('#ifSmooth').evaluate(element=>{element.value='8';element.dispatchEvent(new Event('input',{bubbles:true}));});assert.deepEqual(profileRecords(csvRecords(await capture())),profile,'Smoothing only changes the profile display');

  const firstRow=page.locator('#ifChList .if-chrow').first();await firstRow.locator('input.if-name').fill('红 "A",1');
  await firstRow.locator('input[type=color]').evaluate(element=>{element.value='#ff4444';element.dispatchEvent(new Event('input',{bubbles:true}));});
  await analyze();const renamed=csvRecords(await capture());assert.ok(renamed[0].some(value=>value.includes('红 "A",1')),'CSV preserves comma and quote in the detected color name');assert.equal(await page.locator('#lpSeries .if-chrow').count(),5);
  assert.deepEqual(await sample(35,65),[255,0,0,255],'Changing a channel display color does not recolor the original merged image');

  await page.locator('#ifColorMode').selectOption('rgb');await waitLoaded(3);await analyze();
  assert.equal((await loaded()).length,3);assert.equal(await page.locator('#lpSeries .if-chrow').count(),3);assert.match(await page.locator('#ifColoc').innerText(),/Pearson/);
  const rgbExport=csvRecords(await capture());assert.ok(rgbExport.some(r=>r.includes('pearson_r')),'RGB mode retains descriptive numeric correlation');assert.equal(rgbExport.find(r=>r[0]==='source_mode')?.[1],'rgb');assert.equal(rgbExport.find(r=>r[0]==='analysis_domain')?.[1],'line_profile_rgb_descriptive');
  await page.locator('#ifColorMode').selectOption('auto');await waitLoaded(5);assert.equal((await loaded()).length,5);

  // A second image must replace dimensions and color inventory, not reuse a
  // previous image's resampled dimensions or enabled channels and analysis.
  const redPixel=(x,y)=>x>=8&&x<90&&y>=8&&y<45?[255,0,0]:[0,0,0];
  const red={name:'single-red.png',mimeType:'image/png',buffer:png(100,55,redPixel)};
  await importFile(red);assert.deepEqual(await dims(),{w:100,h:55});assert.equal((await loaded()).length,1);assert.match((await loaded())[0].name,/红/);assert.match(await page.locator('#ifScaleInfo').innerText(),/尚未标定|未标定/);
  assert.match(await page.locator('#ifColoc').innerText(),/尚未|未分析|请.*线|显示颜色沿线分布/);assert.equal(await page.locator('#lpSeries .if-chrow').count(),0,'Replacement clears the previous profile-derived comparison series');
  await line('#ifToolRoi',10,25,88,25);await analyze();assert.equal(await page.locator('#lpSeries .if-chrow').count(),1);

  const twoPixel=(x,y)=>y>=5&&y<55?(x<60?[0,0,255]:[0,255,0]):[0,0,0],twoBytes=png(120,60,twoPixel);
  await importFile({name:'two-colors.png',mimeType:'image/png',buffer:twoBytes});assert.deepEqual(await dims(),{w:120,h:60});assert.equal((await loaded()).length,2);
  const jpegBase64=await page.evaluate(async base64=>{const bytes=Uint8Array.from(atob(base64),c=>c.charCodeAt(0)),image=await createImageBitmap(new Blob([bytes],{type:'image/png'})),canvas=document.createElement('canvas');canvas.width=image.width;canvas.height=image.height;canvas.getContext('2d').drawImage(image,0,0);image.close();return canvas.toDataURL('image/jpeg',.94).split(',')[1];},twoBytes.toString('base64'));
  await importFile({name:'two-colors.jpg',mimeType:'image/jpeg',buffer:Buffer.from(jpegBase64,'base64')});assert.equal((await loaded()).length,2,'JPEG ringing does not become spurious fluorescence colors');
  await importFile({name:'five-colors.tif',mimeType:'image/tiff',buffer:tiff(w,h,pixel)});assert.deepEqual(await dims(),{w,h});assert.equal((await loaded()).length,5,'RGB TIFF uses the same color detector as PNG');
  await importFile({name:'wide-resampled.png',mimeType:'image/png',buffer:png(1600,160,(x,y)=>y>20&&y<140?(x<800?[255,0,0]:[0,255,0]):[0,0,0])});
  const resized=await dims();assert.ok(resized.w<=1400&&Math.abs(resized.w/resized.h-10)<.02,'A large import has consistent display and analysis aspect ratio');assert.equal((await loaded()).length,2);assert.match(await status(),/1600/);assert.match(await status(),/缩放|重采样/,'Resampling is visible rather than silently treated as original pixels');

  await importFile({name:'grayscale.png',mimeType:'image/png',buffer:png(75,30,()=>[120,120,120])});assert.deepEqual(await dims(),{w:75,h:30});assert.equal((await loaded()).length,0,'Gray pixels are not invented as colored fluorophores');assert.deepEqual(await sample(35,20),[120,120,120,255]);assert.match(await status(),/灰|未.*颜色|0.*颜色|颜色.*0/);
  await page.locator('#ifColorMode').selectOption('rgb');await waitLoaded(3);assert.equal((await loaded()).length,3,'A gray file can still be inspected explicitly as RGB values');await page.locator('#ifColorMode').selectOption('auto');await waitLoaded(0);
  const before=await dims(),beforePixel=await sample(35,20),beforeChannels=await state();
  const corrupt={name:'retry.png',mimeType:'image/png',buffer:Buffer.from('invalid image')};await importFile(corrupt,/失败|错误|无效|有效|损坏|无法/);assert.deepEqual(await dims(),before);assert.deepEqual(await sample(35,20),beforePixel);assert.deepEqual(await state(),beforeChannels,'Failed image import preserves the previous usable workspace');
  await importFile({...red,name:'retry.png'});assert.equal((await loaded()).length,1);assert.deepEqual(await dims(),{w:100,h:55});

  // The earlier page ⑤ merged-image workflow continues to work independently.
  await page.getByRole('button',{name:'⑤ IF 合并图定量'}).click();await page.locator('#qFiles').setInputFiles(five);await page.waitForFunction(()=>document.getElementById('qImportStatus').textContent.includes('已导入'));
  await page.locator('#qMeasure').click();await page.waitForFunction(()=>document.getElementById('qStatus').textContent.includes('已加入'));assert.equal(await page.locator('#qResults tbody tr').count(),5);
  await page.locator('#btnModeIF').click();assert.equal((await loaded()).length,1,'Switching pages preserves the current page ③ image');
  assert.deepEqual(dialogs,[],'The expected color workflow does not produce blocking alert dialogs');assert.deepEqual(errors,[],'No renderer errors while importing and analyzing merged colors');
  await page.screenshot({path:path.join(__dirname,'..','preview-coloc-colors.png'),fullPage:true});
  console.log(`PASS (${browserMode?'Edge':process.env.BIOQUANT_EXE?'packaged Electron':'Electron source'}): page ③ automatic visible colors, original-color preview, reset on reimport, PNG/JPEG/RGB TIFF, display-only profiles, RGB descriptive coefficients, CSV metadata, failed-import retry and page ⑤ regression.`);
 }finally{await app.close();for(const file of outputs)if(fs.existsSync(file))fs.unlinkSync(file);fs.rmdirSync(scratch);}
})().catch(error=>{console.error(error);process.exitCode=1;});
