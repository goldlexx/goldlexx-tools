import { audioLimits } from './limits.ts';

const TEMP_DIRECTORY = 'goldlexx-audio-temp';
const RESULT_LOCK_PREFIX = 'goldlexx-audio-result:';

export async function acquireAudioResultLock(key:string):Promise<()=>void>{
  if(!navigator.locks)return ()=>{};
  let releaseGate:()=>void=()=>{};
  let resolveAcquired!:(locked:boolean)=>void;
  const acquired=new Promise<boolean>(resolve=>{resolveAcquired=resolve;});
  const gate=new Promise<void>(resolve=>{releaseGate=resolve;});
  const request=navigator.locks.request(RESULT_LOCK_PREFIX+key,{mode:'exclusive'},async lock=>{
    resolveAcquired(Boolean(lock));
    if(lock)await gate;
  });
  request.catch(()=>resolveAcquired(false));
  const locked=await acquired;
  if(!locked){
    await request;
    throw new Error('Unable to acquire the OPFS result lock');
  }
  let released=false;
  return ()=>{if(!released){released=true;releaseGate();}};
}

export async function readOpfsFile(key:string):Promise<{file:Blob;cleanup:()=>Promise<void>;storage:'opfs'|'buffer'}>{
  const releaseLock=await acquireAudioResultLock(key);
  let lockReleased=false;
  const release=()=>{if(!lockReleased){lockReleased=true;releaseLock();}};
  try{
    const storage=navigator.storage as unknown as {getDirectory:()=>Promise<any>};
    const root=await storage.getDirectory();
    const directory=await root.getDirectoryHandle(TEMP_DIRECTORY);
    const handle=await directory.getFileHandle(key);
    const file=await handle.getFile();
    let removed=false;
    const cleanup=async()=>{
      if(removed){release();return;}
      try{
        for(let attempt=0;attempt<5;attempt++){
          try{await directory.removeEntry(key);removed=true;break;}
          catch(error){
            if(error instanceof DOMException&&error.name==='NotFoundError'){removed=true;break;}
            if(attempt<4)await new Promise<void>(resolve=>setTimeout(resolve,100*(attempt+1)));
          }
        }
      }finally{release();}
    };
    if(file.size<=audioLimits.bufferBytes){
      // Small results fit the in-memory output budget. Materialize before unlinking:
      // Firefox may keep a File snapshot backed by the OPFS entry.
      const bytes=await file.arrayBuffer();
      const blob=new Blob([bytes],{type:file.type});
      await cleanup();
      return {file:blob,cleanup,storage:'buffer'};
    }
    // Large results stay in OPFS to avoid duplicating up to 128 MiB in RAM.
    // Keep the cross-tab lock until the owning tool clears the result or leaves.
    return {file,cleanup,storage:'opfs'};
  }catch(error){release();throw error;}
}

export async function cleanupJobFiles(jobId:string):Promise<void>{
  if(!/^[a-f0-9-]{36}$/i.test(jobId))return;
  try{
    const storage=navigator.storage as unknown as {getDirectory:()=>Promise<any>};
    const root=await storage.getDirectory();
    const directory=await root.getDirectoryHandle(TEMP_DIRECTORY);
    for(const extension of ['wav','mp3','ogg','opus','flac','m4a','m4r']){
      const key='job-'+jobId+'.'+extension;
      try{
        const release=await acquireAudioResultLock(key);
        try{
          for(let attempt=0;attempt<5;attempt++){
            try{await directory.removeEntry(key);break;}
            catch(error){
              if(error instanceof DOMException&&error.name==='NotFoundError')break;
              if(attempt<4)await new Promise<void>(resolve=>setTimeout(resolve,100*(attempt+1)));
            }
          }
        }finally{release();}
      }catch{/* Leave a file in place if its lock cannot safely be acquired. */}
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
        if(locks){
          await locks.request(RESULT_LOCK_PREFIX+name,{mode:'exclusive',ifAvailable:true},async lock=>{
            if(!lock)return;
            const file=await handle.getFile();
            if(now-file.lastModified>=safeAge)await directory.removeEntry(name);
          });
        }else{
          const file=await handle.getFile();
          if(now-file.lastModified>=safeAge)await directory.removeEntry(name);
        }
      }catch{/* An active, locked or already removed file is left untouched. */}
    }
  }catch{/* OPFS is unavailable or not permitted in this browser. */}
}
