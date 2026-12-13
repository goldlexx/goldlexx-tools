import { DocumentError } from './contracts.ts';
// Only approved release resources; no user-controlled URL or payload. Fetch with bounded concurrency.
export async function prepareDocumentOffline(rotate:boolean,signal:AbortSignal,onProgress:(done:number,total:number)=>void, qpdf=true) {
  if(!('serviceWorker' in navigator) || !navigator.serviceWorker.controller) throw new DocumentError('engine-unavailable');
  const base=import.meta.env.BASE_URL;
  const response=await fetch(base+'pdf-engine-manifest.json',{signal});
  const cacheName=response.headers.get('X-Goldlexx-PDF-Cache');
  const prefix='image-tools-static-'+base+'-pdf-';
  if(!response.ok||!cacheName?.startsWith(prefix)||! /^[0-9a-f]{16}$/.test(cacheName.slice(prefix.length)))throw new DocumentError('engine-unavailable');
  const files:unknown=await response.json();
  if(!Array.isArray(files)||files.some(f=>typeof f!=='string'||! /^(engine|pdfjs)\/[a-zA-Z0-9._/-]+$/.test(f)||f.includes('..')))throw new DocumentError('engine-unavailable');
  const targets=(files as string[]).filter(f=>qpdf&&f.startsWith('engine/')&&!f.startsWith('engine/notices/')||rotate&&f.startsWith('pdfjs/'));
  if((qpdf&&(!targets.includes('engine/qpdf.wasm')||!targets.includes('engine/qpdf.mjs')))||(rotate&&!targets.includes('pdfjs/build/pdf.worker.mjs')))throw new DocumentError('engine-unavailable');
  signal.throwIfAborted();
  const batch=new AbortController();
  const onAbort=()=>batch.abort(signal.reason);
  signal.addEventListener('abort',onAbort,{once:true});
  let next=0, completed=0;
  const concurrency=Math.min(6, targets.length);
  const worker=async()=>{
    while(!batch.signal.aborted){
      const index=next++;
      if(index>=targets.length)return;
      const path=base+'pdf-engines/'+targets[index];
      let res:Response;
      try{
        res=await fetch(path,{signal:batch.signal});
      }catch(error){
        if(!batch.signal.aborted)batch.abort(error);
        throw error;
      }
      if(!res.ok||res.redirected){
        const err=new DocumentError('engine-unavailable');
        batch.abort(err);
        throw err;
      }
      void res.body?.cancel().catch(()=>undefined);
      onProgress(++completed,targets.length);
    }
  };
  try{
    await Promise.all(Array.from({length:concurrency},worker));
  }finally{
    signal.removeEventListener('abort',onAbort);
    signal.throwIfAborted();
  }
  // Check only the pack selected by the controlling release.
  const keys=await (await caches.open(cacheName)).keys();
  const cached=new Set(keys.map(req=>new URL(req.url).pathname));
  if(targets.some(f=>!cached.has(base+'pdf-engines/'+f)))throw new DocumentError('engine-unavailable');
}
