const {test}=require('node:test');
const assert=require('node:assert/strict');
const q=require('../app/quant-core.js');
const roi=n=>({x:0,y:0,w:n,h:1});
const gray=values=>Uint8Array.from(values.flatMap(v=>[v,v,v,255]));
const pairs=(a,b)=>Uint8Array.from(a.flatMap((v,i)=>[v,b[i],0,255]));
const close=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-10,`${actual} != ${expected}`);

test('multiple background ROIs pool unique pixels and honor exclusion regions',()=>{
 const pixels=gray([10,20,30,40]);
 const result=q.backgroundStats(pixels,4,1,[{x:0,y:0,w:3,h:1},{x:1,y:0,w:3,h:1}],0,{exclusions:[{x:2,y:0,w:1,h:1}]});
 assert.equal(result.pixels,3);close(result.mean,70/3);close(result.sd,Math.sqrt(700/3));
 assert.equal(result.min,10);assert.equal(result.max,40);assert.equal(result.saturatedPercent,0);
});

test('a single background pixel has no estimated SD and empty background is rejected',()=>{
 const pixels=gray([255]);
 assert.deepEqual(q.backgroundStats(pixels,1,1,[roi(1)],0),{pixels:1,mean:255,sd:null,min:255,max:255,saturatedPercent:100});
 assert.throws(()=>q.backgroundStats(pixels,1,1,[],0));
 assert.throws(()=>q.backgroundStats(pixels,1,1,[roi(1)],0,{exclusions:[roi(1)]}));
});

test('ROI QC reports original range, sample SD, zeros and file maximum independently of correction',()=>{
 const result=q.measure(gray([0,10,255]),3,1,roi(3),0,100,30);
 assert.equal(result.min,0);assert.equal(result.max,255);assert.equal(result.saturatedPixels,1);
 close(result.zeroPercent,100/3);close(result.saturatedPercent,100/3);
 close(result.sd,Math.sqrt(([0,10,255].reduce((sum,v)=>sum+(v-265/3)**2,0))/2));
 assert.equal(result.ctcf,-35);close(result.correctedMean,-35/3);
});

test('derived gray intensities retain fractional values and flag clipped source components',()=>{
 const pixels=Uint8Array.from([0,1,0,255,255,0,0,255]);
 const result=q.measure(pixels,2,1,roi(2),3);
 close(result.min,.7152);close(result.max,255*.2126);assert.equal(result.saturatedPixels,1);
 assert.equal(q.measureThreshold(pixels,2,1,roi(2),3,1,1).thresholdPixels,0);
});

test('threshold masks do not clip negative background-subtracted values into zero',()=>{
 const marked=[];
 const result=q.measureThreshold(gray([5,10,15]),3,1,roi(3),0,0,0,null,{background:10,onPositive:i=>marked.push(i)});
 assert.equal(result.thresholdPixels,1);assert.equal(result.thresholdMean,0);assert.deepEqual(marked,[4]);
 assert.equal(result.thresholdArea,1);close(result.thresholdPercent,100/3);
});

test('empty threshold masks have zero area and sums with undefined intensity summaries',()=>{
 const result=q.measureThreshold(gray([10,20]),2,1,roi(2),0,100,200,.5);
 assert.equal(result.thresholdPixels,0);assert.equal(result.thresholdArea,0);assert.equal(result.thresholdRawIntDen,0);
 assert.equal(result.thresholdMean,null);assert.equal(result.thresholdMin,null);assert.equal(result.thresholdMax,null);
});

test('Pearson includes negative corrected pixels rather than clipping before correlation',()=>{
 const result=q.colocalization(pairs([0,10,20],[0,20,10]),3,1,roi(3),0,1,{backgroundA:10,backgroundB:10});
 close(result.pearsonR,.5);assert.equal(result.tM1,0);assert.equal(result.tM2,0);assert.equal(result.overlapPixels,0);
 assert.equal(result.positivePixelsA,1);assert.equal(result.positivePixelsB,1);
});

test('thresholded Manders uses separate channel thresholds and intensity-weighted denominators',()=>{
 const result=q.colocalization(pairs([15,25,35,45],[10,15,50,20]),4,1,roi(4),0,1,{backgroundA:5,backgroundB:10,thresholdA:15,thresholdB:5});
 close(result.tM1,70/90);assert.equal(result.tM2,1);
 assert.equal(result.positivePixelsA,3);assert.equal(result.positivePixelsB,2);
 assert.equal(result.overlapPixels,2);assert.equal(result.overlapPercent,50);
 assert.equal(result.thresholdA,15);assert.equal(result.thresholdB,5);
});

test('constant channels and zero signal produce NA correlations and zero-denominator Manders',()=>{
 const result=q.colocalization(pairs([10,10],[0,0]),2,1,roi(2),0,1);
 assert.equal(result.pearsonR,null);assert.equal(result.tM1,0);assert.equal(result.tM2,null);
 const empty=q.colocalization(pairs([0],[0]),1,1,roi(1),0,1);
 assert.equal(empty.tM1,null);assert.equal(empty.tM2,null);assert.equal(empty.pearsonR,null);
});

test('2D coloc measures the ROI pixels and exclusions rather than an intensity profile',()=>{
 const pixels=pairs([10,20,30,255],[20,40,60,0]);
 const result=q.colocalization(pixels,2,2,{x:0,y:0,w:2,h:2},0,1,{exclusions:[{x:1,y:1,w:1,h:1}]});
 assert.equal(result.pixels,3);close(result.pearsonR,1);assert.equal(result.tM1,1);assert.equal(result.tM2,1);
 assert.equal(result.saturatedPercentA,0);assert.equal(result.saturatedPercentB,0);
 const all=q.colocalization(pixels,2,2,{x:0,y:0,w:2,h:2},0,1);
 assert.equal(all.saturatedPercentA,25);
});

test('strict threshold boundary excludes equality separately in each channel',()=>{
 const result=q.colocalization(pairs([10,11],[11,10]),2,1,roi(2),0,1,{thresholdA:10,thresholdB:10});
 assert.equal(result.positivePixelsA,1);assert.equal(result.positivePixelsB,1);assert.equal(result.overlapPixels,0);
 assert.equal(result.tM1,0);assert.equal(result.tM2,0);
});

test('Otsu uses the union of overlapping ROIs and omits excluded annotations',()=>{
 const pixels=gray([0,80,170,255]),regions=[roi(3),roi(1),roi(1)];
 assert.equal(q.otsuThreshold(pixels,4,1,regions,0),80);
 assert.equal(q.otsuThreshold(pixels,4,1,[roi(4)],0,{exclusions:[{x:2,y:0,w:2,h:1}]}),0);
 assert.throws(()=>q.otsuThreshold(pixels,4,1,[roi(4)],3));
});

test('incompatible analysis conditions cannot pool fields or increase biological n',()=>{
 const rows=[
  {group:'control',sample:'mouse-1',channel:'R',analysisKey:'threshold=10',v:2},
  {group:'control',sample:'mouse-1',channel:'R',analysisKey:'threshold=10',v:4},
  {group:'control',sample:'mouse-2',channel:'R',analysisKey:'threshold=10',v:5},
  {group:'control',sample:'mouse-1',channel:'R',analysisKey:'threshold=20',v:100}
 ];
 const groups=q.summarize(rows,'v');assert.equal(groups.length,2);
 assert.equal(groups[0].analysisKey,'threshold=10');assert.equal(groups[0].n,2);assert.equal(groups[0].mean,4);
 assert.equal(groups[1].analysisKey,'threshold=20');assert.equal(groups[1].n,1);assert.equal(groups[1].mean,100);
});

test('new analysis APIs reject malformed channels, intensities, regions and dimensions',()=>{
 const pixels=gray([10,20]);
 assert.throws(()=>q.backgroundStats(pixels,1,1,[roi(1)],0));
 assert.throws(()=>q.backgroundStats(pixels,2,1,[roi(2)],4));
 assert.throws(()=>q.backgroundStats(pixels,2,1,[{x:20,y:0,w:1,h:1}],0));
 assert.throws(()=>q.colocalization(pixels,2,1,roi(2),0,0));
 assert.throws(()=>q.colocalization(pixels,2,1,roi(2),0,1,{backgroundA:NaN}));
 assert.throws(()=>q.colocalization(pixels,2,1,roi(2),0,1,{thresholdB:256}));
 assert.throws(()=>q.measureThreshold(pixels,2,1,roi(2),0,0,255,0));
 assert.throws(()=>q.measureThreshold(pixels,2,1,roi(2),0,0,255,null,{background:-1}));
});
