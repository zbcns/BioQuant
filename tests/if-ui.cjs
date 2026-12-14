// Run with BIOQUANT_BROWSER=1 for Edge, or BIOQUANT_EXE for a packaged Electron app.
const {_electron:electron,chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {deflateSync}=require('node:zlib');

function parseCsv(text){
 const records=[],record=[];let value='',quoted=false;
 text=text.replace(/^\uFEFF/,'');
 for(let i=0;i<text.length;i++){
  const ch=text[i];
  if(ch==='"'){
   if(quoted&&text[i+1]==='"'){value+='"';i++;}else quoted=!quoted;
  }else if(ch===','&&!quoted){record.push(value);value='';}
  else if((ch==='\r'||ch==='\n')&&!quoted){
   record.push(value);records.push(record.splice(0));value='';
   if(ch==='\r'&&text[i+1]==='\n')i++;
  }else value+=ch;
 }
 if(value||record.length){record.push(value);records.push(record);}
 assert.equal(quoted,false,'CSV has balanced escaped quotes');
 const [headers,...rows]=records;
 return rows.map(row=>{
  assert.equal(row.length,headers.length,'CSV records match the header width');
  return Object.fromEntries(headers.map((header,i)=>[header,row[i]]));
 });
}

function crc32(bytes){
 let crc=0xffffffff;
 for(const byte of bytes){crc^=byte;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}
 return (crc^0xffffffff)>>>0;
}

// A complete 1×1 RGBA PNG tests import validation before browser bit-depth conversion.
function pngFixture(bitDepth,alpha){
 const chunk=(name,data)=>{
  const type=Buffer.from(name),size=Buffer.alloc(4),crc=Buffer.alloc(4);
  size.writeUInt32BE(data.length);crc.writeUInt32BE(crc32(Buffer.concat([type,data])));
  return Buffer.concat([size,type,data,crc]);
 };
 const header=Buffer.alloc(13);header.writeUInt32BE(1,0);header.writeUInt32BE(1,4);
 header[8]=bitDepth;header[9]=6;
 const scanline=Buffer.alloc(1+4*bitDepth/8);
 if(bitDepth===8)scanline.set([10,20,30,alpha],1);
 else [2560,5120,7680,alpha].forEach((v,i)=>scanline.writeUInt16BE(v,1+i*2));
 return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),chunk('IDAT',deflateSync(scanline)),chunk('IEND',Buffer.alloc(0))]);
}

function closeTo(actual,expected,tolerance=1e-12){
 assert.ok(Number.isFinite(Number(actual))&&Math.abs(Number(actual)-expected)<=tolerance,`Expected ${actual} to be within ${tolerance} of ${expected}`);
}

async function tableRecords(page,selector){
 const table=page.locator(selector),headers=await table.locator('tr').first().locator('th').allTextContents();
 const rows=await table.locator('tr').all();
 const records=[];
 for(const row of rows){
  const values=await row.locator('td').allTextContents();
  if(values.length)records.push(Object.fromEntries(headers.map((header,i)=>[header,values[i]])));
 }
 return records;
}

(async()=>{
 const env={...process.env};delete env.ELECTRON_RUN_AS_NODE;
 const browserMode=process.env.BIOQUANT_BROWSER==='1';
 if(!browserMode&&/-Windows\.exe$/i.test(process.env.BIOQUANT_EXE||''))throw new Error('Playwright cannot inject through the portable launcher. Set BIOQUANT_EXE to dist/win-unpacked/BioQuant.exe.');
 const application=browserMode?await chromium.launch({channel:'msedge',headless:true}):await electron.launch({timeout:30000,...(process.env.BIOQUANT_EXE?{executablePath:process.env.BIOQUANT_EXE,args:[]}:{args:[path.join(__dirname,'..','main.cjs')]}),env});
 const scratch=fs.mkdtempSync(path.join(os.tmpdir(),'bioquant-if-ui-'));
 const outputs=[];let exportIndex=0;
 try{
  const page=browserMode?await application.newPage({viewport:{width:1600,height:1100},acceptDownloads:true}):await application.firstWindow();
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  if(browserMode)await page.goto(require('node:url').pathToFileURL(path.join(__dirname,'..','app','index.html')).href);
  await page.waitForSelector('#quantWrap',{state:'attached'});
  await page.getByRole('button',{name:'⑤ 免疫荧光定量 / 细胞计数'}).click();

  const capture=async button=>{
   const destination=path.join(scratch,`export-${++exportIndex}.txt`);outputs.push(destination);
   if(browserMode){
    const pending=page.waitForEvent('download');await page.locator(button).click();
    await(await pending).saveAs(destination);
   }else{
    await application.evaluate(({dialog,session},file)=>{
     dialog.showSaveDialogSync=()=>file;
     globalThis.__bioQuantTestDownloadState=null;
     session.defaultSession.once('will-download',(_event,item)=>item.once('done',(_event,state)=>{globalThis.__bioQuantTestDownloadState=state;}));
    },destination);
    await page.locator(button).click();
    let state=null;
    for(let i=0;i<200;i++){
     state=await application.evaluate(()=>globalThis.__bioQuantTestDownloadState);
     if(state)break;
     await new Promise(resolve=>setTimeout(resolve,25));
    }
    assert.equal(state,'completed','Electron download completes through the real export flow');
   }
   return fs.readFileSync(destination,'utf8');
  };

  const loadProject=async(payload,replace=false)=>{
   if(replace)page.once('dialog',dialog=>dialog.accept());
   await page.locator('#qProject').setInputFiles({name:'test-project.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(payload))});
   await page.waitForFunction(()=>document.getElementById('qStatus').textContent.includes('项目已恢复'));
  };
  const pixelValues=[[10,10],[20,40],[30,20],[40,50],[2,10],[4,10],[6,10],[8,10]];
  const rgba=Buffer.from(pixelValues.flatMap(([a,b])=>[a,b,0,255]));
  const fixture={format:'BioQuant-IF',version:1,active:0,images:[{name:'fixture "A",1.png',w:4,h:2,data:rgba.toString('base64'),rois:[{x:0,y:0,w:4,h:1}],bg:{x:0,y:1,w:4,h:1},exclusions:[]}],rows:[],fields:{qSample:'animal-1',qGroup:'control',qChannel:'0',qBgMode:'roi',qMinThr:'0',qMaxThr:'255',qThresholdSource:'raw',qScale:''},excludeEdge:true};
  await loadProject(fixture);
  assert.equal(await page.locator('#qImages option').count(),1);
  assert.equal(await page.locator('#qResults tbody tr').count(),0);
  await page.locator('#qBgMode').selectOption('roi');
  await page.locator('#qChannel').selectOption('0');
  await page.locator('#qColoc').check();
  await page.locator('#qColocB').selectOption('1');
  await page.locator('#qColocThrA').fill('15');
  await page.locator('#qColocThrB').fill('15');
  await page.locator('#qAcquisition').fill('batch-1; exposure 100 ms');
  await page.locator('#qMeasure').click();

  const displayed=(await tableRecords(page,'#qResults table'))[0];
  assert.ok(displayed,'Legacy project produces a measurement through the UI');
  closeTo(displayed['背景均值'],5);
  closeTo(displayed['二维 Pearson r'],Math.sqrt(.5),.00005);
  closeTo(displayed['tM1 A→B'],35/60,.00005);
  closeTo(displayed['tM2 B→A'],40/70,.00005);
  closeTo(displayed['双阳面积 %'],25);
  assert.match(await page.locator('#qQuality').innerText(),/B 背景：10/);

  const csv=parseCsv(await capture('#qExport'));
  assert.equal(csv.length,1);
  assert.equal(csv[0].image,fixture.images[0].name,'CSV round-trips image names containing commas and quotes');
  closeTo(csv[0].background,5);
  closeTo(csv[0].pearsonR,Math.sqrt(.5));
  closeTo(csv[0].tM1,35/60);
  closeTo(csv[0].tM2,40/70);
  closeTo(csv[0].overlapPercent,25);
  closeTo(JSON.parse(csv[0].backgroundStatsB).mean,10);
  assert.equal(JSON.parse(csv[0].colocalization).pixels,4);
  assert.deepEqual(JSON.parse(csv[0].backgroundRegions),[fixture.images[0].bg]);

  const saved=JSON.parse(await capture('#qSave'));
  assert.equal(saved.version,2);
  assert.equal(saved.softwareVersion,'0.2.0');
  assert.equal(saved.coloc,true);
  assert.deepEqual(saved.images[0].backgrounds,[fixture.images[0].bg],'Legacy background migrates to the multiple-background representation');
  assert.equal(saved.images[0].data,fixture.images[0].data,'Project preserves original RGBA pixels');
  assert.equal(saved.rows.length,1);
  closeTo(saved.rows[0].backgroundStats.mean,5);
  closeTo(saved.rows[0].backgroundStatsB.mean,10);
  closeTo(saved.rows[0].tM1,35/60);

  const methods=await capture('#qMethods');
  assert.match(methods,/CTCF = Σ I_raw − N × mean\(background\)/);
  assert.match(methods,/tM1 = Σ\[A_i/);
  const methodMetadata=JSON.parse(methods.match(/```json\s*([\s\S]*?)```/)[1]);
  assert.equal(methodMetadata.measurementCount,1);
  assert.equal(methodMetadata.measurements[0].settings.colocThrA,15);
  assert.equal(methodMetadata.measurements[0].settings.colocThrB,15);
  closeTo(methodMetadata.measurements[0].backgroundStatsB.mean,10);

  await page.locator('#qDelete').click();
  assert.equal(await page.locator('#qResults tbody tr').count(),0);
  await page.locator('#qColocThrA').fill('77');
  await page.locator('#qColoc').uncheck();
  await page.locator('#qSample').fill('unsaved-temporary-sample');
  await loadProject(saved,true);
  assert.equal(await page.locator('#qResults tbody tr').count(),1);
  assert.equal(await page.locator('#qColoc').isChecked(),true);
  assert.equal(await page.locator('#qSample').inputValue(),'animal-1');
  assert.equal(await page.locator('#qColocThrA').inputValue(),'15');
  assert.equal(await page.locator('#qColocThrB').inputValue(),'15');
  const restored=JSON.parse(await capture('#qSave'));
  assert.deepEqual(restored.rows,saved.rows,'Version 2 round-trip preserves all measured values and provenance');
  assert.deepEqual(restored.images[0].backgrounds,saved.images[0].backgrounds);

  await page.locator('#qMetric').selectOption('tM1');
  await page.locator('#qMeasure').click();
  let summary=await tableRecords(page,'#qSummary table');
  assert.equal(summary.length,1);
  assert.equal(summary[0]['样本 n'],'1','Repeated fields do not inflate biological n');
  const samples=parseCsv(await capture('#qSampleCsv'));
  assert.equal(samples.length,1);
  assert.equal(samples[0].ROI_measurements,'2');
  closeTo(samples[0].sample_mean,35/60);

  await page.locator('#qSample').fill('animal-2');
  await page.locator('#qMeasure').click();
  summary=await tableRecords(page,'#qSummary table');
  assert.equal(summary.length,1);
  assert.equal(summary[0]['样本 n'],'2');
  await page.locator('#qAcquisition').fill('batch-2; exposure 100 ms');
  await page.locator('#qMeasure').click();
  summary=await tableRecords(page,'#qSummary table');
  assert.deepEqual(summary.map(r=>r['样本 n']).sort(),['1','2'],'Different acquisition records are summarized separately');
  await page.locator('#qColocThrA').fill('25');
  await page.locator('#qMeasure').click();
  summary=await tableRecords(page,'#qSummary table');
  assert.deepEqual(summary.map(r=>r['样本 n']).sort(),['1','1','2'],'Different tManders thresholds are summarized separately');
  const groups=parseCsv(await capture('#qSummaryCsv'));
  assert.equal(groups.length,3);
  assert.equal(new Set(groups.map(g=>g.condition_id)).size,3);
  assert.deepEqual(groups.map(g=>JSON.parse(g.condition_parameters).thresholdA).sort(),[15,15,25]);
  await page.locator('#qMetric').selectOption('pearsonR');
  assert.equal((await tableRecords(page,'#qSummary table')).length,2,'Threshold changes do not split the threshold-independent Pearson metric');

  const rowCount=await page.locator('#qResults tbody tr').count();
  await page.locator('#qUndoBg').click();
  await page.locator('#qMeasure').click();
  assert.match(await page.locator('#qStatus').innerText(),/操作未完成.*添加无信号背景区/);
  assert.equal(await page.locator('#qResults tbody tr').count(),rowCount,'Missing background never adds partial measurements');
  await page.locator('#qColocB').selectOption('0');
  await page.locator('#qMeasure').click();
  assert.match(await page.locator('#qStatus').innerText(),/两个不同的 R \/ G \/ B 通道/);
  assert.equal(await page.locator('#qResults tbody tr').count(),rowCount);

  await page.locator('#qFiles').setInputFiles({name:'transparent.png',mimeType:'image/png',buffer:pngFixture(8,128)});
  await page.waitForFunction(()=>document.getElementById('qStatus').textContent.includes('透明或半透明'));
  assert.equal(await page.locator('#qImages option').count(),1,'Transparent image is rejected before it enters the workspace');
  await page.locator('#qFiles').setInputFiles({name:'native-16bit.png',mimeType:'image/png',buffer:pngFixture(16,65535)});
  await page.waitForFunction(()=>document.getElementById('qStatus').textContent.includes('高位深 PNG'));
  assert.equal(await page.locator('#qImages option').count(),1,'16-bit PNG is rejected instead of silently converting to 8-bit');
  assert.equal(await page.locator('#qResults tbody tr').count(),rowCount);
  assert.deepEqual(errors,[]);
  console.log(`PASS (${browserMode?'Edge':process.env.BIOQUANT_EXE?'packaged Electron':'Electron source'}): v1→v2 migration, independent A/B backgrounds, 2D Pearson/tManders, CSV/method exports, project round-trip, biological n/condition grouping, missing-background/same-channel guards, transparent/16-bit PNG rejection.`);
 }finally{
  await application.close();
  for(const file of outputs)if(fs.existsSync(file))fs.unlinkSync(file);
  fs.rmdirSync(scratch);
 }
})().catch(error=>{console.error(error);process.exitCode=1;});
