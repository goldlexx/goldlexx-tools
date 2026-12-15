// Isolated OCR experiment. No production imports.
export const limits={imageBytes:10_000_000,pdfBytes:20_000_000,pages:20,pagePixels:4_000_000,totalPixels:40_000_000,side:4096,timeoutMs:120_000,textLength:500_000};
const root=new URL('/ocr-assets/',location.origin),pdfRoot=new URL('/pdfjs/',location.origin);
const fail=code=>{throw Error(code);};
function dimensions(w,h){
 if(!Number.isSafeInteger(w)||!Number.isSafeInteger(h)||w<1||h<1||Math.max(w,h)>limits.side||w*h>limits.pagePixels)fail('pixel-limit');
 return w*h;
}
function race(p,signal){
 return new Promise((resolve,reject)=>{
  const finish=(fn,v)=>{signal.removeEventListener('abort',cancel);fn(v);};
  const cancel=()=>finish(reject,signal.reason);
  signal.addEventListener('abort',cancel,{once:true});
  Promise.resolve(p).then(v=>finish(resolve,v),e=>finish(reject,e));
  if(signal.aborted)cancel();
 });
}
function canvas(w,h){
 dimensions(w,h);const c=document.createElement('canvas');c.width=w;c.height=h;
 const ctx=c.getContext('2d',{alpha:false});if(!ctx)fail('canvas-unavailable');ctx.fillStyle='#fff';ctx.fillRect(0,0,w,h);return {c,ctx};
}
const encode=(c,s)=>race(new Promise((resolve,reject)=>c.toBlob(b=>b&&b.size?resolve(b):reject(Error('encode-failed')),'image/png')),s);
async function checkedPng(file,signal){
 if(file.size<24)fail('invalid-png');
 const bytes=new Uint8Array(await race(file.slice(0,24).arrayBuffer(),signal));
 if(![137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v)||String.fromCharCode(...bytes.slice(12,16))!=='IHDR')fail('png-only');
 const dv=new DataView(bytes.buffer),w=dv.getUint32(16),h=dv.getUint32(20);dimensions(w,h);
 const pending=createImageBitmap(file);pending.then(b=>{if(signal.aborted)b.close();},()=>{});
 const bitmap=await race(pending,signal);
 try{signal.throwIfAborted();if(bitmap.width!==w||bitmap.height!==h)fail('image-size-mismatch');const {c,ctx}=canvas(w,h);try{ctx.drawImage(bitmap,0,0);return await encode(c,signal);}finally{c.width=0;c.height=0;}}
 finally{bitmap.close();}
}
let active=false;
export async function recognizeLocal({file,kind,language,signal:external,progress=()=>{}}){
 if(active)fail('busy');
 if(!['eng','rus','eng+rus'].includes(language)||!['png','pdf'].includes(kind))fail('invalid-option');
 if(!(file instanceof Blob)||!file.size||file.size>(kind==='png'?limits.imageBytes:limits.pdfBytes))fail('input-limit');
 const controller=new AbortController(),signal=controller.signal,cancel=()=>controller.abort(external?.reason);
 external?.addEventListener('abort',cancel,{once:true});if(external?.aborted)cancel();
 const timer=setTimeout(()=>controller.abort(Error('ocr-timeout')),limits.timeoutMs);
 let worker,pdfTask,pdf,renderTask,total=0,pageNumber=1,pages=1;active=true;
 const onAbort=()=>{try{renderTask?.cancel();}catch{}};
 signal.addEventListener('abort',onAbort,{once:true});
 try{
  signal.throwIfAborted();let image;
  if(kind==='png')image=await checkedPng(file,signal);
  else{
   const data=new Uint8Array(await race(file.arrayBuffer(),signal));
   if(!/%PDF-\d\.\d/.test(new TextDecoder().decode(data.subarray(0,1024))))fail('invalid-pdf');
   const lib=await race(import(new URL('build/pdf.mjs',pdfRoot).href),signal);
   if(lib.version!=='6.5.438')fail('pdf-version');
   lib.GlobalWorkerOptions.workerSrc=new URL('build/pdf.worker.mjs',pdfRoot).href;
   pdfTask=lib.getDocument({data,isEvalSupported:false,enableXfa:false,useSystemFonts:false,stopAtErrors:true,cMapUrl:new URL('cmaps/',pdfRoot).href,cMapPacked:true,standardFontDataUrl:new URL('standard_fonts/',pdfRoot).href,wasmUrl:new URL('wasm/',pdfRoot).href,iccUrl:new URL('iccs/',pdfRoot).href});
   pdf=await race(pdfTask.promise,signal);pages=pdf.numPages;if(pages<1||pages>limits.pages)fail('page-limit');
  }
  if(!globalThis.Tesseract?.createWorker)fail('engine-unavailable');
  const starting=globalThis.Tesseract.createWorker(language.split('+'),1,{workerPath:new URL('worker.min.js',root).href,corePath:new URL('core/',root).href,langPath:new URL('lang/',root).href,workerBlobURL:false,cacheMethod:'none',gzip:true,logger:m=>{if(!signal.aborted)progress({stage:m.status,page:pageNumber,pages,fraction:m.progress});}});
  starting.then(w=>{if(signal.aborted)void w.terminate().catch(()=>{});},()=>{});
  worker=await race(starting,signal);await race(worker.setParameters({tessedit_pageseg_mode:'6'}),signal);
  const output=[];
  for(pageNumber=1;pageNumber<=pages;pageNumber++){
   signal.throwIfAborted();let blob=image;
   if(pdf){
    const page=await race(pdf.getPage(pageNumber),signal);
    try{
     const vp=page.getViewport({scale:1});if(!Number.isFinite(vp.width)||!Number.isFinite(vp.height)||vp.width<=0||vp.height<=0)fail('invalid-page');
     const scale=Math.min(2.5,Math.sqrt((limits.pagePixels-10000)/(vp.width*vp.height)),(limits.side-1)/Math.max(vp.width,vp.height));
     const viewport=page.getViewport({scale}),w=Math.ceil(viewport.width),h=Math.ceil(viewport.height);
     total+=dimensions(w,h);if(total>limits.totalPixels)fail('total-pixel-limit');
     const {c,ctx}=canvas(w,h);
     try{renderTask=page.render({canvas:c,canvasContext:ctx,viewport,background:'#ffffff'});await race(renderTask.promise,signal);blob=await encode(c,signal);}finally{renderTask=undefined;c.width=0;c.height=0;}
    }finally{page.cleanup();}
   }
   const result=await race(worker.recognize(blob),signal),text=String(result.data.text??'').trim();
   if(output.reduce((n,p)=>n+p.text.length,0)+text.length>limits.textLength)fail('text-limit');
   output.push({page:pageNumber,text,confidence:result.data.confidence});progress({stage:'page-complete',page:pageNumber,pages,fraction:1});
  }
  return output;
 }finally{
  clearTimeout(timer);signal.removeEventListener('abort',onAbort);external?.removeEventListener('abort',cancel);
  try{await worker?.terminate();}catch{}try{await pdfTask?.destroy();}catch{}active=false;
 }
}
