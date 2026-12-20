const test=require('node:test'),assert=require('node:assert/strict'),S=require('../app/suite-core.js');
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8, a+' != '+b);
test('split TSV before technical/biological separators, preserve paired repeats',()=>{
 const data=S.parseRelative('基因\tC\tT\nR\t20,21\t20,19\nA\t25,26\t23,22');
 const [r]=S.relative(data,'R','C');
 assert.deepEqual(r.groups.map(g=>g.values),[[1,1],[4,4]]);
 assert.equal(r.groups[1].p,null);
});
test('average wells before calculating paired differences and group n',()=>{
 const data=S.parseRelative('组名,样本 ID,基因,Ct\nC,1,R,19\nC,1,R,21\nC,1,G,25\nT,1,G,24\nT,1,R,21');
 const [r]=S.relative(data,'R','C');
 assert.equal(r.groups[0].n,1);assert.equal(r.samples[1].rq,4);assert.equal(r.groups[0].sd,null);
});
test('missing reference and malformed rows are never dropped',()=>{
 assert.throws(()=>S.relative(S.parseRelative('基因\tC\nR\t20\nT\t25,23'),'R','C'),/缺少/);
 assert.throws(()=>S.relative(S.parseRelative('C,25x,20'),'内参','C'),/Ct/);
 assert.throws(()=>S.parseRelative('基因\tC\tT\nR\t12'),/列数/);
});
test('quoted CSV and matrix labels',()=>{
 assert.deepEqual(S.matrix('"a,b",123,"te""st"'),[['a,b','123','te"st']]);
 assert.equal(S.parseRelative('组名,目的Ct,内参Ct\nA,24,20\nA,23,20')[2][1],'2');
});
test('Welch two-tailed and sample SD',()=>{
 near(S.welch([1,2,3],[4,5,6]),0.0213116411287567);
 assert.equal(S.welch([2],[3,4]),null);near(S.summarize([2,3,4]).sd,1);
});
test('absolute curve, extrapolation, per-well dilution, bio IDs and equal weighting',()=>{
 const r=S.absolute([[100,24],[1000,21],[10000,18]],[['a',21,2,'1'],['a',21,4,'1'],['a',21,1,'2'],['b',15,1,'x']],'a');
 near(r.fit.slope,-3);near(r.series.copies[0].mean,2000);near(r.series.norm[1].mean,50);near(r.series.log[1].mean,5);
 assert.equal(r.series.well[0].n,3);assert.equal(r.series.copies[0].n,2);assert.equal(r.wells[3].out,true);
});
test('reject non-negative and degenerate curves, invalid factor',()=>{
 for(const std of [[[100,22],[100,21]],[[1,20],[10,22]],[[1,23],[10,23]]])assert.throws(()=>S.absolute(std,[['a',20]]));
 assert.throws(()=>S.absolute([[1,20],[10,18]],[['a',20,'0']]));
});
test('384 as DOM string, full plate versus overflow',()=>{
 const args={plate:'384',reps:384,genes:['A'],samples:['C']};
 assert.equal(S.plateLayout(args).wells.at(-1).pos,'P24');
 assert.throws(()=>S.plateLayout({...args,ntc:true}),/容量/);
});
test('Prism preserves precision, missing cells and XML special characters',()=>{
 const xml=S.pzfx([{title:'A&B',groups:[{name:'<1>',values:[1.234567891,2]},{name:'2',values:[1]}]}]);
 assert.match(xml,/A&amp;B/);assert.match(xml,/&lt;1&gt;/);assert.match(xml,/<d>1.234567891<\/d>/);assert.match(xml,/<d\/>/);
});
