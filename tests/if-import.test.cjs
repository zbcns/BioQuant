const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {deflateSync}=require('node:zlib');
const importer=require('../app/if-import.js');

// Execute the application's actual bundled codecs, rather than a mock of its
// endian conversion. A regression in the embedded UTIF is caught by these tests.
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

function makeTiff(values,{little=true,bitDepth=16,w=values.length,h=1,rows=h,compression=1,predictor=1,photometric=1,samples=1,sampleFormat=1,orientation=1,description=null}={}){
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
  [277,3,[samples]],[278,4,[rows]],[279,4,strips.map(b=>b.length)],[284,3,[1]],
  [317,3,[predictor]],[339,3,Array(samples).fill(sampleFormat)]
 ];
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

test('single-plane 16-bit TIFF preserves full intensities in both II and MM byte order',()=>{
 const values=[0,1,255,256,4095,65535];
 for(const little of [true,false]){
  const result=importer.decodeTiff(makeTiff(values,{little,w:3,h:2}),utif);
  assert.equal(result.w,3);assert.equal(result.h,2);assert.equal(result.bitDepth,16);assert.equal(result.maxValue,65535);
  assert.ok(result.data instanceof Uint16Array);assert.deepEqual([...result.data],values);
 }
});

test('actual UTIF supports 16-bit predictor, Deflate, and multiple strips without double endian conversion',()=>{
 const values=[1000,300,65535,1,4096,512,32768,2000,0];
 for(const little of [true,false])for(const compression of [1,5,8,32773]){
  const result=importer.decodeTiff(makeTiff(values,{little,w:3,h:3,rows:2,compression,predictor:2}),utif);
  assert.deepEqual([...result.data],values,`${little?'II':'MM'} compression=${compression}`);
 }
});

test('8-bit TIFF remains 8-bit and respects byte offsets in a buffer slice',()=>{
 const values=[0,10,100,255];
 for(const little of [true,false]){
  const tiff=makeTiff(values,{little,bitDepth:8,w:2,h:2});
  const wrapped=Buffer.concat([Buffer.alloc(11),tiff,Buffer.alloc(9)]).subarray(11,11+tiff.length);
  const result=importer.decodeTiff(wrapped,utif);
  assert.ok(result.data instanceof Uint8Array);assert.equal(result.bitDepth,8);assert.equal(result.maxValue,255);assert.deepEqual([...result.data],values);
 }
});

test('color, inverted grayscale, signed, rotated, OME, and unsupported TIFF compression are rejected',()=>{
 for(const options of [{samples:3,bitDepth:8,photometric:2},{photometric:0},{sampleFormat:2},{orientation:6},{description:'<?xml?><OME>not a raw plane</OME>'},{compression:32946}]){
  const values=options.samples===3?[10,20,30]:[100];
  assert.throws(()=>importer.decodeTiff(makeTiff(values,{w:1,...options}),utif),undefined,JSON.stringify(options));
 }
});

test('truncated TIFF data and non-classic TIFF headers fail before a silent zero-filled measurement',()=>{
 const tiff=makeTiff([1000,2000]);
 assert.throws(()=>importer.decodeTiff(tiff.subarray(0,tiff.length-1),utif),/文件范围/);
 assert.throws(()=>importer.decodeTiff(new Uint8Array([73,73,43,0,8,0,0,0]),utif),/BigTIFF/);
 assert.throws(()=>importer.decodeTiff(new Uint8Array([1,2,3,4,5,6,7,8]),utif),/有效/);
 assert.throws(()=>importer.decodeTiff(tiff,{}),/解码库/);
 const cyclic=Buffer.from(tiff),ifdEnd=10+cyclic.readUInt16LE(8)*12;cyclic.writeUInt32LE(8,ifdEnd);
 assert.throws(()=>importer.decodeTiff(cyclic,utif),/单页/);
 assert.throws(()=>importer.decodeTiff(tiff.subarray(0,12),utif),/目录不完整/);
});

test('gray RGBA accepts true grayscale only and rejects composite colors or transparency',()=>{
 assert.deepEqual([...importer.validateGrayRgba(Uint8Array.from([0,0,0,255,99,99,99,255]),2,1)],[0,99]);
 assert.throws(()=>importer.validateGrayRgba(Uint8Array.from([10,20,10,255]),1,1),/彩色合并图/);
 assert.throws(()=>importer.validateGrayRgba(Uint8Array.from([10,10,10,254]),1,1),/透明/);
 assert.throws(()=>importer.validateGrayRgba([],1,1),/尺寸/);
});

function pngHeader(bitDepth=8,colorType=0){
 const bytes=Buffer.alloc(33);Buffer.from([137,80,78,71,13,10,26,10]).copy(bytes);bytes.writeUInt32BE(13,8);bytes.write('IHDR',12);bytes.writeUInt32BE(2,16);bytes.writeUInt32BE(1,20);bytes[24]=bitDepth;bytes[25]=colorType;return bytes;
}
test('PNG header exposes the original bit depth before browser decoding',()=>{
 assert.deepEqual(importer.inspectPng(pngHeader(16,0)),{w:2,h:1,bitDepth:16,colorType:0});
 assert.throws(()=>importer.inspectPng(Buffer.alloc(33)),/有效/);
 const tooLarge=pngHeader();tooLarge.writeUInt32BE(25000001,16);
 assert.throws(()=>importer.inspectPng(tooLarge),/2500 万/);
});

test('16-bit PNG and lossy/color-source formats cannot silently enter a quantitative plane',async()=>{
 const png=new Blob([pngHeader(16)]);png.name='channel16.png';
 await assert.rejects(importer.readPlane(png),/16 位 TIFF/);
 const jpeg=new Blob([Buffer.alloc(10)]);jpeg.name='merge.jpg';
 await assert.rejects(importer.readPlane(jpeg),/合并图仅用于参考/);
 const palette=new Blob([pngHeader(8,3)]);palette.name='palette.png';
 await assert.rejects(importer.readPlane(palette),/调色板/);
});
