const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),os=require('node:os');
const {_electron:electron}=require('playwright');
const version=require('../package.json').version;
(async()=>{
 const exe=path.resolve(process.env.BIOQUANT_EXE||'dist/win-unpacked/BioQuant.exe');
 const asar=require('@electron/asar'),source=path.resolve('app');
 const archive=path.join(path.dirname(exe),'resources/app.asar');
 assert.equal(JSON.parse(asar.extractFile(archive,'package.json')).version,version);
 const files=['main.cjs', ...fs.readdirSync(source).filter(f=>/\.(js|css|html)$/.test(f)).map(f=>path.join('app',f))];
 for(const f of files)assert.ok(fs.readFileSync(f).equals(asar.extractFile(archive,f)),f);
 console.log('Verified files inside app.asar',version);
 const profile=fs.mkdtempSync(path.join(os.tmpdir(),'BioQuant-'+version+'-'));
 const env={...process.env};delete env.ELECTRON_RUN_AS_NODE;
 const app=await electron.launch({executablePath:exe,args:['--user-data-dir='+profile,'--disable-gpu'],env,timeout:30000});
 try{
 const page=await app.firstWindow();
 page.setDefaultTimeout(9000);
 const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',async d=>{errors.push(d.message());await d.dismiss()});
 await page.waitForSelector('#suiteHome');
 assert.equal(await app.evaluate(({app})=>app.getVersion()),version);
 await page.click('[data-nav=rel]');await page.click('#qpcrExample');await page.click('#qpcrCalc');
 assert.equal(await page.locator('#qpcrResult svg').count(),2);
 await page.click('#saveLocal');await page.fill('#projectName','Test');await page.click('#okDialog');
 await page.waitForSelector('#projectDialog',{state:'hidden'});await page.reload();await page.waitForSelector('#recent button');
 await page.click('[data-nav=abs]');await page.click('#absDemo');await page.click('#absRun');
 assert.equal(await page.locator('#absResult svg').count(),5);
 await page.click('[data-nav=merged]');await page.click('#qDemo');
 await page.click('[data-nav=home]');await page.click('[data-nav=wb]');await page.waitForSelector('#mainCanvas');
 assert.deepEqual(errors,[]);
 console.log('PASS packaged Electron',version,'startup, qPCR, persistence, IF, WB');
 }finally{await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
