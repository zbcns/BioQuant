(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.BioQuant=api;})(globalThis,()=>{
 'use strict';
 function imageInput(pixels,width,height){
  if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||!pixels||pixels.length!==width*height*4)throw Error('图像数据尺寸无效');
 }
 function channelInput(channel,allowGray=true){
  if(!Number.isInteger(channel)||channel<0||channel>(allowGray?3:2))throw Error('通道无效');
 }
 function intensityInput(...values){
  if(!values.every(v=>Number.isFinite(v)&&v>=0&&v<=255))throw Error('背景或阈值须为 0–255 的有限数值');
 }
 function scaleInput(scale){if(scale!==null&&(!Number.isFinite(scale)||scale<=0))throw Error('像素尺寸必须为正数');}
 function regionsInput(regions,width,height){
  if(!Array.isArray(regions))throw Error('选区列表无效');
  return regions.map(r=>rectangle(r,width,height));
 }
 function channelValue(pixels,i,channel){
  const value=channel===3?.2126*pixels[i]+.7152*pixels[i+1]+.0722*pixels[i+2]:pixels[i+channel];
  if(!Number.isFinite(value)||value<0||value>255)throw Error('图像强度须在 0–255 范围内');
  return value;
 }
 function saturatedPixel(pixels,i,channel){return channel===3?pixels[i]>=255||pixels[i+1]>=255||pixels[i+2]>=255:pixels[i+channel]>=255;}
 function sampleVariance(m2,n){return n>1?Math.sqrt(Math.max(0,m2)/(n-1)):null;}
 function rectangle(r,w,h){if(!r||![r.x,r.y,r.w,r.h,w,h].every(Number.isFinite))throw Error('选区坐标无效');const x=Math.max(0,Math.floor(Math.min(r.x,r.x+r.w))),y=Math.max(0,Math.floor(Math.min(r.y,r.y+r.h)));const right=Math.min(w,Math.ceil(Math.max(r.x,r.x+r.w))),bottom=Math.min(h,Math.ceil(Math.max(r.y,r.y+r.h)));if(right<=x||bottom<=y)throw Error('选区必须位于图像内，且至少包含一个像素');return{x,y,w:right-x,h:bottom-y};}
 function measure(pixels,width,height,roi,channel,background=0,threshold=30,scale=null,exclusions=[]){
  imageInput(pixels,width,height);channelInput(channel);intensityInput(background,threshold);scaleInput(scale);
  exclusions=regionsInput(exclusions,width,height);
  const r=rectangle(roi,width,height);let n=0,sum=0,positive=0,clipped=0,saturated=0,zero=0,min=Infinity,max=-Infinity,mean=0,m2=0;
  for(let y=r.y;y<r.y+r.h;y++)for(let x=r.x;x<r.x+r.w;x++){
   if(isExcluded(x,y,exclusions))continue;
   n++;
   const i=(y*width+x)*4,v=channelValue(pixels,i,channel),delta=v-mean;
   mean+=delta/n;m2+=delta*(v-mean);min=Math.min(min,v);max=Math.max(max,v);
   sum+=v;const c=v-background;clipped+=Math.max(0,c);if(c>threshold)positive++;if(saturatedPixel(pixels,i,channel))saturated++;if(v===0)zero++;
  }
  if(!n)throw Error("ROI 全部被排除");return{roi:r,pixels:n,mean:sum/n,min,max,sd:sampleVariance(m2,n),zeroPercent:100*zero/n,integrated:sum,background,correctedMean:sum/n-background,ctcf:sum-n*background,clippedIntegrated:clipped,threshold,positivePixels:positive,positivePercent:100*positive/n,saturatedPixels:saturated,saturatedPercent:100*saturated/n,area:scale===null?null:n*scale*scale,positiveArea:scale===null?null:positive*scale*scale};
 }
 function backgroundStats(pixels,width,height,regions,channel,{exclusions=[]}={}){
  imageInput(pixels,width,height);channelInput(channel);
  regions=regionsInput(regions,width,height);exclusions=regionsInput(exclusions,width,height);
  if(!regions.length)throw Error('请先选择背景区域');
  const seen=new Uint8Array(width*height);let n=0,sum=0,mean=0,m2=0,min=Infinity,max=-Infinity,saturated=0;
  for(const r of regions)for(let y=r.y;y<r.y+r.h;y++)for(let x=r.x;x<r.x+r.w;x++){
   const p=y*width+x;if(seen[p]||isExcluded(x,y,exclusions))continue;seen[p]=1;
   const i=p*4,v=channelValue(pixels,i,channel);n++;sum+=v;
   const delta=v-mean;mean+=delta/n;m2+=delta*(v-mean);min=Math.min(min,v);max=Math.max(max,v);
   if(saturatedPixel(pixels,i,channel))saturated++;
  }
  if(!n)throw Error('背景区域全部被排除');
  return{pixels:n,mean:sum/n,sd:sampleVariance(m2,n),min,max,saturatedPercent:100*saturated/n};
 }
 function summarize(rows,metric){
  const samples=new Map();for(const row of rows){const value=row[metric];if(!Number.isFinite(value))throw Error('结果含无效数值');const analysisKey=row.analysisKey??null,key=JSON.stringify([row.group,row.sample,row.channel,analysisKey]);if(!samples.has(key))samples.set(key,{group:row.group,sample:row.sample,channel:row.channel,analysisKey,values:[]});samples.get(key).values.push(value);}
  const groups=new Map();for(const s of samples.values()){const key=JSON.stringify([s.group,s.channel,s.analysisKey]);if(!groups.has(key))groups.set(key,{group:s.group,channel:s.channel,analysisKey:s.analysisKey,samples:[]});groups.get(key).samples.push({sample:s.sample,value:s.values.reduce((a,b)=>a+b,0)/s.values.length,fields:s.values.length});}
  return Array.from(groups.values(),g=>{const n=g.samples.length,mean=g.samples.reduce((a,b)=>a+b.value,0)/n,sd=n>1?Math.sqrt(g.samples.reduce((a,b)=>a+(b.value-mean)**2,0)/(n-1)):null;return{...g,n,mean,sd,sem:sd===null?null:sd/Math.sqrt(n)};});
 }
 function csv(rows){return '\uFEFF'+rows.map(row=>row.map(v=>'"'+String(v??'').replace(/"/g,'""')+'"').join(',')).join('\r\n');}
 function countObjects(pixels,width,height,roi,nuclearChannel,targetChannel,options={}){
  const {nuclearThreshold=50,targetThreshold=30,minArea=10,maxArea=10000,background=0,excludeEdge=true,exclusions=[]}=options;
  if(pixels.length!==width*height*4||![nuclearThreshold,targetThreshold,background,minArea,maxArea].every(Number.isFinite)||minArea<1||maxArea<minArea||![nuclearChannel,targetChannel].every(c=>Number.isInteger(c)&&c>=0&&c<=2))throw Error('细胞计数参数无效');
  const r=rectangle(roi,width,height),seen=new Uint8Array(r.w*r.h),objects=[];const stack=[];
  for(let start=0;start<seen.length;start++){
   if(seen[start])continue;seen[start]=1;const sx=start%r.w,sy=Math.floor(start/r.w);if(isExcluded(sx+r.x,sy+r.y,exclusions)||pixels[((sy+r.y)*width+sx+r.x)*4+nuclearChannel]<=nuclearThreshold)continue;
   stack.push(start);let area=0,sum=0,cx=0,cy=0,edge=false;
   while(stack.length){const k=stack.pop(),x=k%r.w,y=Math.floor(k/r.w);area++;cx+=x+r.x;cy+=y+r.y;sum+=pixels[((y+r.y)*width+x+r.x)*4+targetChannel];if(x===0||y===0||x===r.w-1||y===r.h-1)edge=true;
    for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){const nx=x+dx,ny=y+dy;if(nx<0||ny<0||nx>=r.w||ny>=r.h)continue;const nk=ny*r.w+nx;if(seen[nk])continue;seen[nk]=1;if(!isExcluded(nx+r.x,ny+r.y,exclusions)&&pixels[((ny+r.y)*width+nx+r.x)*4+nuclearChannel]>nuclearThreshold)stack.push(nk);}
   }
   if(area>=minArea&&area<=maxArea&&!(excludeEdge&&edge))objects.push({x:cx/area,y:cy/area,area,targetMean:sum/area-background,positive:sum/area-background>targetThreshold});
  }
  const positive=objects.filter(o=>o.positive).length;return{objects,total:objects.length,positive,positivePercent:objects.length?100*positive/objects.length:null};
 }
 function isExcluded(x,y,regions){
  return regions.some(r=>x>=r.x&&x<r.x+r.w&&y>=r.y&&y<r.y+r.h);
 }
 function thresholdValue(pixels,i,channel,background){
  return channelValue(pixels,i,channel)-background;
 }
 function measureThreshold(pixels,width,height,roi,channel,minThr,maxThr,scale=null,{exclusions=[],background=0,onPositive}={}){
  imageInput(pixels,width,height);channelInput(channel);intensityInput(background);scaleInput(scale);
  exclusions=regionsInput(exclusions,width,height);
  if(![minThr,maxThr].every(v=>Number.isInteger(v)&&v>=0&&v<=255)||minThr>maxThr)throw Error('Invalid threshold range');
  if(onPositive!==undefined&&typeof onPositive!=='function')throw Error('掩膜回调无效');
  const r=rectangle(roi,width,height);
  let count=0,eligible=0,sum=0,min=Infinity,max=-Infinity;
  for(let y=r.y;y<r.y+r.h;y++)for(let x=r.x;x<r.x+r.w;x++){
   const i=(y*width+x)*4;
   if(isExcluded(x,y,exclusions))continue;
   eligible++;
   const v=thresholdValue(pixels,i,channel,background);
   if(v<minThr||v>maxThr)continue;
   onPositive?.(i);
   count++;sum+=v;min=Math.min(min,v);max=Math.max(max,v);
  }
  const pixelArea=scale===null?1:scale**2;
  return{minThr,maxThr,thresholdPixels:count,thresholdArea:count*pixelArea,thresholdAreaUnit:scale===null?'px²':'µm²',thresholdMean:count?sum/count:null,thresholdMin:count?min:null,thresholdMax:count?max:null,thresholdRawIntDen:sum,thresholdIntDen:sum*pixelArea,thresholdPercent:eligible?100*count/eligible:null};
 }
 function colocalization(pixels,width,height,roi,channelA,channelB,{backgroundA=0,backgroundB=0,thresholdA=0,thresholdB=0,exclusions=[]}={}){
  imageInput(pixels,width,height);channelInput(channelA,false);channelInput(channelB,false);
  if(channelA===channelB)throw Error('共定位需选择两个不同通道');
  intensityInput(backgroundA,backgroundB,thresholdA,thresholdB);exclusions=regionsInput(exclusions,width,height);
  const r=rectangle(roi,width,height);
  let n=0,meanA=0,meanB=0,m2A=0,m2B=0,cov=0,sumA=0,sumB=0,sharedA=0,sharedB=0,positivePixelsA=0,positivePixelsB=0,overlapPixels=0,saturatedA=0,saturatedB=0;
  for(let y=r.y;y<r.y+r.h;y++)for(let x=r.x;x<r.x+r.w;x++){
   if(isExcluded(x,y,exclusions))continue;
   const i=(y*width+x)*4,a=channelValue(pixels,i,channelA)-backgroundA,b=channelValue(pixels,i,channelB)-backgroundB;
   n++;const da=a-meanA,db=b-meanB;meanA+=da/n;meanB+=db/n;
   m2A+=da*(a-meanA);m2B+=db*(b-meanB);cov+=da*(b-meanB);
   // Pearson uses signed values. Thresholded Manders uses only each
   // channel's nonnegative signal strictly above its own threshold.
   const positiveA=a>thresholdA,positiveB=b>thresholdB;
   if(positiveA){positivePixelsA++;sumA+=Math.max(0,a);}
   if(positiveB){positivePixelsB++;sumB+=Math.max(0,b);}
   if(positiveA&&positiveB){overlapPixels++;sharedA+=Math.max(0,a);sharedB+=Math.max(0,b);}
   if(saturatedPixel(pixels,i,channelA))saturatedA++;
   if(saturatedPixel(pixels,i,channelB))saturatedB++;
  }
  if(!n)throw Error('ROI 全部被排除');
  const pearsonR=m2A>0&&m2B>0?Math.max(-1,Math.min(1,cov/Math.sqrt(m2A*m2B))):null;
  return{pixels:n,pearsonR,tM1:sumA?sharedA/sumA:null,tM2:sumB?sharedB/sumB:null,positivePixelsA,positivePixelsB,overlapPixels,overlapPercent:100*overlapPixels/n,saturatedPercentA:100*saturatedA/n,saturatedPercentB:100*saturatedB/n,backgroundA,backgroundB,thresholdA,thresholdB};
 }
 function otsuThreshold(pixels,width,height,rois,channel,{exclusions=[]}={}){
  imageInput(pixels,width,height);channelInput(channel,false);
  rois=regionsInput(rois,width,height);exclusions=regionsInput(exclusions,width,height);
  if(!rois.length)throw Error('请先选择 ROI');
  const histogram=new Uint32Array(256),seen=new Uint8Array(width*height);
  // Build one histogram over the union of ROIs, excluding annotations.
  for(const roi of rois){
   const r=roi;
   for(let y=r.y;y<r.y+r.h;y++)for(let x=r.x;x<r.x+r.w;x++){
    const p=y*width+x;if(seen[p]||isExcluded(x,y,exclusions))continue;seen[p]=1;
    const value=channelValue(pixels,p*4,channel);
    if(!Number.isInteger(value))throw Error('Otsu 阈值需要 8 位整数通道');
    histogram[value]++;
   }
  }
  let total=0,sum=0;
  histogram.forEach((count,value)=>{total+=count;sum+=count*value;});
  let left=0,leftSum=0,best=0,threshold=null;
  for(let value=0;value<255;value++){
   left+=histogram[value];leftSum+=histogram[value]*value;
   if(!left||left===total)continue;
   const right=total-left;
   const score=left*right*(leftSum/left-(sum-leftSum)/right)**2;
   if(score>best){best=score;threshold=value;}
  }
  if(threshold===null)throw Error('核通道没有足够的强度差异，无法估算阈值');
  return threshold;
 }
 return{rectangle,measure,backgroundStats,colocalization,summarize,csv,countObjects,otsuThreshold,measureThreshold};
});
