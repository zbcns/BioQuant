(function(root,factory){const api=factory(root);if(typeof module==='object'&&module.exports)module.exports=api;else root.BioQuantImport=api;})(globalThis,root=>{
 'use strict';
 const MAX_PIXELS=25000000;
 function bytesOf(buffer){
  if(buffer instanceof ArrayBuffer)return new Uint8Array(buffer);
  if(ArrayBuffer.isView(buffer))return new Uint8Array(buffer.buffer,buffer.byteOffset,buffer.byteLength);
  throw Error('图像文件数据无效');
 }
 function imageSize(w,h){
  if(!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1||w*h>MAX_PIXELS)throw Error('图像尺寸无效或超过单通道 2500 万像素限制');
 }
 function inspectPng(buffer){
  const b=bytesOf(buffer),signature=[137,80,78,71,13,10,26,10];
  if(b.length<33||!signature.every((v,i)=>b[i]===v)||String.fromCharCode(...b.subarray(12,16))!=='IHDR')throw Error('不是有效的 PNG 文件');
  const view=new DataView(b.buffer,b.byteOffset,b.byteLength);
  if(view.getUint32(8,false)!==13)throw Error('PNG 图像头损坏');
  const w=view.getUint32(16,false),h=view.getUint32(20,false),bitDepth=b[24],colorType=b[25];
  imageSize(w,h);
  return {w,h,bitDepth,colorType};
 }
 function validateGrayRgba(rgba,w,h){
  imageSize(w,h);
  if(!rgba||rgba.length!==w*h*4)throw Error('灰度像素数据尺寸不匹配');
  const data=new Uint8Array(w*h);
  for(let p=0,i=0;p<data.length;p++,i+=4){
   if(rgba[i+3]!==255)throw Error('定量通道不能含透明或半透明像素，请提供原始灰度图');
   if(rgba[i]!==rgba[i+1]||rgba[i]!==rgba[i+2])throw Error('独立定量通道必须为灰度图；彩色合并图请用“导入合并参考图”，不能恢复五个原始通道');
   if(!Number.isInteger(rgba[i])||rgba[i]<0||rgba[i]>255)throw Error('灰度像素必须为 8 位无符号整数');
   data[p]=rgba[i];
  }
  return data;
 }
 function tiffInput(buffer,utif=root.UTIF){
  if(!utif||typeof utif.decode!=='function'||typeof utif.decodeImage!=='function')throw Error('TIFF 解码库尚未加载');
  const bytes=bytesOf(buffer);
  if(bytes.length<8)throw Error('TIFF 文件头损坏');
  const little=bytes[0]===73&&bytes[1]===73,big=bytes[0]===77&&bytes[1]===77;
  if(!little&&!big)throw Error('不是有效的 TIFF 文件');
  const header=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),version=header.getUint16(2,little);
  if(version!==42)throw Error('暂不支持 BigTIFF 或非标准 TIFF；请导出单页灰度 TIFF');
  const firstIFD=header.getUint32(4,little);
  if(firstIFD<8||firstIFD>bytes.length-2)throw Error('TIFF 目录偏移无效');
  // Check directory bounds before the legacy codec follows offsets. In
  // particular, a cyclic next-IFD link must not hang the analysis window.
  const visited=new Set(),typeSize={1:1,2:1,3:2,4:4,5:8,6:1,7:1,8:2,9:4,10:8,11:4,12:8,13:4};
  function checkDirectory(offset,depth=0){
   if(depth>8||visited.has(offset)||offset<8||offset>bytes.length-2)throw Error('TIFF 包含无效或循环嵌套目录');
   visited.add(offset);const count=header.getUint16(offset,little),end=offset+2+count*12;
   if(count>4096||end+4>bytes.length)throw Error('TIFF 目录不完整');
   for(let i=0;i<count;i++){
    const entry=offset+2+i*12,tag=header.getUint16(entry,little),type=header.getUint16(entry+2,little),length=header.getUint32(entry+4,little),size=typeSize[type]*length;
    if(!Number.isFinite(size))throw Error('TIFF 包含不支持的目录类型');
    const dataOffset=size>4?header.getUint32(entry+8,little):entry+8;
    if(dataOffset>bytes.length||size>bytes.length-dataOffset)throw Error('TIFF 元数据超出文件范围');
    if([330,50740,37500].includes(tag))throw Error('金字塔 / DNG / 相机专用元数据请先导出为标准单页 TIFF');
    if(tag===34665){
     if(type!==4||length>16)throw Error('TIFF EXIF 子目录无效');
     for(let j=0;j<length;j++)checkDirectory(header.getUint32(dataOffset+j*4,little),depth+1);
    }
   }
   if(depth===0&&header.getUint32(end,little)!==0)throw Error('需要单页 TIFF；多页 / Z 堆栈请先导出所需的单个图像平面');
  }
  checkDirectory(firstIFD);
  const fileBuffer=bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength);
  const pages=utif.decode(fileBuffer);
  if(!Array.isArray(pages)||pages.length!==1)throw Error('需要单页 TIFF；多页 / Z 堆栈请先导出所需的单个图像平面');
  const page=pages[0],w=page.t256?.[0],h=page.t257?.[0];imageSize(w,h);
  return {fileBuffer,pages,page,w,h,bytes};
 }
 function decodeTiff(buffer,utif=root.UTIF){
  const {fileBuffer,pages,page,w,h,bytes}=tiffInput(buffer,utif);
  const bitDepth=page.t258?.[0],samples=page.t277?.[0]??1;
  if(![8,16].includes(bitDepth)||page.t258.length!==1||samples!==1||page.t262?.[0]!==1)throw Error('定量 TIFF 必须为单通道 8 / 16 位 BlackIsZero 灰度图；RGB 合并 TIFF 不能作为独立通道');
  if((page.t339??[1]).some(v=>v!==1))throw Error('定量 TIFF 暂仅支持无符号整数，不能导入有符号或浮点图像');
  if((page.t274?.[0]??1)!==1)throw Error('定量 TIFF 需要标准方向（Orientation=1），请先按原像素导出并统一通道方向');
  if(page.t322||page.t323||page.t324)throw Error('暂不接受分块 TIFF；请无损导出为单页条带灰度 TIFF');
  if(page.t33422||page.t330||String(page.t270?.[0]??'').includes('<OME'))throw Error('DNG / 金字塔 / OME 元数据 TIFF 请先导出独立单页灰度通道');
  const compression=page.t259?.[0]??1,predictor=page.t317?.[0]??1;
  if(![1,5,8,32773].includes(compression))throw Error('TIFF 压缩方式暂不支持；请使用无压缩、LZW、Deflate 或 PackBits');
  if(![1,2].includes(predictor)||(page.t266?.[0]??1)!==1||(page.t284?.[0]??1)!==1)throw Error('TIFF 预测器、位序或平面排列暂不支持');
  const offsets=page.t273,counts=page.t279,rowsPerStrip=page.t278?.[0]??h;
  if(!Array.isArray(offsets)||!Array.isArray(counts)||offsets.length!==counts.length||!Number.isInteger(rowsPerStrip)||rowsPerStrip<1||offsets.length!==Math.ceil(h/Math.min(h,rowsPerStrip)))throw Error('TIFF 条带目录不完整或与图像尺寸不匹配');
  for(let i=0;i<offsets.length;i++){
   if(!Number.isInteger(offsets[i])||!Number.isInteger(counts[i])||offsets[i]<8||counts[i]<1||offsets[i]+counts[i]>bytes.length)throw Error('TIFF 像素条带超出文件范围');
   const expected=Math.min(rowsPerStrip,h-i*rowsPerStrip)*w*(bitDepth/8);
   if(compression===1&&counts[i]!==expected)throw Error('TIFF 原始像素字节数与尺寸不匹配');
  }
  utif.decodeImage(fileBuffer,page,pages);
  const expected=w*h*(bitDepth/8);
  if(!page.data||page.data.byteLength!==expected)throw Error('TIFF 解码后像素字节数不匹配');
  let data;
  if(bitDepth===8)data=new Uint8Array(page.data);
  else{
   // The embedded UTIF 3.1.0 _decompress normalizes non-DNG 16-bit
   // samples to LITTLE endian for both II and MM TIFFs. page.isLE still
   // describes the original file and must not be used to read page.data.
   const decoded=new DataView(page.data.buffer,page.data.byteOffset,page.data.byteLength);
   data=new Uint16Array(w*h);
   for(let i=0;i<data.length;i++)data[i]=decoded.getUint16(i*2,true);
  }
  return {w,h,data,bitDepth,maxValue:bitDepth===16?65535:255,source:{kind:'TIFF',bitDepth,warnings:bitDepth===16?['保留原始 16 位整数；65535 为文件满量程，不保证等于相机有效饱和上限（如 12 位采集）。']:[]}};
 }
 function rgbChannels(w,h,bitDepth){
  const Type=bitDepth===16?Uint16Array:Uint8Array,maxValue=2**bitDepth-1;
  return ['R','G','B'].map((id,i)=>({id,name:['红 R','绿 G','蓝 B'][i],data:new Type(w*h),bitDepth,maxValue}));
 }
 function mergedPlanes(rgba,w,h){
  imageSize(w,h);
  if(!rgba||rgba.length!==w*h*4)throw Error('合并图像素数据尺寸不匹配');
  const channels=rgbChannels(w,h,8),out=new Uint8ClampedArray(rgba.length);let gray=true;
  for(let p=0,i=0;p<w*h;p++,i+=4){
   if(rgba[i+3]!==255)throw Error('合并图不能含透明或半透明像素，请导出不带透明度的 PNG / TIFF');
   for(let c=0;c<3;c++){
    const value=rgba[i+c];if(!Number.isInteger(value)||value<0||value>255)throw Error('合并图像素须为 8 位无符号整数');
    channels[c].data[p]=value;out[i+c]=value;
   }
   out[i+3]=255;if(rgba[i]!==rgba[i+1]||rgba[i]!==rgba[i+2])gray=false;
  }
  const warnings=['RGB 来自合并图的颜色分量，不能恢复或视为五个独立采集标记。'];
  if(gray)warnings.push('该图为灰度显示，R/G/B 三个分量相同，不能作为三个独立荧光通道。');
  return {w,h,rgba:out,channels,source:{kind:'merged-rgb',bitDepth:8,previewMax:255,previewScale:1,warnings}};
 }
 function decodeMergedTiff(buffer,utif=root.UTIF){
  const {fileBuffer,pages,page,w,h}=tiffInput(buffer,utif);
  const bitDepth=page.t258?.[0],samples=page.t277?.[0]??1,photometric=page.t262?.[0];
  const gray=photometric===1&&samples===1,rgb=photometric===2&&[3,4].includes(samples);
  if(![8,16].includes(bitDepth)||!page.t258?.length||page.t258.some(v=>v!==bitDepth)||(!gray&&!rgb)||page.t258.length!==(gray?1:samples))throw Error('合并 TIFF 需为单页 8 / 16 位 RGB 或 BlackIsZero 灰度图，暂不支持调色板、CMYK 或其他色彩空间');
  if((page.t339??[1]).some(v=>v!==1))throw Error('合并 TIFF 暂仅支持无符号整数，不能导入有符号或浮点像素');
  if((page.t274?.[0]??1)!==1)throw Error('合并 TIFF 需要标准方向（Orientation=1），请先按原像素导出');
  if(page.t322||page.t323||page.t324)throw Error('暂不支持分块合并 TIFF，请无损导出为单页条带 TIFF');
  if(page.t33422||page.t330||String(page.t270?.[0]??'').includes('<OME'))throw Error('DNG / 金字塔 / OME TIFF 请先导出标准单页合并图');
  const compression=page.t259?.[0]??1,predictor=page.t317?.[0]??1;
  if(![1,5,8,32773].includes(compression))throw Error('合并 TIFF 压缩方式暂不支持，请使用无压缩、LZW、Deflate 或 PackBits');
  if(![1,2].includes(predictor)||(page.t266?.[0]??1)!==1||(page.t284?.[0]??1)!==1)throw Error('合并 TIFF 预测器、位序或平面排列不支持，请导出交错 RGB 像素');
  if(samples===4&&![1,2].includes(page.t338?.[0]))throw Error('四分量 RGB TIFF 需要明确的 alpha 标记，不能猜测第四分量的含义');
  const offsets=page.t273,counts=page.t279,rowsPerStrip=page.t278?.[0]??h;
  if(!Array.isArray(offsets)||!Array.isArray(counts)||offsets.length!==counts.length||!Number.isInteger(rowsPerStrip)||rowsPerStrip<1||offsets.length!==Math.ceil(h/Math.min(h,rowsPerStrip)))throw Error('合并 TIFF 条带目录不完整或与图像尺寸不匹配');
  for(let i=0;i<offsets.length;i++){
   if(!Number.isInteger(offsets[i])||!Number.isInteger(counts[i])||offsets[i]<8||counts[i]<1||offsets[i]+counts[i]>bytesOf(fileBuffer).length)throw Error('合并 TIFF 像素条带超出文件范围');
   const expected=Math.min(rowsPerStrip,h-i*rowsPerStrip)*w*samples*(bitDepth/8);
   if(compression===1&&counts[i]!==expected)throw Error('合并 TIFF 原始像素字节数与图像尺寸不匹配');
  }
  utif.decodeImage(fileBuffer,page,pages);
  if(!page.data||page.data.byteLength!==w*h*samples*(bitDepth/8))throw Error('合并 TIFF 解码像素长度不匹配');
  const channels=rgbChannels(w,h,bitDepth),rgba=new Uint8ClampedArray(w*h*4),maxValue=2**bitDepth-1;
  const raw=new DataView(page.data.buffer,page.data.byteOffset,page.data.byteLength);
  // UTIF normalizes unsigned non-DNG 16-bit samples to little endian,
  // including interleaved RGB samples. Keep planes native; scale only preview.
  const sample=i=>bitDepth===16?raw.getUint16(i*2,true):page.data[i];
  for(let p=0;p<w*h;p++){
   if(samples===4&&sample(p*samples+3)!==maxValue)throw Error('合并 TIFF 不能含透明或半透明像素');
   for(let c=0;c<3;c++){const value=sample(p*samples+(gray?0:c));channels[c].data[p]=value;rgba[p*4+c]=Math.round(value*255/maxValue);}
   rgba[p*4+3]=255;
  }
  const warnings=['RGB 来自合并图的颜色分量，不能恢复或视为五个独立采集标记。'];
  if(gray)warnings.push('该 TIFF 为灰度图，R/G/B 分量相同，不能作为独立采集通道。');
  if(bitDepth===16)warnings.push('保留原始 16 位 RGB 强度；仅预览按文件满量程 65535 线性缩放，65535 不保证是采集设备的有效饱和上限。');
  return {w,h,rgba,channels,source:{kind:'merged-rgb',format:'TIFF',bitDepth,previewMax:maxValue,previewScale:255/maxValue,warnings}};
 }
 async function browserRgba(file){
  if(!root.document)throw Error('此图像格式需要浏览器图像解码环境');
  const render=image=>{
   const w=image.naturalWidth??image.width,h=image.naturalHeight??image.height;imageSize(w,h);
   const canvas=root.document.createElement('canvas');canvas.width=w;canvas.height=h;
   const context=canvas.getContext('2d',{willReadFrequently:true});
   if(!context)throw Error('当前环境无法创建图像画布');context.drawImage(image,0,0);
   return {w,h,rgba:context.getImageData(0,0,w,h).data};
  };
  let bitmapError;
  if(typeof root.createImageBitmap==='function'){
   let bitmap;try{bitmap=await root.createImageBitmap(file,{colorSpaceConversion:'none',premultiplyAlpha:'none'});return render(bitmap);}catch(error){bitmapError=error;}finally{bitmap?.close();}
  }
  // Some image encodings / Chromium builds reject createImageBitmap even
  // when the browser's image element can decode them. Keep a local fallback.
  if(typeof root.Image!=='function'||!root.URL?.createObjectURL)throw Error('图像解码失败：'+(bitmapError?.message??'当前环境不支持图片解码'));
  const url=root.URL.createObjectURL(file);
  try{
   const image=await new Promise((resolve,reject)=>{const image=new root.Image();const timer=root.setTimeout(()=>{image.src='';reject(Error('图像加载超时，请检查文件是否完整'));},30000);image.onload=()=>{root.clearTimeout(timer);resolve(image);};image.onerror=()=>{root.clearTimeout(timer);reject(Error('图片无法解码，请检查文件是否完整或使用 PNG / JPEG 导出'));};image.src=url;});
   return render(image);
  }finally{root.URL.revokeObjectURL(url);}
 }
 async function readMerged(file){
  if(!file||typeof file.arrayBuffer!=='function')throw Error('请选择合并 IF 图（PNG / JPEG / TIFF）');
  const name=String(file.name??'合并 IF 图');
  if(/\.tiff?$/i.test(name)){const result=decodeMergedTiff(await file.arrayBuffer());result.source.name=name;return result;}
  if(!/\.(png|jpe?g)$/i.test(name))throw Error('合并 IF 图支持 PNG、JPEG 和单页 RGB / 灰度 TIFF');
  let pngInfo=null;
  if(/\.png$/i.test(name)){
   pngInfo=inspectPng(await file.slice(0,33).arrayBuffer());
   if(pngInfo.bitDepth>8)throw Error('16 位 PNG 不能静默降为 8 位分析，请无损导出为 16 位 RGB TIFF 或使用已显示的 8 位合并图');
  }
  const decoded=await browserRgba(file),result=mergedPlanes(decoded.rgba,decoded.w,decoded.h);
  if(pngInfo&&(result.w!==pngInfo.w||result.h!==pngInfo.h))throw Error('PNG 解码尺寸与文件头不匹配');
  Object.assign(result.source,{name,format:pngInfo?'PNG':'JPEG'});
  if(!pngInfo)result.source.warnings.push('JPEG 为有损图像，压缩可能影响颜色、强度与阈值面积。');
  result.source.warnings.push('常规图像由浏览器解码，颜色管理与合并显示处理可能影响数值；结果描述合并图显示信号。');
  return result;
 }
 async function readPlane(file){
  if(!file||typeof file.arrayBuffer!=='function')throw Error('请选择一个独立灰度通道文件');
  const name=String(file.name??'未命名通道');
  if(/\.tiff?$/i.test(name)){
   const result=decodeTiff(await file.arrayBuffer());result.source.name=name;return result;
  }
  if(!/\.png$/i.test(name))throw Error('定量通道请使用 8 位灰度 PNG 或 8 / 16 位单页灰度 TIFF；JPEG / 合并图仅用于参考显示');
  const info=inspectPng(await file.slice(0,33).arrayBuffer());
  if(info.bitDepth!==8)throw Error('定量 PNG 暂仅支持 8 位；16 位数据请无损导出为单通道 16 位 TIFF，不能静默降位深');
  if(![0,2,4,6].includes(info.colorType))throw Error('定量 PNG 不接受索引调色板图，请提供无调色的原始灰度通道');
  const result=await browserRgba(file),data=validateGrayRgba(result.rgba,result.w,result.h);
  if(result.w!==info.w||result.h!==info.h)throw Error('PNG 解码尺寸与文件头不匹配');
  return {w:result.w,h:result.h,data,bitDepth:8,maxValue:255,source:{name,kind:'PNG',bitDepth:8,warnings:['PNG 由浏览器解码；已请求关闭颜色转换，但不等于显微镜原始元数据验证。严格强度分析优先使用原始灰度 TIFF。']}};
 }
 async function readReference(file){
  if(!file||typeof file.arrayBuffer!=='function')throw Error('请选择彩色合并参考图');
  const name=String(file.name??'合并参考图');
  if(!/\.(png|jpe?g)$/i.test(name))throw Error('合并参考图请使用 PNG / JPEG；原始灰度 TIFF 请逐通道导入');
  let info=null;
  if(/\.png$/i.test(name))info=inspectPng(await file.slice(0,33).arrayBuffer());
  const result=await browserRgba(file);
  return {...result,rgba:new Uint8ClampedArray(result.rgba),source:{name,kind:'reference',bitDepth:info?.bitDepth??8,warnings:['彩色合并图仅作显示参考，不能恢复或替代五个独立采集通道，也不参与强度、共定位或核分类计算。']}};
 }
 return {MAX_PIXELS,imageSize,inspectPng,validateGrayRgba,decodeTiff,readPlane,readReference,mergedPlanes,decodeMergedTiff,readMerged};
});
