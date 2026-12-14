const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {deflateSync}=require('node:zlib');
const importer=require('../app/if-import.js');

function bundledUtif(){
 const html=fs.readFileSync(path.join(__dirname,'..','app','index.html'),'utf8');
 const scripts=[...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(m=>m[1]);
 const context={console,Uint8Array,Uint16Array,Uint32Array,Int16Array,Int32Array,Float32Array,Float64Array,ArrayBuffer,DataView};context.self=context;
 vm.createContext(context);
 vm.runInContext(scripts.find(s=>s.includes('pako 2.1.0')),context);
 vm.runInContext(scripts.find(s=>s.includes('UTIF.js 3.1.0')),context);
 return context.UTIF;
}
const utif=bundledUtif();

function makeTiff(values,{little=true,bitDepth=16,w=values.length,h=1,rows=h,compression=1,predictor=1,photometric=1,samples=1,sampleFormat=1,orientation=1,description=null,planar=1,extraSamples=samples===4?2:null}={}){
 const strips=[];
 for(let y=0;y<h;y+=rows){
  const rowCount=Math.min(rows,h-y),raw=Buffer.alloc(rowCount*w*samples*(bitDepth/8));
  for(let yy=0;yy<rowCount;yy++)for(let x=0;x<w*samples;x++){
   const p=(y+yy)*w*samples+x,previous=x>=samples?values[p-samples]:0;
   const sample=predictor===2?(values[p]-previous+2**bitDepth)%(2**bitDepth):values[p];
   if(bitDepth===16){if(little)raw.writeUInt16LE(sample,(yy*w*samples+x)*2);else raw.writeUInt16BE(sample,(yy*w*samples+x)*2);}
   else raw[yy*w*samples+x]=sample;
  }
  if(compression===8)strips.push(deflateSync(raw));
  else if(compression===5){
   // A legal literal-only TIFF LZW stream: clear before every 128 bytes,
   // keeping every code 9 bits. This tests the real decoder without an encoder dependency.
   const codes=[];for(let i=0;i<raw.length;i+=128)codes.push(256,...raw.subarray(i,i+128));codes.push(257);
   const encoded=Buffer.alloc(Math.ceil(codes.length*9/8));let bit=0;
   for(const code of codes)for(let shift=8;shift>=0;shift--,bit++)if(code&(1<<shift))encoded[bit>>>3]|=1<<(7-(bit&7));
   strips.push(encoded);
  }
  else if(compression===32773){const encoded=[];for(let i=0;i<raw.length;i+=128){const block=raw.subarray(i,i+128);encoded.push(Buffer.from([block.length-1]),block);}strips.push(Buffer.concat(encoded));}
  else strips.push(raw);
 }
 const entries=[
  [256,4,[w]],[257,4,[h]],[258,3,Array(samples).fill(bitDepth)],[259,3,[compression]],
  [262,3,[photometric]],[273,4,Array(strips.length).fill(0)],[274,3,[orientation]],
  [277,3,[samples]],[278,4,[rows]],[279,4,strips.map(b=>b.length)],[284,3,[planar]],
  [317,3,[predictor]],[339,3,Array(samples).fill(sampleFormat)]
 ];
 if(extraSamples!==null)entries.push([338,3,[extraSamples]]);
 if(description!==null)entries.push([270,2,[...Buffer.from(description+'\0')]]);
 entries.sort((a,b)=>a[0]-b[0]);
 const sizeFor=(type,count)=>(type===3?2:type===4?4:1)*count;
 let extra=8+2+entries.length*12+4;
 const dataOffsets=new Map();
 for(const entry of entries){const size=sizeFor(entry[1],entry[2].length);if(size>4){dataOffsets.set(entry[0],extra);extra+=size+(size%2);}}
 let pixelOffset=extra;
 const offsets=entries.find(e=>e[0]===273)[2];
 strips.forEach((b,i)=>{offsets[i]=pixelOffset;pixelOffset+=b.length;});
 const result=Buffer.alloc(pixelOffset),view=new DataView(result.buffer,result.byteOffset,result.byteLength);
 result[0]=result[1]=little?73:77;view.setUint16(2,42,little);view.setUint32(4,8,little);view.setUint16(8,entries.length,little);
 entries.forEach(([tag,type,values],i)=>{
  const entry=10+i*12;view.setUint16(entry,tag,little);view.setUint16(entry+2,type,little);view.setUint32(entry+4,values.length,little);
  const offset=dataOffsets.get(tag)??entry+8;
  if(dataOffsets.has(tag))view.setUint32(entry+8,offset,little);
  values.forEach((v,k)=>{if(type===3)view.setUint16(offset+k*2,v,little);else if(type===4)view.setUint32(offset+k*4,v,little);else result[offset+k]=v;});
 });
 strips.forEach((b,i)=>b.copy(result,offsets[i]));
 return result;
}

test('merged RGB planes retain actual color components without inferring extra fluorophores',()=>{
 const rgba=Uint8Array.from([10,20,30,255,200,5,80,255]);
 const result=importer.mergedPlanes(rgba,2,1);
 assert.deepEqual(result.channels.map(c=>c.id),['R','G','B']);
 assert.deepEqual(result.channels.map(c=>[...c.data]),[[10,200],[20,5],[30,80]]);
 assert.ok(result.channels.every(c=>c.data instanceof Uint8Array&&c.bitDepth===8&&c.maxValue===255));
 assert.deepEqual([...result.rgba],[...rgba]);assert.notEqual(result.rgba,rgba);
 assert.equal(result.source.kind,'merged-rgb');assert.equal(result.source.previewScale,1);
 assert.match(result.source.warnings.join(' '),/五个独立/);
 rgba[0]=0;assert.equal(result.channels[0].data[0],10,'Analysis planes own their data');
});

test('grayscale displayed merged image duplicates RGB explicitly and records lack of independent colors',()=>{
 const result=importer.mergedPlanes([0,0,0,255,99,99,99,255],2,1);
 assert.deepEqual(result.channels.map(c=>[...c.data]),[[0,99],[0,99],[0,99]]);
 assert.match(result.source.warnings.join(' '),/灰度显示/);
});

test('merged image validation rejects transparency, malformed size, and invalid RGB range',()=>{
 assert.throws(()=>importer.mergedPlanes([10,20,30,128],1,1),/透明/);
 assert.throws(()=>importer.mergedPlanes([10,20,30,255],2,1),/尺寸/);
 assert.throws(()=>importer.mergedPlanes([10,20,300,255],1,1),/8 位/);
 assert.throws(()=>importer.mergedPlanes([10,20,NaN,255],1,1),/8 位/);
});

test('8-bit RGB TIFF preserves interleaved components for II/MM files, compression and predictor',()=>{
 const values=[10,200,80,240,1,255,0,60,90,128,129,130];
 for(const little of [true,false])for(const compression of [1,5,8,32773])for(const predictor of [1,2]){
  const result=importer.decodeMergedTiff(makeTiff(values,{little,bitDepth:8,w:2,h:2,rows:1,photometric:2,samples:3,compression,predictor}),utif);
  assert.deepEqual(result.channels.map(c=>[...c.data]),[[10,240,0,128],[200,1,60,129],[80,255,90,130]],`${little?'II':'MM'} ${compression} predictor=${predictor}`);
  assert.deepEqual([...result.rgba],values.flatMap((v,i)=>i%3===2?[v,255]:[v]));
  assert.equal(result.source.bitDepth,8);assert.equal(result.source.previewMax,255);
 }
});

test('16-bit merged TIFF preserves native RGB; preview alone uses fixed file-range linear scaling',()=>{
 const values=[1,4096,65535,65534,32768,256,800,1200,2400,0,255,4095];
 for(const little of [true,false])for(const compression of [1,5,8,32773])for(const predictor of [1,2]){
  const result=importer.decodeMergedTiff(makeTiff(values,{little,w:2,h:2,rows:1,photometric:2,samples:3,compression,predictor}),utif);
  assert.deepEqual(result.channels.map(c=>[...c.data]),[[1,65534,800,0],[4096,32768,1200,255],[65535,256,2400,4095]],`${little?'II':'MM'} ${compression} predictor=${predictor}`);
  assert.ok(result.channels.every(c=>c.data instanceof Uint16Array&&c.bitDepth===16&&c.maxValue===65535));
  assert.deepEqual([...result.rgba],values.flatMap((v,i)=>i%3===2?[Math.round(v*255/65535),255]:[Math.round(v*255/65535)]));
  assert.equal(result.source.previewScale,255/65535);assert.equal(result.source.previewMax,65535);
 }
});

test('8/16-bit grayscale TIFF has exact repeated RGB planes and an explicit gray warning',()=>{
 for(const bitDepth of [8,16])for(const little of [true,false]){
  const values=bitDepth===8?[0,99,255]:[1,4096,65535];
  const result=importer.decodeMergedTiff(makeTiff(values,{bitDepth,little}),utif);
  assert.deepEqual(result.channels.map(c=>[...c.data]),[values,values,values]);
  assert.match(result.source.warnings.join(' '),/灰度图/);
 }
});

test('RGB TIFF alpha is only accepted when explicitly tagged and completely opaque',()=>{
 for(const bitDepth of [8,16]){
  const max=2**bitDepth-1,options={bitDepth,w:1,h:1,photometric:2,samples:4};
  const ok=importer.decodeMergedTiff(makeTiff([1,2,3,max],options),utif);
  assert.deepEqual(ok.channels.map(c=>[...c.data]),[[1],[2],[3]]);
  assert.throws(()=>importer.decodeMergedTiff(makeTiff([1,2,3,max-1],options),utif),/透明/);
  assert.throws(()=>importer.decodeMergedTiff(makeTiff([1,2,3,max],{...options,extraSamples:null}),utif),/alpha/);
 }
});

test('ambiguous TIFF encodings, cyclic/multiple pages and truncated merged pixels are rejected',()=>{
 const base={w:1,h:1,bitDepth:8,samples:3,photometric:2};
 for(const options of [{photometric:5},{sampleFormat:2},{orientation:6},{planar:2},{description:'<OME>multiple channels</OME>'}])assert.throws(()=>importer.decodeMergedTiff(makeTiff([1,2,3],{...base,...options}),utif));
 const original=makeTiff([1,2,3],base),cyclic=Buffer.from(original),end=10+cyclic.readUInt16LE(8)*12;cyclic.writeUInt32LE(8,end);
 assert.throws(()=>importer.decodeMergedTiff(cyclic,utif),/单页/);
 assert.throws(()=>importer.decodeMergedTiff(original.subarray(0,original.length-1),utif),/文件范围/);
 assert.throws(()=>importer.decodeMergedTiff(new Uint8Array([73,73,43,0,8,0,0,0]),utif),/BigTIFF/);
});

test('readMerged refuses unsupported files or 16-bit PNG before a lossy browser conversion',async()=>{
 const header=Buffer.alloc(33);Buffer.from([137,80,78,71,13,10,26,10]).copy(header);header.writeUInt32BE(13,8);header.write('IHDR',12);header.writeUInt32BE(2,16);header.writeUInt32BE(1,20);header[24]=16;header[25]=2;
 const png=new Blob([header]);png.name='merged16.png';await assert.rejects(importer.readMerged(png),/16 位 PNG/);
 const unsupported=new Blob([new Uint8Array(8)]);unsupported.name='image.czi';await assert.rejects(importer.readMerged(unsupported),/PNG、JPEG/);
});

test('real browser reads merged PNG/JPEG/native TIFF and falls back when ImageBitmap decoding fails',async()=>{
 const {chromium}=require('playwright');
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{
  const page=await browser.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  const html=fs.readFileSync(path.join(__dirname,'..','app','index.html'),'utf8');
  const scripts=[...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(m=>m[1]);
  await page.addScriptTag({content:scripts.find(s=>s.includes('pako 2.1.0'))});
  await page.addScriptTag({content:scripts.find(s=>s.includes('UTIF.js 3.1.0'))});
  await page.addScriptTag({path:path.join(__dirname,'..','app','if-import.js')});
  const tiff=makeTiff([1,4096,65535,65000,12345,256],{little:false,w:2,h:1,photometric:2,samples:3,compression:8,predictor:2});
  const result=await page.evaluate(async bytes=>{
   const file=async(type,rgba,name)=>{
    const canvas=document.createElement('canvas');canvas.width=2;canvas.height=1;
    canvas.getContext('2d').putImageData(new ImageData(Uint8ClampedArray.from(rgba),2,1),0,0);
    return new File([await new Promise(resolve=>canvas.toBlob(resolve,type,1))],name,{type});
   };
   const summarize=result=>({w:result.w,h:result.h,rgba:[...result.rgba],channels:result.channels.map(c=>({id:c.id,data:[...c.data],bitDepth:c.bitDepth})),source:result.source});
   const color=[10,20,30,255,200,5,80,255],png=await file('image/png',color,'merged.png');
   const normal=summarize(await BioQuantImport.readMerged(png));
   const gray=summarize(await BioQuantImport.readMerged(await file('image/png',[60,60,60,255,80,80,80,255],'gray.png')));
   const jpeg=summarize(await BioQuantImport.readMerged(await file('image/jpeg',color,'merged.jpg')));
   const original=globalThis.createImageBitmap;globalThis.createImageBitmap=()=>Promise.reject(Error('Simulated Chromium bitmap decoder limitation'));
   let fallback,invalid;
   try{
    fallback=summarize(await BioQuantImport.readMerged(png));
    const corrupted=new File([new Uint8Array(await png.arrayBuffer()).slice(0,33)],'broken.png',{type:'image/png'});
    try{await BioQuantImport.readMerged(corrupted);invalid='accepted';}catch(e){invalid=e.message;}
   }finally{globalThis.createImageBitmap=original;}
   let transparent;
   try{await BioQuantImport.readMerged(await file('image/png',[10,20,30,128,0,0,0,0],'transparent.png'));transparent='accepted';}catch(e){transparent=e.message;}
   const native=summarize(await BioQuantImport.readMerged(new File([Uint8Array.from(bytes)],'merged16-MM.tif',{type:'image/tiff'})));
   return {normal,gray,jpeg,fallback,invalid,transparent,native};
  },[...tiff]);
  assert.deepEqual(result.normal.channels.map(c=>c.data),[[10,200],[20,5],[30,80]]);
  assert.deepEqual(result.fallback.channels,result.normal.channels,'Image element fallback preserves this PNG pixel data');
  assert.deepEqual(result.fallback.rgba,result.normal.rgba);
  assert.deepEqual(result.gray.channels.map(c=>c.data),[[60,80],[60,80],[60,80]]);
  assert.match(result.gray.source.warnings.join(' '),/灰度/);
  assert.equal(result.jpeg.source.format,'JPEG');assert.match(result.jpeg.source.warnings.join(' '),/有损/);
  assert.match(result.invalid,/无法解码|图像加载超时/);assert.match(result.transparent,/透明/);
  assert.deepEqual(result.native.channels.map(c=>c.data),[[1,65000],[4096,12345],[65535,256]]);
  assert.ok(result.native.channels.every(c=>c.bitDepth===16));assert.equal(result.native.source.name,'merged16-MM.tif');
  assert.deepEqual(errors,[]);
 }finally{await browser.close();}
});

