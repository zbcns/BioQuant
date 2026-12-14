// Real merged-image user flow. BIOQUANT_BROWSER=1 uses Edge headless;
// BIOQUANT_EXE must point to the unpacked Electron executable, not its launcher.
const {_electron:electron,chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {deflateSync}=require('node:zlib');

const close=(actual,expected,tolerance=1e-8)=>assert.ok(Number.isFinite(Number(actual))&&Math.abs(Number(actual)-expected)<=tolerance,`${actual} != ${expected}`);
const copy=value=>JSON.parse(JSON.stringify(value));
function parseCsv(text){
 const rows=[],row=[];let quoted=false,value='';text=text.replace(/^\uFEFF/,'');
 for(let i=0;i<text.length;i++){
  const char=text[i];
  if(char==='"'){if(quoted&&text[i+1]==='"'){value+='"';i++;}else quoted=!quoted;}
  else if(char===','&&!quoted){row.push(value);value='';}
  else if((char==='\r'||char==='\n')&&!quoted){row.push(value);rows.push(row.splice(0));value='';if(char==='\r'&&text[i+1]==='\n')i++;}
  else value+=char;
 }
 if(value||row.length){row.push(value);rows.push(row);}
 assert.equal(quoted,false,'Exported CSV quotes are balanced');const [keys,...values]=rows;
 assert.ok(keys?.length,'Export has column headings');
 return values.map(values=>{assert.equal(values.length,keys.length,'CSV record has the same width as its headings');return Object.fromEntries(keys.map((key,i)=>[key,values[i]]));});
}
function crc32(bytes){let crc=0xffffffff;for(const byte of bytes){crc^=byte;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}return (crc^0xffffffff)>>>0;}
function png(w,h,values,{alpha=255}={}){
 const chunk=(name,data)=>{const type=Buffer.from(name),length=Buffer.alloc(4),crc=Buffer.alloc(4);length.writeUInt32BE(data.length);crc.writeUInt32BE(crc32(Buffer.concat([type,data])));return Buffer.concat([length,type,data,crc]);};
 const ihdr=Buffer.alloc(13);ihdr.writeUInt32BE(w);ihdr.writeUInt32BE(h,4);ihdr[8]=8;ihdr[9]=6;
 const raw=Buffer.alloc(h*(1+w*4));for(let y=0;y<h;y++)for(let x=0;x<w;x++){const at=y*(1+w*4)+1+x*4,rgb=values[y*w+x];raw.set([...rgb,alpha],at);}
 return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',ihdr),chunk('IDAT',deflateSync(raw)),chunk('IEND',Buffer.alloc(0))]);
}
function tiffRgb(w,h,values,{bits=16,little=false}={}){
 const entries=[[256,4,[w]],[257,4,[h]],[258,3,[bits,bits,bits]],[259,3,[1]],[262,3,[2]],[273,4,[0]],[274,3,[1]],[277,3,[3]],[278,4,[h]],[279,4,[w*h*3*(bits/8)]],[284,3,[1]],[339,3,[1,1,1]]];
 const entryEnd=8+2+entries.length*12+4,extras=new Map();let next=entryEnd;
 for(const [tag,type,values] of entries)if(values.length*(type===3?2:4)>4){extras.set(tag,next);next+=values.length*(type===3?2:4);}
 entries.find(([tag])=>tag===273)[2][0]=next;
 const result=Buffer.alloc(next+w*h*3*(bits/8)),view=new DataView(result.buffer,result.byteOffset,result.byteLength);
 result[0]=result[1]=little?73:77;view.setUint16(2,42,little);view.setUint32(4,8,little);view.setUint16(8,entries.length,little);
 entries.forEach(([tag,type,values],i)=>{const at=10+i*12;view.setUint16(at,tag,little);view.setUint16(at+2,type,little);view.setUint32(at+4,values.length,little);const data=extras.get(tag)??at+8;if(extras.has(tag))view.setUint32(at+8,data,little);values.forEach((value,j)=>type===3?view.setUint16(data+j*2,value,little):view.setUint32(data+j*4,value,little));});
 values.flat().forEach((value,i)=>bits===16?view.setUint16(next+i*2,value,little):result[next+i]=value);return result;
}
function rawPlane(channel){const bytes=Buffer.from(channel.data,'base64');return channel.bitDepth===8?[...bytes]:Array.from({length:bytes.length/2},(_,i)=>bytes.readUInt16LE(i*2));}

(async()=>{
 const env={...process.env};delete env.ELECTRON_RUN_AS_NODE;
 const browserMode=process.env.BIOQUANT_BROWSER==='1';
 if(!browserMode&&/-Windows\.exe$/i.test(process.env.BIOQUANT_EXE||''))throw Error('Set BIOQUANT_EXE to dist/win-unpacked/BioQuant.exe; the portable launcher cannot forward Playwright injection.');
 const application=browserMode?await chromium.launch({channel:'msedge',headless:true}):await electron.launch({timeout:30000,...(process.env.BIOQUANT_EXE?{executablePath:process.env.BIOQUANT_EXE,args:[]}:{args:[path.join(__dirname,'..','main.cjs')]}),env});
 const scratch=fs.mkdtempSync(path.join(os.tmpdir(),'bioquant-merged-ui-')),outputs=[];let sequence=0;
 try{
  const page=browserMode?await application.newPage({viewport:{width:1680,height:1100},acceptDownloads:true}):await application.firstWindow(),errors=[];let observedDownloads=0;
  page.on('pageerror',error=>errors.push(error.message));page.on('dialog',dialog=>dialog.accept());
  page.on('download',()=>{observedDownloads++;});
  if(!browserMode)await application.evaluate(({session})=>{globalThis.__mergedObservedDownloads=0;session.defaultSession.on('will-download',()=>{globalThis.__mergedObservedDownloads++;});});
  if(browserMode)await page.goto(require('node:url').pathToFileURL(path.join(__dirname,'..','app','index.html')).href);
  await page.waitForSelector('#quantWrap',{state:'attached'});await page.getByRole('button',{name:'⑤ IF 合并图定量'}).click();
  const capture=async id=>{
   const destination=path.join(scratch,`export-${++sequence}.txt`);outputs.push(destination);
   if(browserMode){const waiting=page.waitForEvent('download');await page.locator(id).click();await(await waiting).saveAs(destination);}
   else{
    await application.evaluate(({dialog,session},file)=>{dialog.showSaveDialogSync=()=>file;globalThis.__mergedDownloadState=null;session.defaultSession.once('will-download',(_event,item)=>item.once('done',(_event,state)=>{globalThis.__mergedDownloadState=state;}));},destination);
    await page.locator(id).click();let state;
    for(let i=0;i<200;i++){state=await application.evaluate(()=>globalThis.__mergedDownloadState);if(state)break;await new Promise(resolve=>setTimeout(resolve,25));}
    assert.equal(state,'completed','Native export finishes through the application download handler');
   }
   return fs.readFileSync(destination,'utf8');
  };
  const save=async()=>JSON.parse(await capture('#qSave'));
  const clearStatus=()=>page.locator('#qStatus').evaluate(element=>element.textContent='等待当前操作');
  const waitStatus=async pattern=>{
   await page.waitForFunction(source=>new RegExp(source).test(document.getElementById('qStatus').textContent),pattern,{timeout:10000}).catch(async error=>{throw new Error(await page.locator('#qStatus').innerText(),{cause:error});});
   return page.locator('#qStatus').innerText();
  };
  const load=async(payload,expectedError)=>{await clearStatus();await page.locator('#qProject').setInputFiles({name:'merged-project.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(payload))});const text=await waitStatus('项目已恢复|操作未完成');if(expectedError)assert.match(text,expectedError);else assert.match(text,/项目已恢复/);};
  const imported=async(files,expectedError)=>{await clearStatus();await page.locator('#qFiles').setInputFiles(files);const text=await waitStatus('已导入|操作未完成');if(expectedError)assert.match(text,expectedError);else assert.match(text,/已导入/);assert.equal(await page.locator('#qFiles').inputValue(),'','Input resets after success or failure, allowing a same-name retry');};
  const measure=async(all=false,expectedError)=>{await clearStatus();await page.locator(all?'#qMeasureAll':'#qMeasure').click();const text=await waitStatus('已加入|操作未完成');if(expectedError)assert.match(text,expectedError);else assert.match(text,/已加入/);};
  const setRgb=async(id,mode,value=0)=>{await page.locator('#qChannel').selectOption(id);await page.locator('#qBgMode').selectOption(mode);await page.locator('#qBgValue').fill(String(value));await page.locator('#qBgValue').dispatchEvent('change');};
  const downloadCount=()=>browserMode?observedDownloads:application.evaluate(()=>globalThis.__mergedObservedDownloads);
  const blockedSave=async pattern=>{const before=await downloadCount();await clearStatus();await page.locator('#qSave').click();assert.match(await waitStatus('操作未完成'),pattern);await new Promise(resolve=>setTimeout(resolve,150));assert.equal(await downloadCount(),before,'Invalid settings cannot emit a project file');};
  const setTargetColor=async(index,color)=>page.locator(`#qColors input[aria-label="颜色 ${index}"]`).evaluate((element,value)=>{element.value=value;element.dispatchEvent(new Event('change',{bubbles:true}));},color);

  assert.equal(await page.locator('#quantWrap input[type=file]').count(),2,'Only the merged-image input and JSON project input are offered');
  assert.equal(await page.locator('#qReference').count(),0);assert.equal(await page.locator('#qImportStart').count(),0);
  const w=50,h=20,palette=[[0,0,255],[0,255,0],[255,0,0],[255,255,0],[255,0,255]],values=Array.from({length:w*h},(_,i)=>palette[Math.floor(i%w/10)]);
  const file={name:'merge "five",1.png',mimeType:'image/png',buffer:png(w,h,values)};
  await imported(file);
  assert.match(await page.locator('#qImportStatus').innerText(),/merge.*five.*50 × 20/);
  assert.equal(await page.locator('#qCanvas').getAttribute('width'),'50');assert.equal(await page.locator('#qCanvas').getAttribute('height'),'20');
  const shown=await page.locator('#qCanvas').evaluate(canvas=>[...canvas.getContext('2d').getImageData(15,16,1,1).data]);
  assert.deepEqual(shown,[0,255,0,255],'A merged image is actually displayed immediately after import');
  const untouched=await save();assert.equal(untouched.version,4);assert.equal(untouched.fields.length,1);assert.deepEqual(untouched.fields[0].rois,[{x:0,y:0,w,h}]);
  assert.equal(untouched.fields[0].channels.length,3,'Rendered image has only real RGB components, not invented five raw channels');
  assert.equal(untouched.fields[0].autoROI,true);
  await page.locator('#qRoi').click();await page.locator('#qCanvas').scrollIntoViewIfNeeded();const box=await page.locator('#qCanvas').boundingBox();
  await page.mouse.move(box.x+box.width*5.25/w,box.y+box.height*5.25/h);await page.mouse.down();await page.mouse.move(box.x+box.width*25.25/w,box.y+box.height*15.25/h);await page.mouse.up();
  const drawn=await save();assert.equal(drawn.fields[0].rois.length,1,'First hand-drawn ROI replaces the default full-image ROI instead of duplicating it');assert.deepEqual(drawn.fields[0].rois[0],{x:5,y:5,w:21,h:11});assert.equal(drawn.fields[0].autoROI,false);
  await page.locator('#qFull').click();const fullAgain=await save();assert.equal(fullAgain.fields[0].autoROI,true);assert.deepEqual(fullAgain.fields[0].rois,[{x:0,y:0,w,h}]);
  await measure();const first=await save(),firstRows=parseCsv(await capture('#qExport'));
  assert.equal(firstRows.length,5);assert.ok(firstRows.every(row=>row.kind==='color'));
  assert.equal(new Set(firstRows.map(row=>row.color)).size,5);
  for(const row of firstRows){close(row.colorPixels,200);close(row.colorPercent,20);close(row.displayMean,255);assert.equal(row.sourceKind,'display-color');}
  await page.locator('#qGain').evaluate(element=>{element.value='3';element.dispatchEvent(new Event('input',{bubbles:true}));});
  await measure();const brighter=parseCsv(await capture('#qExport'));
  assert.deepEqual(brighter.slice(5).map(row=>[row.colorPixels,row.colorPercent,row.displayMean]),firstRows.map(row=>[row.colorPixels,row.colorPercent,row.displayMean]),'Display gain cannot change quantitative color area or source brightness');
  await page.locator('#qDelete').click();assert.deepEqual((await save()).rows,first.rows,'Undo removes the complete last measurement batch');

  await page.locator('#qMode').selectOption('rgb');assert.equal(await page.locator('#qRgbControls').isVisible(),true);assert.equal(await page.locator('#qColorControls').isVisible(),false);
  for(const [id,value] of [['R',10],['G',20],['B',30]])await setRgb(id,'manual',value);
  await measure();const rgbSaved=await save(),rgbRows=parseCsv(await capture('#qExport')).filter(row=>row.kind==='rgb');
  assert.equal(rgbRows.length,3);for(const [id,mean,bg,ctcf,percent] of [['R',153,10,143000,60],['G',102,20,82000,40],['B',102,30,72000,40]]){const row=rgbRows.find(row=>row.component===id);assert.ok(row);close(row.mean,mean);close(row.background,bg);close(row.ctcf,ctcf);close(row.positivePercent,percent);}
  await load(rgbSaved);const reopened=await save();assert.deepEqual(reopened.rows,rgbSaved.rows);assert.deepEqual(reopened.objects,rgbSaved.objects);assert.equal(reopened.fields[0].rgba,rgbSaved.fields[0].rgba);assert.deepEqual(reopened.fields[0].channels.map(c=>c.data),rgbSaved.fields[0].channels.map(c=>c.data));
  const methods=await capture('#qMethods');assert.match(methods,/HSV/);assert.match(methods,/CTCF/);assert.match(methods,/不能恢复/);const metadata=JSON.parse(methods.match(/```json\s*([\s\S]*?)```/)[1]);assert.equal(metadata.input,'merged-image');assert.equal(metadata.rows.length,8);assert.equal(metadata.fields[0].settings.rgb.B.bgValue,30);

  // Multiple views from a biological sample share its n. Names are provenance,
  // so a different image filename must not split an otherwise identical analysis.
  const sampleProject=copy(rgbSaved);sampleProject.rows=[];sampleProject.objects=[];sampleProject.fields[0].sample='animal-1';sampleProject.fields[0].acquisition='same exposure / export';
  const second=copy(sampleProject.fields[0]);second.id='second-view';second.name='second-view.png';second.source.name='second-view.png';sampleProject.fields.push(second);
  await load(sampleProject);await page.locator('#qMetric').selectOption('correctedMean');await measure(true);
  let samples=parseCsv(await capture('#qSampleCsv'));assert.equal(samples.length,3);assert.ok(samples.every(row=>row.sample==='animal-1'&&row.ROI_measurements==='2'));
  let groups=parseCsv(await capture('#qSummaryCsv'));assert.ok(groups.every(row=>row.biological_n==='1'));
  const third=copy(second);third.id='third-sample';third.name='animal-2-view.png';third.source.name=third.name;third.sample='animal-2';sampleProject.fields.push(third);
  await load(sampleProject);await measure(true);groups=parseCsv(await capture('#qSummaryCsv'));assert.equal(groups.length,3);assert.ok(groups.every(row=>row.biological_n==='2'));
  const invalidBatch=copy(sampleProject);invalidBatch.fields[1].rois=[];invalidBatch.fields[1].autoROI=false;await load(invalidBatch);await measure(true,/请先圈选 ROI/);assert.equal((await save()).rows.length,0,'A bad view prevents every partial write in a bulk measurement');

  // Errors preserve the loaded workspace and always restore file input state.
  await load(rgbSaved);const beforeFailure=await save();
  const transparent={name:'retry.png',mimeType:'image/png',buffer:png(2,2,Array(4).fill([255,0,0]),{alpha:128})};
  await imported(transparent,/透明/);await imported(transparent,/透明/);
  let unchanged=await save();assert.equal(unchanged.fields.length,beforeFailure.fields.length);assert.deepEqual(unchanged.rows,beforeFailure.rows);assert.equal(unchanged.fields[0].rgba,beforeFailure.fields[0].rgba);
  await imported([{name:'valid-before-error.png',mimeType:'image/png',buffer:file.buffer},transparent],/透明/);assert.equal((await save()).fields.length,beforeFailure.fields.length,'Import batch validation is atomic');
  await imported({name:'broken.png',mimeType:'image/png',buffer:Buffer.from('invalid png')},/PNG/);assert.equal((await save()).fields.length,beforeFailure.fields.length);
  await imported({name:'retry.png',mimeType:'image/png',buffer:png(2,2,Array(4).fill([255,0,0]))});assert.equal((await save()).fields.length,beforeFailure.fields.length+1);
  await page.evaluate(()=>{globalThis.__originalMergedImageBitmap=globalThis.createImageBitmap;globalThis.createImageBitmap=async()=>{throw Error('forced bitmap rejection');};});
  await imported({name:'fallback.png',mimeType:'image/png',buffer:png(2,2,Array(4).fill([0,0,255]))});
  await page.evaluate(()=>{globalThis.createImageBitmap=globalThis.__originalMergedImageBitmap;delete globalThis.__originalMergedImageBitmap;});
  assert.deepEqual(rawPlane((await save()).fields.at(-1).channels[2]),[255,255,255,255],'HTML image decoder fallback also imports native RGB values');

  const jpegData=await page.evaluate(()=>{const canvas=document.createElement('canvas');canvas.width=8;canvas.height=8;const context=canvas.getContext('2d');context.fillStyle='rgb(80,140,200)';context.fillRect(0,0,8,8);return canvas.toDataURL('image/jpeg',1).split(',')[1];});
  await imported({name:'merged.jpg',mimeType:'image/jpeg',buffer:Buffer.from(jpegData,'base64')});const jpeg=(await save()).fields.at(-1);assert.equal(jpeg.source.format,'JPEG');assert.match(jpeg.source.warnings.join(' '),/JPEG/);jpeg.channels.forEach((c,i)=>close(rawPlane(c)[0],[80,140,200][i],3));

  // TIFF imports pass through the browser's actual bundled codec, preserving
  // 16-bit RGB rather than measuring its scaled preview.
  const values8=[[10,20,30],[40,50,60],[70,80,90],[100,110,120]],values16=values8.map(rgb=>rgb.map(v=>v*100));
  await imported({name:'rgb8.tif',mimeType:'image/tiff',buffer:tiffRgb(2,2,values8,{bits:8,little:true})});
  const tiff8Saved=await save();assert.deepEqual(tiff8Saved.fields.at(-1).channels.map(rawPlane),[[10,40,70,100],[20,50,80,110],[30,60,90,120]]);
  await page.locator('#qMode').selectOption('rgb');for(const id of ['R','G','B'])await setRgb(id,'none');await measure();
  let tiffRows=(await save()).rows.filter(row=>row.image==='rgb8.tif');assert.equal(tiffRows.length,3);tiffRows.forEach((row,i)=>close(row.mean,[55,65,75][i]));
  await imported({name:'rgb16-MM.tif',mimeType:'image/tiff',buffer:tiffRgb(2,2,values16,{bits:16,little:false})});
  const tiff16Saved=await save(),nativeField=tiff16Saved.fields.at(-1);assert.equal(nativeField.channels[0].bitDepth,16);assert.deepEqual(nativeField.channels.map(rawPlane),[[1000,4000,7000,10000],[2000,5000,8000,11000],[3000,6000,9000,12000]]);
  await page.locator('#qMode').selectOption('rgb');await measure();tiffRows=(await save()).rows.filter(row=>row.image==='rgb16-MM.tif');assert.equal(tiffRows.length,3);tiffRows.forEach((row,i)=>{close(row.mean,[5500,6500,7500][i]);close(row.integrated,[22000,26000,30000][i]);});

  const polygonProject=copy(tiff8Saved);polygonProject.fields=[copy(tiff8Saved.fields.at(-1))];polygonProject.active=0;polygonProject.rows=[];polygonProject.objects=[];
  const pf=polygonProject.fields[0];pf.settings.mode='rgb';pf.scale=.5;pf.autoROI=false;pf.rois=[{points:[{x:0,y:0},{x:2,y:0},{x:2,y:1},{x:1,y:1},{x:1,y:2},{x:0,y:2}]}];pf.backgrounds=[{x:1,y:1,w:1,h:1}];pf.exclusions=[{x:1,y:0,w:1,h:1}];for(const id of ['R','G','B'])pf.settings.rgb[id]={bgMode:'roi',bgValue:0,positiveThreshold:0};
  await load(polygonProject);await measure();const polygonRows=parseCsv(await capture('#qExport'));assert.equal(polygonRows.length,3);polygonRows.forEach((row,i)=>{close(row.pixels,2);close(row.background,[100,110,120][i]);close(row.ctcf,-120);close(row.area,.5);close(row.positivePercent,0);assert.equal(row.roiShape,'polygon');});

  const reference=Buffer.from(values8.flatMap(rgb=>[...rgb,255])).toString('base64'),old={format:'BioQuant-IF',version:3,active:0,fields:[{id:'reference-only',name:'old-reference.png',w:2,h:2,channels:[],reference:{rgba:reference},rois:[{x:0,y:0,w:2,h:2}],backgrounds:[],exclusions:[],sample:'old-sample',group:'control',acquisition:'legacy'}],rows:[{sample:'old-sample',group:'control',channel:'old independent measurement',kind:'channel'}],objects:[]};
  await load(old);const migrated=await save();assert.equal(migrated.version,4);assert.equal(migrated.fields[0].rgba,reference);assert.deepEqual(migrated.fields[0].channels.map(rawPlane),[[10,40,70,100],[20,50,80,110],[30,60,90,120]]);assert.equal(migrated.rows.length,0);assert.equal(migrated.legacyRows.length,1,'Old quantitative records remain history rather than being relabeled as merged-image results');
  const independentOnly=copy(old);delete independentOnly.fields[0].reference;await load(independentOnly,/没有已保存的合并图/);assert.equal((await save()).fields[0].rgba,reference,'Unsupported old project leaves the active merged-image project intact');

  // Target identity cannot be lost when the user gives two visible colors the
  // same display name. Corrupt source/preview or invalid analysis settings must
  // be rejected before they create or replace a project.
  const nameProject=copy(first);nameProject.rows=[];nameProject.objects=[];await load(nameProject);await page.locator('#qMetric').selectOption('colorPercent');
  for(const index of [1,2]){await page.locator(`#qColors input[aria-label="颜色 ${index} 名称"]`).fill('同名显示颜色');await page.locator(`#qColors input[aria-label="颜色 ${index} 名称"]`).dispatchEvent('change');}
  await measure();const namedGroups=parseCsv(await capture('#qSummaryCsv'));assert.equal(namedGroups.length,5,'Two identically named colors remain separate groups');const duplicateNames=namedGroups.filter(row=>row.channel==='同名显示颜色');assert.equal(duplicateNames.length,2);assert.equal(new Set(duplicateNames.map(row=>row.condition_id)).size,2);assert.equal(new Set(duplicateNames.map(row=>JSON.parse(row.condition_parameters).targetId)).size,2);
  const validBeforeCorruption=await save(),tampered=copy(validBeforeCorruption),tamperedRed=Buffer.from(tampered.fields[0].channels[0].data,'base64');tamperedRed[0]=255;tampered.fields[0].channels[0].data=tamperedRed.toString('base64');
  await load(tampered,/预览.*原始分量不一致/);const afterCorruption=await save();assert.equal(afterCorruption.fields[0].rgba,validBeforeCorruption.fields[0].rgba);assert.equal(afterCorruption.fields[0].channels[0].data,validBeforeCorruption.fields[0].channels[0].data);assert.deepEqual(afterCorruption.rows,validBeforeCorruption.rows,'Rejected source/preview mismatch preserves the existing analysis');
  const brokenNuclei=copy(validBeforeCorruption);brokenNuclei.fields[0].settings.minArea=0;await load(brokenNuclei,/核候选参数/);assert.deepEqual((await save()).rows,validBeforeCorruption.rows);
  for(const invalidColor of ['#000000','#ffffff','#00ff00']){
   await setTargetColor(1,invalidColor);await blockedSave(invalidColor==='#00ff00'?/相同的色相/:/没有可匹配的色相/);
   await setTargetColor(1,'#0000ff');const recovered=await save();assert.equal(recovered.fields[0].settings.targets[0].color,'#0000ff','Correcting an invalid color restores a valid save immediately');assert.deepEqual(recovered.rows,validBeforeCorruption.rows);
  }

  const nuclearValues=Array.from({length:15*7},()=>[0,0,0]);for(const start of [2,6,10])for(let y=2;y<4;y++)for(let x=start;x<start+2;x++)nuclearValues[y*15+x]=[0,0,200];
  await imported({name:'nuclei-merged.png',mimeType:'image/png',buffer:png(15,7,nuclearValues)});
  await page.locator('#qCount').evaluate(button=>{button.closest('details').open=true;});await page.locator('#qNuclear').selectOption('B');await page.locator('#qNuclearThreshold').fill('100');await page.locator('#qMinArea').fill('1');await page.locator('#qMaxArea').fill('100');await page.locator('#qMaxArea').dispatchEvent('change');
  await page.locator('#qCount').click();await page.waitForFunction(()=>document.getElementById('qCounts').textContent.includes('3 个核候选'));await page.locator('#qIncludeCells').check();await measure();
  const candidates=parseCsv(await capture('#qObjectCsv'));assert.equal(candidates.length,3);for(const candidate of candidates){close(candidate.pixels,4);close(candidate.nuclearMean,200);assert.equal(candidate.excluded,'false');}
  assert.deepEqual(errors,[],'Merged import and all measurement/export workflows have no browser runtime errors');
  await page.screenshot({path:path.join(__dirname,'..','preview-merged.png'),fullPage:true});
  console.log(`PASS (${browserMode?'Edge':process.env.BIOQUANT_EXE?'packaged Electron':'Electron source'}): one merged-image input, immediate display/default ROI, five visible colors, RGB correction, PNG/JPEG/native 8/16-bit RGB TIFF, decoder fallback/retry, atomic batches, polygon/background measurement, v4 round-trip, legacy reference migration, biological n and nuclear candidates.`);
 }finally{await application.close();for(const output of outputs)if(fs.existsSync(output))fs.unlinkSync(output);fs.rmdirSync(scratch);}
})().catch(error=>{console.error(error);process.exitCode=1;});
