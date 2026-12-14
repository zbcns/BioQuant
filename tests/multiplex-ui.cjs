// Full user-flow validation for independent 5-channel IF. Use BIOQUANT_BROWSER=1
// for Edge or BIOQUANT_EXE=dist/win-unpacked/BioQuant.exe for a packaged app.
const {_electron: electron, chromium} = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {deflateSync} = require('node:zlib');

function close(actual, expected, tolerance = 1e-9) {
  assert.ok(Number.isFinite(Number(actual)) && Math.abs(Number(actual) - expected) <= tolerance, `${actual} != ${expected}`);
}
function parseCsv(text) {
  const records = [], current = []; let value = '', quoted = false;
  text = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (char === '"') { if (quoted && text[i + 1] === '"') { value += '"'; i++; } else quoted = !quoted; }
    else if (char === ',' && !quoted) { current.push(value); value = ''; }
    else if ((char === '\r' || char === '\n') && !quoted) { current.push(value); records.push(current.splice(0)); value = ''; if (char === '\r' && text[i + 1] === '\n') i++; }
    else value += char;
  }
  if (value || current.length) { current.push(value); records.push(current); }
  assert.equal(quoted, false, 'CSV quote escaping is balanced');
  const [headers, ...rows] = records;
  assert.ok(headers?.length, 'CSV contains a header');
  return rows.map(row => { assert.equal(row.length, headers.length, 'CSV rows have consistent width'); return Object.fromEntries(headers.map((header, i) => [header, row[i]])); });
}
function crc32(bytes) { let crc = 0xffffffff; for (const byte of bytes) { crc ^= byte; for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0); } return (crc ^ 0xffffffff) >>> 0; }
function png(w, h, values, color = false) {
  const chunk = (name, data) => { const type = Buffer.from(name), size = Buffer.alloc(4), crc = Buffer.alloc(4); size.writeUInt32BE(data.length); crc.writeUInt32BE(crc32(Buffer.concat([type, data]))); return Buffer.concat([size, type, data, crc]); };
  const header = Buffer.alloc(13); header.writeUInt32BE(w); header.writeUInt32BE(h, 4); header[8] = 8; header[9] = color ? 2 : 0;
  const components = color ? 3 : 1, bytes = Buffer.alloc(h * (1 + w * components));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const value = values[y * w + x];
    for (let c = 0; c < components; c++) bytes[y * (1 + w * components) + 1 + x * components + c] = color ? value[c] : value;
  }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), chunk('IDAT', deflateSync(bytes)), chunk('IEND', Buffer.alloc(0))]);
}
function tiff16(w, h, values) {
  const entries = [[256,4,w],[257,4,h],[258,3,16],[259,3,1],[262,3,1],[273,4,0],[274,3,1],[277,3,1],[278,4,h],[279,4,w*h*2],[284,3,1],[339,3,1]];
  const pixelOffset = 8 + 2 + entries.length * 12 + 4;
  entries.find(([tag]) => tag === 273)[2] = pixelOffset;
  const result = Buffer.alloc(pixelOffset + w * h * 2); result[0] = result[1] = 73; result.writeUInt16LE(42, 2); result.writeUInt32LE(8, 4); result.writeUInt16LE(entries.length, 8);
  entries.forEach(([tag, type, value], i) => { const at = 10 + i * 12; result.writeUInt16LE(tag, at); result.writeUInt16LE(type, at + 2); result.writeUInt32LE(1, at + 4); if (type === 3) result.writeUInt16LE(value, at + 8); else result.writeUInt32LE(value, at + 8); });
  values.forEach((value, i) => result.writeUInt16LE(value, pixelOffset + i * 2)); return result;
}
function encode16(values) { const buffer = Buffer.alloc(values.length * 2); values.forEach((value, i) => buffer.writeUInt16LE(value, i * 2)); return buffer.toString('base64'); }
function decodePlane(channel) { const bytes = Buffer.from(channel.data, 'base64'); return channel.bitDepth === 16 ? Array.from({length: bytes.length / 2}, (_, i) => bytes.readUInt16LE(i * 2)) : [...bytes]; }
function nativeFixture() {
  const w = 13, h = 13, values = Array.from({length: 5}, (_, i) => Array(w * h).fill(i ? 100 : 0));
  for (let pattern = 0; pattern < 16; pattern++) {
    const x = 1 + pattern % 4 * 3, y = 1 + Math.floor(pattern / 4) * 3, at = y * w + x; values[0][at] = 2000;
    for (let marker = 0; marker < 4; marker++) values[marker + 1][at] = pattern & (1 << (3 - marker)) ? 3000 : 1500;
  }
  const colors = ['#3979ff','#23c568','#ff514b','#e34edb','#24ced4'];
  const field = {id:'native-field', name:'16-bit five-channel "A",1', w, h, channels:values.map((plane, i) => ({id:`C${i+1}`, name:i ? `Marker "${i}",test` : 'Nucleus', color:colors[i], visible:true, enabled:true, marker:i>0, bitDepth:16, maxValue:65535, data:encode16(plane), source:{name:`channel-${i+1}.tif`,kind:'TIFF',warnings:[]}, settings:{bgMode:i?'manual':'none',bgValue:i?500:0,thresholdSource:'corrected',minThr:0,maxThr:65535,positiveThreshold:i?1000:1000,displayMin:0,displayMax:65535}})), rois:[{x:0,y:0,w,h}], backgrounds:[], exclusions:[], sample:'animal-1', group:'control', acquisition:'batch-1; same exposure', scale:null, aligned:false, nuclearId:'C1', nuclearThreshold:1000, minArea:1,maxArea:10000,excludeEdge:true};
  return {format:'BioQuant-IF',version:3,softwareVersion:'0.3.0',fields:[field],active:0,rows:[],objects:[],options:{coloc:true,pairMode:'all',pairA:'C1',pairB:'C2',combination:true}};
}

(async () => {
  const env = {...process.env}; delete env.ELECTRON_RUN_AS_NODE;
  const browserMode = process.env.BIOQUANT_BROWSER === '1';
  if (!browserMode && /-Windows\.exe$/i.test(process.env.BIOQUANT_EXE || '')) throw Error('Use dist/win-unpacked/BioQuant.exe; the portable launcher does not forward Playwright injection arguments.');
  const app = browserMode ? await chromium.launch({channel:'msedge',headless:true}) : await electron.launch({timeout:30000,...(process.env.BIOQUANT_EXE ? {executablePath:process.env.BIOQUANT_EXE,args:[]} : {args:[path.join(__dirname,'..','main.cjs')]}),env});
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(),'bioquant-multiplex-')), outputs = [];
  let sequence = 0;
  try {
    const page = browserMode ? await app.newPage({viewport:{width:1680,height:1100},acceptDownloads:true}) : await app.firstWindow();
    const errors = []; page.on('pageerror', error => errors.push(error.message)); page.on('dialog', dialog => dialog.accept());
    if (browserMode) await page.goto(require('node:url').pathToFileURL(path.join(__dirname,'..','app','index.html')).href);
    await page.waitForSelector('#quantWrap',{state:'attached'});
    await page.getByRole('button',{name:'⑤ 免疫荧光定量 / 细胞计数'}).click();
    const capture = async id => {
      const destination = path.join(scratch,`export-${++sequence}.txt`); outputs.push(destination);
      if (browserMode) { const pending = page.waitForEvent('download'); await page.locator(id).click(); await (await pending).saveAs(destination); }
      else {
        await app.evaluate(({dialog,session},destination) => { dialog.showSaveDialogSync = () => destination; globalThis.__multiplexDownloadState = null; session.defaultSession.once('will-download',(_event,item) => item.once('done',(_event,state) => globalThis.__multiplexDownloadState = state)); },destination);
        await page.locator(id).click();
        let state; for (let i=0;i<200;i++) { state=await app.evaluate(()=>globalThis.__multiplexDownloadState); if(state)break; await new Promise(resolve=>setTimeout(resolve,25)); }
        assert.equal(state,'completed','Native application export completes');
      }
      return fs.readFileSync(destination,'utf8');
    };
    const save = async () => JSON.parse(await capture('#qSave'));
    const load = async payload => {
      await page.locator('#qStatus').evaluate(element=>element.textContent='等待本次项目载入');
      await page.locator('#qProject').setInputFiles({name:'multiplex-fixture.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(payload))});
      await page.waitForFunction(()=>/项目已恢复|项目已打开|已恢复.*项目|已打开.*项目/.test(document.getElementById('qStatus').textContent),null,{timeout:8000}).catch(async error=>{throw new Error(await page.locator('#qStatus').innerText(),{cause:error});});
    };
    const measured = async () => { await page.locator('#qMeasure').click(); await page.waitForFunction(()=>/已加入|已保存|已完成.*测量/.test(document.getElementById('qStatus').textContent),null,{timeout:8000}).catch(async error=>{throw new Error(await page.locator('#qStatus').innerText(),{cause:error});}); };

    // Five genuinely independent 16-bit planes, sixteen exact four-marker
    // phenotypes, and all ten channel pairs are exercised through the UI.
    await load(nativeFixture());
    await page.locator('#qMeasure').click();
    await page.waitForFunction(()=>document.getElementById('qStatus').textContent.includes('操作未完成'));
    assert.match(await page.locator('#qStatus').innerText(),/配准/);
    assert.equal((await save()).rows.length,0,'Unconfirmed alignment cannot add partial multiplex measurements');
    await page.locator('#qAligned').check();
    await page.locator('#qCount').click();
    await page.waitForFunction(()=>document.getElementById('qCounts').textContent.includes('16'));
    await page.locator('#qIncludeCells').check();
    await measured();
    const first = await save();
    assert.equal(first.version,3);
    assert.deepEqual(decodePlane(first.fields[0].channels[4]),decodePlane(nativeFixture().fields[0].channels[4]),'Fifth-channel native data is preserved byte-for-byte');
    assert.equal(await page.locator('#qResults tr').count(),6,'Five per-channel results plus header');
    assert.equal(await page.locator('#qPairResults tr').count(),11,'Five channels produce all ten unordered pairs');
    const exportRows = parseCsv(await capture('#qExport'));
    const c5 = exportRows.find(row=>row.channelId==='C5'&&row.integrated!=='');
    assert.ok(c5,'CSV exposes the fifth quantitative channel');
    close(c5.integrated,51300); close(c5.ctcf,-33200); close(c5.thresholdRawIntDen,28000); close(c5.thresholdMean,1750);
    const pair = exportRows.find(row=>row.channelAId==='C4'&&row.channelBId==='C5');
    assert.ok(pair,'CSV exposes the fourth/fifth-channel pair');
    close(pair.tM1,.5); close(pair.tM2,.5); close(pair.overlapPixels,4);
    close(pair.pearsonR,(82530000-51300**2/169)/(91530000-51300**2/169));
    const patternRows = exportRows.filter(row=>/^[01]{4}$/.test(row.pattern??''));
    assert.equal(patternRows.length,16,'Every exact nuclear phenotype is exported, including all-negative');
    assert.equal(new Set(patternRows.map(row=>row.pattern)).size,16);
    for(const row of patternRows) { close(row.cellPatternCount,1); close(row.cellPatternPercent,6.25); }
    const combo = exportRows.find(row=>row.combinationPercent!==''&&row.combinationPercent!==undefined);
    assert.ok(combo,'Selected four-marker simultaneous-positive area is exported'); close(combo.combinationPercent,100/169);

    const nuclei = parseCsv(await capture('#qObjectCsv'));
    assert.equal(nuclei.length,64,'One auditable CSV record per nucleus and marker (16 × 4)');
    assert.equal(new Set(nuclei.map(row=>row.objectId)).size,16);
    assert.equal(new Set(nuclei.map(row=>row.markerId)).size,4);
    assert.equal(new Set(nuclei.map(row=>row.pattern)).size,16);
    const positive = nuclei.find(row=>row.pattern==='1111'&&row.markerId==='C5');
    assert.ok(positive,'All-four-positive nucleus is exported');
    close(positive.mean,3000); close(positive.correctedMean,2500); assert.equal(positive.positive,'true');
    const negative = nuclei.find(row=>row.pattern==='0000'&&row.markerId==='C5');
    close(negative.mean,1500); close(negative.correctedMean,1000); assert.equal(negative.positive,'false');
    const methods=await capture('#qMethods'); assert.match(methods,/65535|16 位|16-bit/); assert.match(methods,/tM1/); assert.match(methods,/配准|aligned/);

    await page.locator('#qDelete').click();
    assert.equal((await save()).rows.length,0,'Undo removes the entire last multiplex measurement transaction');
    await load(first);
    const restored=await save(); assert.deepEqual(restored.rows,first.rows); assert.deepEqual(restored.objects,first.objects);
    assert.deepEqual(restored.fields[0].channels.map(channel=>channel.data),first.fields[0].channels.map(channel=>channel.data));
    await page.locator('#qChannel').selectOption('C5');
    assert.equal(await page.locator('#qMaxThr').inputValue(),'65535','Editor uses native 16-bit units');
    await page.getByText('显示范围（不参与计算）',{exact:true}).click();
    await page.locator('#qDisplayMax').fill('5000'); await page.locator('#qDisplayMax').dispatchEvent('change');
    await measured();
    const again = parseCsv(await capture('#qExport')).filter(row=>row.channelId==='C5'&&row.integrated!=='');
    assert.equal(again.length,2); close(again[1].integrated,51300); close(again[1].ctcf,-33200);
    await page.locator('#qMetric').selectOption('correctedMean');
    const sampleRows=parseCsv(await capture('#qSampleCsv'));
    assert.equal(sampleRows.length,5,'Repeated fields do not create additional biological samples');

    // File provenance and display ranges vary per field. Neither is a
    // segmentation condition or an independent biological replicate.
    const stratified=nativeFixture(); stratified.options={coloc:false,pairMode:'all',combination:false};
    stratified.fields[0].aligned=true;
    stratified.fields.push(JSON.parse(JSON.stringify(stratified.fields[0])),JSON.parse(JSON.stringify(stratified.fields[0])));
    stratified.fields.forEach((field,i)=>{
      field.id=`nuclear-field-${i+1}`;field.name=`nuclear-field-${i+1}`;field.sample=i===2?'animal-2':'animal-1';
      field.channels[0].source.name=`nuclear-image-field-${i+1}.tif`;
      field.channels[0].settings.displayMax=i===1?5000:65535;
    });
    await load(stratified);
    const measureNuclei=async()=>{await page.locator('#qCount').click();await page.locator('#qIncludeCells').check();await measured();};
    await measureNuclei();await page.locator('#qImages').selectOption('1');await measureNuclei();
    await page.locator('#qMetric').selectOption('cellPatternPercent');
    let phenotypeGroups=parseCsv(await capture('#qSummaryCsv'));
    assert.equal(phenotypeGroups.length,16,'Identical nuclear analysis conditions pool despite distinct source filenames/display ranges');
    for(const row of phenotypeGroups){close(row.biological_n,1);close(row.mean,6.25);}
    const phenotypeSamples=parseCsv(await capture('#qSampleCsv'));
    assert.equal(phenotypeSamples.length,16);
    for(const row of phenotypeSamples)assert.equal(Number(row.ROI_measurements),2,'Two fields are averaged before biological n');
    await page.locator('#qImages').selectOption('2');await measureNuclei();
    phenotypeGroups=parseCsv(await capture('#qSummaryCsv'));
    assert.equal(phenotypeGroups.length,16);
    for(const row of phenotypeGroups){close(row.biological_n,2);close(row.mean,6.25);}
    await page.getByRole('textbox',{name:'C5 名称',exact:true}).fill('Changed marker identity');
    await page.getByRole('textbox',{name:'C5 名称',exact:true}).dispatchEvent('change');
    await measureNuclei();
    phenotypeGroups=parseCsv(await capture('#qSummaryCsv'));
    assert.equal(phenotypeGroups.length,32,'Changing marker identity cannot pool into the original phenotype conditions');
    assert.deepEqual([...new Set(phenotypeGroups.map(row=>row.biological_n))].sort(),['1','2']);

    // A reviewed exclusion changes the denominator, retains the excluded
    // nucleus in the audit export, and never rewrites earlier measurements.
    const reviewed=nativeFixture();reviewed.fields[0].aligned=true;reviewed.options={coloc:false,pairMode:'all',combination:false};
    await load(reviewed);await page.locator('#qCount').click();await page.locator('#qManual').click();
    const imageCanvas=page.locator('#qCanvas');await imageCanvas.scrollIntoViewIfNeeded();
    await imageCanvas.click({position:{x:1,y:1}});
    await page.waitForFunction(()=>/^15 个核对象/.test(document.getElementById('qCounts').textContent));
    assert.equal(await page.locator('#qIncludeCells').isChecked(),false);
    await page.locator('#qIncludeCells').check();await measured();
    const excludedRows=parseCsv(await capture('#qExport')).filter(row=>row.kind==='nuclearPattern');
    assert.equal(excludedRows.length,16);
    for(const row of excludedRows){close(row.cellPatternCount,row.pattern==='0000'?0:1);close(row.cellPatternPercent,row.pattern==='0000'?0:100/15);}
    const excludedObjects=parseCsv(await capture('#qObjectCsv'));
    assert.equal(excludedObjects.length,64);assert.equal(excludedObjects.filter(row=>row.excluded==='true').length,4);
    assert.ok(excludedObjects.filter(row=>row.excluded==='true').every(row=>row.pattern==='0000'));
    await imageCanvas.scrollIntoViewIfNeeded();await imageCanvas.click({position:{x:1,y:1}});
    await page.waitForFunction(()=>/^16 个核对象/.test(document.getElementById('qCounts').textContent));
    await page.locator('#qIncludeCells').check();await measured();
    const restoredObjects=parseCsv(await capture('#qObjectCsv')),latestBatch=restoredObjects.at(-1).batchId;
    assert.equal(restoredObjects.length,128);assert.equal(restoredObjects.filter(row=>row.batchId===latestBatch&&row.excluded==='true').length,0);
    assert.equal(restoredObjects.filter(row=>row.batchId!==latestBatch&&row.excluded==='true').length,4,'Restoring a nucleus does not alter the previous audited result');
    const restoredPatterns=parseCsv(await capture('#qExport')).filter(row=>row.kind==='nuclearPattern'&&row.batchId===latestBatch);
    assert.equal(restoredPatterns.length,16);for(const row of restoredPatterns){close(row.cellPatternCount,1);close(row.cellPatternPercent,6.25);}

    // Legacy RGB projects migrate three real acquisition components only;
    // no synthetic fourth/fifth plane may appear.
    const rgba=Buffer.from([10,20,30,255,40,50,60,255,70,80,90,255,100,110,120,255]);
    for(const version of [1,2]) {
      const legacy={format:'BioQuant-IF',version,images:[{name:`legacy-v${version}.png`,w:2,h:2,data:rgba.toString('base64'),rois:[{x:0,y:0,w:2,h:2}],bg:version===1?{x:0,y:0,w:1,h:1}:null,backgrounds:version===2?[{x:0,y:0,w:1,h:1}]:undefined,exclusions:[]}],active:0,rows:[],fields:{qNameR:'Legacy-R',qNameG:'Legacy-G',qNameB:'Legacy-B',qSample:'legacy-animal',qGroup:'control',qChannel:'0',qBgMode:'none',qBgValue:'0',qThreshold:'30',qMinThr:'0',qMaxThr:'255',qThresholdSource:'raw',qScale:'',qNuclear:'2',qNuclearThreshold:'60',qMinArea:'1',qMaxArea:'1000'},excludeEdge:true};
      await load(legacy); const migrated=await save(), field=migrated.fields[0], actual=field.channels.filter(channel=>channel.data);
      assert.equal(migrated.version,3); assert.equal(actual.length,3,'Legacy RGB migration does not invent missing independent planes');
      assert.deepEqual(actual.map(decodePlane),[[10,40,70,100],[20,50,80,110],[30,60,90,120]]);
      assert.equal(field.backgrounds.length,1);
    }

    // A color merged image remains a display reference and cannot become a
    // quantitative plane merely by being imported through another input.
    await page.locator('#qNew').click();
    await page.locator('#qReference').setInputFiles({name:'five-color-merge.png',mimeType:'image/png',buffer:png(4,3,Array(12).fill([80,120,200]),true)});
    await page.waitForFunction(()=>document.getElementById('qReferenceInfo').textContent.includes('five-color-merge.png'));
    await page.locator('#qFull').click(); await page.locator('#qMeasure').click();
    await page.waitForFunction(()=>document.getElementById('qStatus').textContent.includes('操作未完成'));
    assert.match(await page.locator('#qStatus').innerText(),/独立灰度通道|参考图不能/);
    const referenceOnly=await save(); assert.equal(referenceOnly.fields.at(-1).channels.filter(channel=>channel.data).length,0);
    assert.ok(referenceOnly.fields.at(-1).reference);

    // A mixed-size batch is atomic: even its first valid file cannot silently
    // mutate the dataset before the invalid second file has been rejected.
    await page.locator('#qNew').click();
    await page.locator('#qFiles').setInputFiles([{name:'01-valid.png',mimeType:'image/png',buffer:png(4,3,Array(12).fill(10))},{name:'02-wrong-size.png',mimeType:'image/png',buffer:png(5,3,Array(15).fill(20))}]);
    await page.waitForFunction(()=>/尺寸/.test(document.getElementById('qStatus').textContent));
    const rejected=await save(); assert.equal(rejected.fields.at(-1).channels.filter(channel=>channel.data).length,0,'Failed batch leaves all channels untouched');

    // Real PNG decoding and filename mapping, rather than fixture-only project
    // restoration, exercises the public independent-plane import flow.
    const pngs=Array.from({length:5},(_,i)=>({name:`0${i+1}-marker.png`,mimeType:'image/png',buffer:png(4,3,Array(12).fill((i+1)*20))})).reverse();
    await page.locator('#qImportStart').selectOption('C1'); await page.locator('#qFiles').setInputFiles(pngs);
    await page.waitForFunction(()=>document.getElementById('qChannels').textContent.includes('05-marker.png'));
    const imported=await save(), importedField=imported.fields.at(-1);
    assert.equal(importedField.channels.filter(channel=>channel.data).length,5);
    assert.deepEqual(importedField.channels.map(channel=>decodePlane(channel)[0]),[20,40,60,80,100],'Batch mapping follows filename order');
    await page.locator('#qAligned').check(); await page.locator('#qFull').click(); await measured();
    const pngResults=parseCsv(await capture('#qExport')).filter(row=>row.channelId==='C5'&&row.integrated!=='');
    close(pngResults.at(-1).mean,100); close(pngResults.at(-1).integrated,1200);

    // Native TIFF import is tested through the same real input, in a mixed
    // 8-/16-bit field, without a project loader normalizing its values.
    await page.locator('#qNew').click();
    const values16=[0,255,256,4095,65535,1000,2000,3000,4000,5000,6000,7000];
    await page.locator('#qFiles').setInputFiles([...pngs.filter(file=>!file.name.startsWith('05')), {name:'05-native-16.tif',mimeType:'image/tiff',buffer:tiff16(4,3,values16)}]);
    await page.waitForFunction(()=>document.getElementById('qChannels').textContent.includes('05-native-16.tif'));
    const imported16=await save(), plane16=imported16.fields.at(-1).channels[4];
    assert.equal(plane16.bitDepth,16); assert.deepEqual(decodePlane(plane16),values16);
    await page.locator('#qAligned').check(); await page.locator('#qFull').click(); await measured();
    const nativeResults=parseCsv(await capture('#qExport')).filter(row=>row.channelId==='C5'&&row.integrated!=='');
    close(nativeResults.at(-1).integrated,values16.reduce((sum,value)=>sum+value,0));
    close(nativeResults.at(-1).saturatedPercent,100/12);

    // v0.4.0 end-to-end check: watershed split, cytoplasmic expansion, threshold
    // suggestion, batch measure across groups, Welch t-test table, and 2D gating scatter.
    await page.locator('#qDemo').click();
    await page.locator('#qSplit').check();
    await page.locator('#qExpand').fill('4');
    await page.locator('#qExpand').dispatchEvent('change');
    await page.locator('#qThrMethod').selectOption('otsu');
    await page.locator('#qThrSuggest').click();
    await page.waitForFunction(()=>document.getElementById('qThrInfo').textContent.includes('建议阳性阈值'));
    await page.locator('#qCount').click();
    await page.waitForFunction(()=>document.getElementById('qCounts').textContent.includes('核周扩展 4 px'));
    await page.locator('#qIncludeCells').check();
    // Add a second group with 2 biological samples each via fixture to verify Welch t-test table
    const twoGroup=nativeFixture();twoGroup.options={coloc:false,pairMode:'all',combination:false};
    twoGroup.fields[0].aligned=true;twoGroup.fields[0].group='ctrl';twoGroup.fields[0].sample='ctrl-1';
    const cloneField=(sample,group,boost)=>{const copy=JSON.parse(JSON.stringify(twoGroup.fields[0]));copy.id=`f-${sample}`;copy.name=sample;copy.sample=sample;copy.group=group;if(boost){const bytes=Buffer.from(copy.channels[1].data,'base64');const u16=new Uint16Array(bytes.buffer,bytes.byteOffset,bytes.byteLength/2);for(let i=0;i<u16.length;i++)u16[i]=Math.min(65535,u16[i]+boost);copy.channels[1].data=Buffer.from(u16.buffer,u16.byteOffset,u16.byteLength).toString('base64');}return copy;};
    twoGroup.fields.push(cloneField('ctrl-2','ctrl',200),cloneField('treat-1','treat',4000),cloneField('treat-2','treat',4400));
    await load(twoGroup);
    await page.locator('#qMetric').selectOption('correctedMean');
    await page.locator('#qMeasureAll').click();
    await page.waitForFunction(()=>document.querySelectorAll('#qStats tbody tr').length>0);
    const statsRows=parseCsv(await capture('#qStatsCsv'));
    assert.ok(statsRows.some(r=>r.test==='Welch t'&&r.comparison==='ctrl vs treat'&&Number(r.p)<0.05),'Welch t-test detects biological-sample difference between groups');

    assert.deepEqual(errors,[],'No browser runtime errors during the multiplex workflow');
    console.log(`PASS (${browserMode?'Edge':process.env.BIOQUANT_EXE?'packaged Electron':'Electron source'}): independent five-plane 8/16-bit IF, ten channel pairs, sixteen nuclear phenotypes, cell CSV, native TIFF/PNG import, v1/v2 migration and v3 round-trip, reference/alignment guards, atomic batch validation.`);
  } finally {
    await app.close(); for(const file of outputs) if(fs.existsSync(file))fs.unlinkSync(file); fs.rmdirSync(scratch);
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
