import type { AudioErrorCode, AudioInputProfile, AudioProgress, AudioResult, AudioWorkerRequest, AudioWorkerResponse } from './contracts.ts';
import { audioLimits } from './limits.ts';

export class AudioError extends Error {
  constructor(readonly code: AudioErrorCode) { super(code); }
}
type WorkerFactory = () => Worker;
const TEMP_DIRECTORY = 'goldlexx-audio-temp';
const RESULT_LOCK_PREFIX = 'goldlexx-audio-result:';
async function acquireResultLock(key:string):Promise<()=>void>{
  if(!navigator.locks)return ()=>{};
  let releaseGate:()=>void=()=>{};
  let resolveAcquired!:(locked:boolean)=>void;
  const acquired=new Promise<boolean>(resolve=>{resolveAcquired=resolve;});
  const gate=new Promise<void>(resolve=>{releaseGate=resolve;});
  try{
    // Queue behind any stale-cleanup attempt, then hold the lock for the entire
    // snapshot/read lifetime. Acquiring it after getFile() leaves a deletion race.
    const request=navigator.locks.request(RESULT_LOCK_PREFIX+key,{mode:'exclusive'},async lock=>{
      resolveAcquired(Boolean(lock));
      if(lock)await gate;
    });
    request.catch(()=>resolveAcquired(false));
    const locked=await acquired;
    if(!locked){await request.catch(()=>{});return ()=>{};}
    let released=false;
    return ()=>{if(!released){released=true;releaseGate();}};
  }catch{return ()=>{};}
}
async function readOpfsFile(key: string): Promise<{ file: Blob; cleanup: () => Promise<void>; storage:'opfs'|'buffer' }> {
  const releaseLock=await acquireResultLock(key);
  let lockReleased=false;
  const release=()=>{if(!lockReleased){lockReleased=true;releaseLock();}};
  try{
    const storage = navigator.storage as unknown as { getDirectory: () => Promise<any> };
    const root = await storage.getDirectory();
    const directory = await root.getDirectoryHandle(TEMP_DIRECTORY);
    const handle = await directory.getFileHandle(key);
    const file = await handle.getFile();
    let removed = false;
    const cleanup = async () => {
      if (removed) { release(); return; }
      try {
        for(let attempt=0;attempt<5;attempt++){
          try{await directory.removeEntry(key);removed=true;break;}
          catch(error){
            if(error instanceof DOMException&&error.name==='NotFoundError'){removed=true;break;}
            if(attempt<4)await new Promise<void>(resolve=>setTimeout(resolve,100*(attempt+1)));
          }
        }
      } finally { release(); }
    };
    if(file.size<=audioLimits.bufferBytes){
      // Small results fit the existing in-memory output budget. Materialize them
      // before unlinking: Firefox may keep a File snapshot backed by the OPFS entry.
      const bytes=await file.arrayBuffer();
      const blob=new Blob([bytes],{type:file.type});
      await cleanup();
      return {file:blob,cleanup,storage:'buffer'};
    }
    // Large results stay in OPFS to avoid duplicating up to 128 MiB in RAM.
    // Keep the lock until the owning tool clears the result or leaves the page.
    return {file,cleanup,storage:'opfs'};
  }catch(error){release();throw error;}
}
// Remove only the terminated job's own files. Retry briefly if a sync handle is
// still closing after worker termination; do not touch other tabs or jobs.
async function cleanupJobFiles(jobId:string){
  if(!/^[a-f0-9-]{36}$/i.test(jobId))return;
  try{
    const root=await navigator.storage.getDirectory();
    const directory=await root.getDirectoryHandle(TEMP_DIRECTORY);
    for(const extension of ['wav','mp3','ogg','opus','flac','m4a','m4r']){
      const key='job-'+jobId+'.'+extension;
      for(let attempt=0;attempt<5;attempt++){
        try{await directory.removeEntry(key);break;}
        catch(error){if(error instanceof DOMException&&error.name==='NotFoundError')break;
          if(attempt<4)await new Promise<void>(resolve=>setTimeout(resolve,100*(attempt+1)));
        }
      }
    }
  }catch{/* Storage unavailable or already removed. */}
}
export async function cleanupStaleAudioTempFiles(maxAgeMs=30*60*1000):Promise<void>{
  try{
    const storage=navigator.storage as unknown as {getDirectory?:()=>Promise<any>};
    if(typeof storage.getDirectory!=='function')return;
    const root=await storage.getDirectory();
    const directory=await root.getDirectoryHandle(TEMP_DIRECTORY);
    const entries=(directory as {entries?:()=>AsyncIterableIterator<[string,any]>}).entries;
    if(typeof entries!=='function')return;
    const locks=navigator.locks;
    // Without cross-tab locks, wait longer before pruning so a long-lived result
    // in another tab is not removed while it is still being previewed/downloaded.
    const safeAge=locks?maxAgeMs:Math.max(maxAgeMs,24*60*60*1000);
    const now=Date.now();
    for await(const [name,handle] of entries.call(directory)){
      if(handle.kind!=='file'||!/^job-[a-f0-9-]{36}\.(?:wav|mp3|ogg|opus|flac|m4a|m4r)$/i.test(name))continue;
      try{
        const file=await handle.getFile();
        if(now-file.lastModified<safeAge)continue;
        if(locks){
          await locks.request(RESULT_LOCK_PREFIX+name,{mode:'exclusive',ifAvailable:true},async lock=>{
            if(lock)await directory.removeEntry(name);
          });
        }else await directory.removeEntry(name);
      }catch{/* An active, locked or already removed file is left untouched. */}
    }
  }catch{/* OPFS is unavailable or not permitted in this browser. */}
}
export class AudioDispatcher {
  private stopActive: (() => void) | undefined;
  private disposed = false;
  constructor(private readonly createWorker: WorkerFactory = () => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })) {}
  get busy() { return Boolean(this.stopActive); }
  probe(file: File, signal?: AbortSignal, onProgress?: (progress: AudioProgress) => void, purpose: 'convert' | 'trim' | 'merge' | 'volume' | 'speed' | 'extract' = 'convert'): Promise<AudioInputProfile> {
    return this.request({ type: 'probe', jobId: crypto.randomUUID(), file, purpose }, signal, onProgress);
  }
  convertToWav(file: File, signal?: AbortSignal, onProgress?: (progress: AudioProgress) => void): Promise<AudioResult> {
    return this.request({ type: 'convert-wav', jobId: crypto.randomUUID(), file }, signal, onProgress);
  }
  convertToM4a(file:File,signal?:AbortSignal,onProgress?:(progress:AudioProgress)=>void):Promise<AudioResult>{
    return this.request({type:'convert-m4a',jobId:crypto.randomUUID(),file},signal,onProgress);
  }
  convertToFlac(file:File,signal?:AbortSignal,onProgress?:(progress:AudioProgress)=>void):Promise<AudioResult>{
    return this.request({type:'convert-flac',jobId:crypto.randomUUID(),file},signal,onProgress);
  }
  convertToMp3(file: File, signal?: AbortSignal, onProgress?: (progress: AudioProgress) => void, bitrate = 128000): Promise<AudioResult> {
    return this.request({ type: 'convert-mp3', jobId: crypto.randomUUID(), file, bitrate }, signal, onProgress);
  }
  convertToOpus(file: File, signal?: AbortSignal, onProgress?: (progress: AudioProgress) => void, bitrate = 96000): Promise<AudioResult> {
    return this.request({ type: 'convert-opus', jobId: crypto.randomUUID(), file, bitrate }, signal, onProgress);
  }
  equalizeToWav(file:File,gains:number[],signal?:AbortSignal,onProgress?:(progress:AudioProgress)=>void):Promise<AudioResult>{
    return this.request({type:'equalizer-wav',jobId:crypto.randomUUID(),file,gains},signal,onProgress);
  }
  denoiseToWav(file:File,strength:number,signal?:AbortSignal,onProgress?:(progress:AudioProgress)=>void):Promise<AudioResult>{
    return this.request({type:'denoise-wav',jobId:crypto.randomUUID(),file,strength},signal,onProgress);
  }
  silenceToWav(file: File, thresholdDb:number, minPauseSeconds:number, signal?:AbortSignal, onProgress?:(progress:AudioProgress)=>void):Promise<AudioResult>{
    return this.request({type:'silence-wav',jobId:crypto.randomUUID(),file,thresholdDb,minPauseSeconds},signal,onProgress);
  }
  reverseToWav(file:File,signal?:AbortSignal,onProgress?:(progress:AudioProgress)=>void):Promise<AudioResult>{
    return this.request({type:'reverse-wav',jobId:crypto.randomUUID(),file},signal,onProgress);
  }
  ringtoneToM4r(file:File,startSeconds:number,endSeconds:number,fades:{fadeInSeconds:number;fadeOutSeconds:number},signal?:AbortSignal,onProgress?:(progress:AudioProgress)=>void):Promise<AudioResult>{
    return this.request({type:'ringtone-m4r',jobId:crypto.randomUUID(),file,startSeconds,endSeconds,...fades},signal,onProgress);
  }
  ringtoneToMp3(file: File, startSeconds: number, endSeconds: number, fades: {fadeInSeconds:number;fadeOutSeconds:number}, signal?: AbortSignal, onProgress?: (progress: AudioProgress) => void): Promise<AudioResult> {
    return this.request({type:'ringtone-mp3',jobId:crypto.randomUUID(),file,startSeconds,endSeconds,...fades},signal,onProgress);
  }
  trimToWav(file: File, startSeconds: number, endSeconds: number, signal?: AbortSignal, onProgress?: (progress: AudioProgress) => void, fades?: { fadeInSeconds: number; fadeOutSeconds: number }): Promise<AudioResult> {
    return this.request({ type: 'trim-wav', jobId: crypto.randomUUID(), file, startSeconds, endSeconds, ...fades }, signal, onProgress);
  }
  mergeToWav(files: File[], signal?: AbortSignal, onProgress?: (progress: AudioProgress) => void): Promise<AudioResult> {
    return this.request({ type: 'merge-wav', jobId: crypto.randomUUID(), files }, signal, onProgress);
  }
  volumeToWav(file: File, options: { gainDb: number; normalizePeak: boolean; targetPeakDb: number; protectClipping: boolean }, signal?: AbortSignal, onProgress?: (progress: AudioProgress) => void): Promise<AudioResult> {
    return this.request({ type: 'volume-wav', jobId: crypto.randomUUID(), file, ...options }, signal, onProgress);
  }
  pitchToWav(file: File, semitones: number, signal?: AbortSignal, onProgress?: (progress: AudioProgress) => void): Promise<AudioResult> {
    return this.request({ type: 'pitch-wav', jobId: crypto.randomUUID(), file, semitones }, signal, onProgress);
  }
  speedToWav(file: File, speed: number, signal?: AbortSignal, onProgress?: (progress: AudioProgress) => void): Promise<AudioResult> {
    return this.request({ type: 'speed-wav', jobId: crypto.randomUUID(), file, speed }, signal, onProgress);
  }
  private request<T extends AudioInputProfile | AudioResult>(
    request: Exclude<AudioWorkerRequest,{type:'cancel'}>,
    signal?: AbortSignal, onProgress?: (progress: AudioProgress) => void,
  ): Promise<T> {
    if (this.disposed || signal?.aborted) return Promise.reject(new AudioError('cancelled'));
    if (this.stopActive) return Promise.reject(new AudioError('worker-error'));
    return new Promise<T>((resolve, reject) => {
      let worker: Worker;
      try { worker = this.createWorker(); }
      catch { reject(new AudioError('worker-error')); return; }
      let settled = false, cancelling = false;
      let cancelTimer: ReturnType<typeof setTimeout> | undefined;
      const finish = (error?: AudioError, result?: T) => {
        if (settled) return;
        settled = true;
        clearTimeout(timeout);
        if (cancelTimer) clearTimeout(cancelTimer);
        signal?.removeEventListener('abort', cancel);
        worker.onmessage = null; worker.onerror = null; worker.onmessageerror = null;
        worker.terminate();
        if(error){
          void cleanupJobFiles(request.jobId).finally(()=>{this.stopActive=undefined;reject(error);});
        }else{this.stopActive=undefined;resolve(result!);}
      };
      const cancel = () => {
        if (settled||cancelling) return;
        cancelling=true;
        try { worker.postMessage({ type: 'cancel', jobId: request.jobId } satisfies AudioWorkerRequest); } catch {}
        cancelTimer = setTimeout(() => finish(new AudioError('cancelled')), 1800);
      };
      const timeout = setTimeout(() => finish(new AudioError('timeout')), 180_000);
      this.stopActive = cancel;
      signal?.addEventListener('abort', cancel, { once: true });
      worker.onmessage = async ({ data }: MessageEvent<AudioWorkerResponse>) => {
        if (settled || !data || data.jobId !== request.jobId) return;
        if(cancelling){if(data.type==='complete'||data.type==='failed'||data.type==='probe-complete')finish(new AudioError('cancelled'));return;}
        if (data.type === 'progress') {
          const p = data.progress;
          if (!p || !Number.isFinite(p.processedFrames) || p.processedFrames < 0 ||
            (p.totalFrames !== undefined && (!Number.isFinite(p.totalFrames) || p.totalFrames <= 0 || p.processedFrames > p.totalFrames * 1.02))) {
            finish(new AudioError('worker-error')); return;
          }
          try { onProgress?.(p); } catch { cancel(); }
          return;
        }
        if (data.type === 'failed') { finish(new AudioError(data.code)); return; }
        if (data.type === 'probe-complete') {
          if (!data.profile || !data.canConvertToWav || !Number.isFinite(data.profile.durationSeconds) ||
            !Number.isFinite(data.profile.sampleRate) || !Number.isFinite(data.profile.channels)) {
            finish(new AudioError('worker-error')); return;
          }
          finish(undefined, data.profile as T); return;
        }
        if (data.type === 'complete') {
          try {
            let cleanup: (() => Promise<void>) | undefined;
            let rawBlob: Blob;
            let resultStorage:'opfs'|'buffer'=data.output.kind==='opfs'?'opfs':'buffer';
            if (data.output.kind === 'blob') rawBlob = data.output.blob;
            else { const stored = await readOpfsFile(data.output.key); rawBlob = stored.file; cleanup = stored.cleanup; resultStorage=stored.storage; }
            if(settled||cancelling){await cleanup?.().catch(()=>{});cleanup=undefined;finish(new AudioError('cancelled'));return;}
            const expectedMime = (request.type === 'convert-mp3' || request.type === 'ringtone-mp3') ? 'audio/mpeg' : (request.type === 'convert-m4a' || request.type === 'ringtone-m4r') ? 'audio/mp4' : request.type === 'convert-flac' ? 'audio/flac' : request.type === 'convert-opus' ? 'audio/ogg' : 'audio/wav';
            const blob = rawBlob.type === expectedMime ? rawBlob : rawBlob.slice(0,rawBlob.size,expectedMime);
            if (!(blob instanceof Blob) || blob.size !== data.bytes || data.mime !== expectedMime ||
              !Number.isSafeInteger(data.bytes) || data.bytes <= 44) {
              await cleanup?.().catch(()=>{});cleanup=undefined;finish(new AudioError('worker-error')); return;
            }
            // Small OPFS outputs are materialized in memory and unlinked immediately.
            // Large outputs remain in OPFS under a cross-tab lock until the owning tool clears them.
            finish(undefined, {
              blob, fileName: data.fileName, bytes: data.bytes, durationSeconds: data.durationSeconds,
              sampleRate: data.sampleRate, channels: data.channels,
              appliedGainDb: data.appliedGainDb, sourcePeakDb: data.sourcePeakDb,
              outputPeakDb: data.outputPeakDb, clippingPrevented: data.clippingPrevented,
              storage: resultStorage, cleanup,
            } as T);
          } catch { finish(new AudioError('quota')); }
        }
      };
      worker.onerror = event => { event.preventDefault(); finish(new AudioError('worker-error')); };
      worker.onmessageerror = () => finish(new AudioError('worker-error'));
      if (signal?.aborted) { cancel(); return; }
      try { worker.postMessage(request); }
      catch { finish(new AudioError('worker-error')); }
    });
  }
  cancel() { this.stopActive?.(); }
  dispose() { this.disposed = true; this.cancel(); }
}
