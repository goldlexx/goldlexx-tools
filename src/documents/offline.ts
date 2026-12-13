import { DocumentError } from './contracts.ts';
export const offlinePrepareTimeoutMs = 180_000;
const QPDF_PACK_BYTES = 2_650_494;
const PDFJS_PACK_BYTES = 6_044_504;
// Only approved release resources; no user-controlled URL or payload. Fetch with bounded concurrency.
export async function prepareDocumentOffline(
  rotate: boolean,
  signal: AbortSignal,
  onProgress: (done: number, total: number, loadedBytes: number, totalBytes: number) => void,
  qpdf = true,
) {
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
  const totalBytes = (qpdf ? QPDF_PACK_BYTES : 0) + (rotate ? PDFJS_PACK_BYTES : 0);
  const batch=new AbortController();
  const onAbort=()=>batch.abort(signal.reason);
  signal.addEventListener('abort',onAbort,{once:true});
  let next=0, completed=0, loadedBytes=0;
  onProgress(0, targets.length, 0, totalBytes);
  const concurrency=Math.min(6, targets.length);
  const worker=async()=>{
    while(!batch.signal.aborted){
      const index=next++;
      if(index>=targets.length)return;
      const path=base+'pdf-engines/'+targets[index];
      let res:Response, size=0;
      try{
        res=await fetch(path,{signal:batch.signal});
        if(!res.ok||res.redirected)throw new DocumentError('engine-unavailable');
        size=(await res.arrayBuffer()).byteLength;
      }catch(error){
        if(!batch.signal.aborted)batch.abort(error);
        throw error;
      }
      loadedBytes+=size;
      onProgress(++completed,targets.length,Math.min(loadedBytes,totalBytes),totalBytes);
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
