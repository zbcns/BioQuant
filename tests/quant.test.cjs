const {test}=require('node:test');const assert=require('node:assert/strict');const q=require('../app/quant-core.js');
test('exclude white annotation and apply background before threshold and preview',()=>{
 const pixels=Uint8Array.from([30,90,255].flatMap(v=>[v,v,v,255]));
 const roi={x:0,y:0,w:3,h:1},exclusions=[{x:2,y:0,w:1,h:1}],marked=[];
 const result=q.measureThreshold(pixels,3,1,roi,1,50,255,null,{exclusions,background:30,onPositive:i=>marked.push(i)});
 assert.deepEqual(marked,[4]);
 assert.equal(result.thresholdRawIntDen,60);
 assert.equal(result.thresholdPercent,50);
 assert.equal(q.measure(pixels,3,1,roi,1,0,30,null,exclusions).integrated,120);
});
test('ROI mean, CTCF, threshold and calibrated area use original pixel values',()=>{const p=new Uint8ClampedArray([10,0,0,255,50,0,0,255,100,0,0,255,255,0,0,255]);const r=q.measure(p,2,2,{x:0,y:0,w:2,h:2},0,20,30,0.5);assert.equal(r.mean,103.75);assert.equal(r.ctcf,335);assert.equal(r.positivePixels,2);assert.equal(r.positivePercent,50);assert.equal(r.area,1);assert.equal(r.positiveArea,0.5);assert.equal(r.saturatedPercent,25);assert.equal(r.clippedIntegrated,345);});
test('background corrected signals may remain negative',()=>{const r=q.measure(new Uint8Array([5,5,5,255]),1,1,{x:0,y:0,w:1,h:1},0,10,0);assert.equal(r.ctcf,-5);assert.equal(r.clippedIntegrated,0);});
test('multiple fields do not inflate biological sample n',()=>{const rows=[{group:'A',sample:'mouse1',channel:'R',v:2},{group:'A',sample:'mouse1',channel:'R',v:4},{group:'A',sample:'mouse2',channel:'R',v:5}];const s=q.summarize(rows,'v')[0];assert.equal(s.n,2);assert.equal(s.mean,4);assert.equal(s.samples[0].value,3);assert.ok(Math.abs(s.sd-Math.sqrt(2))<1e-12);});
test('single sample cannot estimate SD',()=>assert.equal(q.summarize([{group:'A',sample:'1',channel:'R',v:2}],'v')[0].sd,null));
test('invalid and out of image ROIs fail',()=>{assert.throws(()=>q.rectangle({x:20,y:0,w:3,h:3},10,10));assert.throws(()=>q.measure([],2,2,{x:0,y:0,w:1,h:1},0));});
test('CSV escapes quotes and commas',()=>assert.equal(q.csv([['a,b','c"d']]),'\uFEFF"a,b","c""d"'));
test('nucleus components classified by target mean; border objects excluded',()=>{const p=new Uint8Array(7*5*4);for(const [x,y,v] of [[1,1,100],[1,2,100],[4,1,10],[4,2,10],[0,4,100]]){p[(y*7+x)*4+2]=200;p[(y*7+x)*4]=v;}const r=q.countObjects(p,7,5,{x:0,y:0,w:7,h:5},2,0,{minArea:1,maxArea:9});assert.equal(r.total,2);assert.equal(r.positive,1);assert.equal(r.positivePercent,50);});
