const {_electron:electron,chromium}=require('playwright');
const assert=require('node:assert/strict');
const path=require('node:path');
(async()=>{
 const env={...process.env};delete env.ELECTRON_RUN_AS_NODE;
 const browserMode=process.env.BIOQUANT_BROWSER==='1';
 if(!browserMode&&/-Windows\.exe$/i.test(process.env.BIOQUANT_EXE||''))throw new Error('Playwright cannot inject through the portable launcher. Set BIOQUANT_EXE to dist/win-unpacked/BioQuant.exe.');
 const application=browserMode?await chromium.launch({channel:'msedge',headless:true}):await electron.launch({timeout:30000,...(process.env.BIOQUANT_EXE?{executablePath:process.env.BIOQUANT_EXE,args:[]}:{args:[path.join(__dirname,'..','main.cjs')]}),env});
 try{
  const page=browserMode?await application.newPage({viewport:{width:1480,height:960},acceptDownloads:true}):await application.firstWindow();const errors=[];page.on('pageerror',e=>errors.push(e.message));
  if(browserMode)await page.goto(require('node:url').pathToFileURL(path.join(__dirname,'..','app','index.html')).href);
  await page.waitForSelector('#quantWrap',{state:'attached'});
  await page.getByRole('button',{name:'⑤ 免疫荧光定量 / 细胞计数'}).click();
  const panes=await Promise.all(['.tabs','#quantWrap .wrap > div','#quantWrap aside'].map(selector=>page.locator(selector).boundingBox()));
  assert.ok(panes[0].x+panes[0].width<=panes[1].x && panes[1].x+panes[1].width<=panes[2].x,'Methods, image workspace and settings appear side by side');
  await page.locator('#qDemo').click();
  await page.locator('#qCount').click();
  assert.match(await page.locator('#qCounts').innerText(),/12 个核对象；阳性 8 个/);
  await page.locator('#qIncludeCells').check();
  await page.locator('#qMeasure').click();
  assert.equal(await page.locator('#qResults tbody tr').count(),1);
  const measured = await page.locator('#qResults tbody tr').first().locator('td').allTextContents();
  assert.deepEqual(measured.slice(5,12),['72','255','4872','px²','150','150','150']);
  assert.match(await page.locator('#qResults').innerText(),/66\.6667/);
  await page.locator('#qSample').fill('sample-2');
  await page.locator('#qMeasure').click();
  assert.equal(await page.locator('#qResults tbody tr').count(),2);
  const cells=await page.locator('#qSummary tr').nth(1).locator('td').allTextContents();assert.equal(cells[2],'2');
  await page.locator('#qThreshold').fill('200');await page.locator('#qThreshold').dispatchEvent('change');
  assert.equal(await page.locator('#qIncludeCells').isChecked(),false);
  await page.locator('#qMeasure').click();assert.equal(await page.locator('#qResults tbody tr').count(),3);
  await page.locator('#qDelete').click();assert.equal(await page.locator('#qResults tbody tr').count(),2);
  await page.locator('#qMetric').selectOption('cellPositivePercent');
  await page.screenshot({path:path.join(__dirname,'..','preview.png'),fullPage:true});
  const projectPath=path.join(require('node:os').tmpdir(),`bioquant-smoke-${process.pid}.json`);
  if(browserMode){const downloadPromise=page.waitForEvent('download');await page.locator('#qSave').click();await(await downloadPromise).saveAs(projectPath);}
  else{await application.evaluate(({dialog},destination)=>{dialog.showSaveDialogSync=()=>destination;},projectPath);await page.locator('#qSave').click();}
  const fs=require('node:fs');for(let i=0;i<50&&!fs.existsSync(projectPath);i++)await new Promise(r=>setTimeout(r,100));
  assert.equal(JSON.parse(fs.readFileSync(projectPath,'utf8')).rows.length,2);
  await page.locator('#qDelete').click();
  page.once('dialog',dialog=>dialog.accept());await page.locator('#qProject').setInputFiles(projectPath);
  await page.waitForFunction(()=>document.getElementById('qStatus').textContent.includes('项目已恢复'),null,{timeout:8000})
   .catch(async error=>{throw new Error(await page.locator('#qStatus').innerText(),{cause:error});});
  assert.equal(await page.locator('#qResults tbody tr').count(),2);fs.unlinkSync(projectPath);
  await page.locator('#qNameR').fill('NeuN');
  assert.match(await page.locator('#qChannel option:checked').innerText(),/NeuN/);
  await page.locator('#qScaleTool').click();
  const canvas=page.locator('#qCanvas');await canvas.scrollIntoViewIfNeeded();
  const box=await canvas.boundingBox();
  await page.mouse.move(box.x+20,box.y+20);await page.mouse.down();
  await page.mouse.move(box.x+120,box.y+20);await page.mouse.up();
  await page.locator('#qScaleLength').fill('50');
  await page.locator('#qCalibrate').click();
  assert.ok(Math.abs(Number(await page.locator('#qScale').inputValue())-box.width/960)<0.01);
  await page.locator('#btnModeCtrl').click();await page.locator('#wbWrap').waitFor({state:'visible'});
  await page.locator('#btnModeIF').click();await page.locator('#ifWrap').waitFor({state:'visible'});
  await page.locator('#btnModeQpcr').click();await page.locator('#qpcrWrap').waitFor({state:'visible'});
  await page.getByRole('button',{name:'⑤ 免疫荧光定量 / 细胞计数'}).click();assert.equal(await page.locator('#qResults tbody tr').count(),2);
  assert.deepEqual(errors,[]);console.log('PASS: demo nuclei 12 / positive 8, measurement, biological n, invalidation, deletion, module switching.');
 }finally{await application.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
