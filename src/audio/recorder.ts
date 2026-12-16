// MediaRecorder uses the browser's own encoder and never uploads recordings.
const maxSeconds=600, maxBytes=64*1024*1024;
const formats=[
  ['audio/webm;codecs=opus','webm'],['audio/ogg;codecs=opus','ogg'],['audio/mp4;codecs=mp4a.40.2','m4a'],['audio/mp4','m4a']
] as const;
export function recordingExtension(mime:string):string|null{
  const type=mime.split(';')[0].trim().toLowerCase();
  return type==='audio/webm'?'webm':type==='audio/ogg'?'ogg':type==='audio/mp4'||type==='audio/x-m4a'?'m4a':type==='audio/wav'?'wav':null;
}
export function formatRecordingTime(seconds:number){
  const n=Math.max(0,Math.floor(seconds));
  return Math.floor(n/60).toString().padStart(2,'0')+':'+(n%60).toString().padStart(2,'0');
}
export function bindAudioRecorder(lang:'ru'|'en'){
  const root=document.querySelector<HTMLElement>('[data-audio-tool="record"]');
  if(!root)return;
  const t=lang==='ru'?{ready:'Нажмите «Записать», чтобы включить микрофон.',asking:'Разрешите доступ к микрофону.',recording:'Идёт запись…',paused:'Запись на паузе.',saving:'Сохраняем запись…',done:'Запись готова.',denied:'Нет доступа к микрофону. Проверьте разрешения браузера.',unsupported:'Запись звука недоступна в этом браузере.',failed:'Не удалось сохранить запись. Попробуйте снова.',limit:'Достигнут лимит записи.',start:'Записать',again:'Новая запись',pause:'Пауза',resume:'Продолжить'}:{ready:'Press Record to enable the microphone.',asking:'Allow access to the microphone.',recording:'Recording…',paused:'Recording paused.',saving:'Saving recording…',done:'Recording ready.',denied:'Microphone access denied or unavailable. Check your browser permissions.',unsupported:'Recording is unavailable in this browser.',failed:'Could not save the recording. Try again.',limit:'Recording limit reached.',start:'Record',again:'New recording',pause:'Pause',resume:'Resume'};
  const start=root.querySelector<HTMLButtonElement>('#audio-record-start')!;
  const pause=root.querySelector<HTMLButtonElement>('#audio-record-pause')!;
  const stop=root.querySelector<HTMLButtonElement>('#audio-record-stop')!;
  const timer=root.querySelector<HTMLElement>('#audio-record-time')!;
  const status=root.querySelector<HTMLElement>('#audio-status')!;
  const panel=root.querySelector<HTMLElement>('#audio-record-result')!;
  const preview=root.querySelector<HTMLAudioElement>('#audio-record-preview')!;
  const download=root.querySelector<HTMLButtonElement>('#audio-record-download')!;
  const details=root.querySelector<HTMLElement>('#audio-result-details')!;
  let state:'idle'|'asking'|'recording'|'paused'|'saving'='idle';
  let stream:MediaStream|undefined, recorder:MediaRecorder|undefined, chunks:Blob[]=[], bytes=0;
  let elapsed=0, started=0, clock:ReturnType<typeof setInterval>|undefined, url:string|undefined, filename='', generation=0, disposed=false, limit=false;
  const supported=typeof MediaRecorder!=='undefined'&&Boolean(navigator.mediaDevices?.getUserMedia)&&formats.some(([mime])=>MediaRecorder.isTypeSupported(mime));
  const setStatus=(message:string,error=false)=>{status.textContent=message;status.dataset.state=error?'error':'info';};
  const duration=()=>elapsed+(state==='recording'?(performance.now()-started)/1000:0);
  const update=()=>{
    start.disabled=!supported||state!=='idle';
    pause.disabled=state!=='recording'&&state!=='paused';
    stop.disabled=state!=='recording'&&state!=='paused';
    pause.textContent=state==='paused'?t.resume:t.pause;
    start.textContent=url?t.again:t.start;
    timer.textContent=formatRecordingTime(Math.min(maxSeconds,duration()));
  };
  const release=()=>{stream?.getTracks().forEach(track=>track.stop());stream=undefined;if(clock!==undefined){clearInterval(clock);clock=undefined;}};
  const clearResult=()=>{if(url)URL.revokeObjectURL(url);url=undefined;filename='';preview.removeAttribute('src');preview.load();panel.hidden=true;};
  const fail=(message:string)=>{generation++;const active=recorder;recorder=undefined;if(active&&active.state!=='inactive')try{active.stop();}catch{}release();chunks=[];bytes=0;state='idle';setStatus(message,true);update();};
  const finish=()=>{
    if(!recorder||!['recording','paused'].includes(state))return;
    elapsed=duration();state='saving';update();setStatus(t.saving);
    try{recorder.stop();release();}catch{fail(t.failed);}
  };
  start.addEventListener('click',async()=>{
    if(!supported||state!=='idle'||disposed)return;
    const token=++generation;
    state='asking';setStatus(t.asking);update();
    let acquired:MediaStream;
    try{acquired=await navigator.mediaDevices.getUserMedia({audio:true,video:false});}
    catch{if(token===generation&&!disposed){state='idle';setStatus(t.denied,true);update();}return;}
    if(token!==generation||disposed){acquired.getTracks().forEach(track=>track.stop());return;}
    stream=acquired;
    try{
      const mime=formats.find(([candidate])=>MediaRecorder.isTypeSupported(candidate))![0];
      const active=new MediaRecorder(acquired,{mimeType:mime,audioBitsPerSecond:128000});
      recorder=active;chunks=[];bytes=0;elapsed=0;limit=false;
      active.ondataavailable=event=>{
        if(token!==generation||disposed||!event.data.size)return;
        if(bytes+event.data.size>maxBytes){fail(t.failed+' '+t.limit);return;}
        chunks.push(event.data);bytes+=event.data.size;
      };
      active.onerror=()=>{if(token===generation&&!disposed)fail(t.failed);};
      active.onstop=()=>{
        if(token!==generation||disposed)return;
        if(state==='recording')elapsed=duration();
        release();recorder=undefined;state='idle';
        const actualMime=active.mimeType||chunks[0]?.type||mime;
        const extension=recordingExtension(actualMime);
        if(!extension||!bytes){chunks=[];bytes=0;setStatus(t.failed,true);update();return;}
        const blob=new Blob(chunks,{type:actualMime});chunks=[];bytes=0;
        clearResult();url=URL.createObjectURL(blob);
        filename='recording-'+new Date().toISOString().replace(/[:.]/g,'-')+'.'+extension;
        preview.src=url;panel.hidden=false;
        details.textContent=formatRecordingTime(elapsed)+' · '+(blob.size/1024).toFixed(1)+(lang==='ru'?' КиБ · ':' KiB · ')+extension.toUpperCase();
        root.dispatchEvent(new CustomEvent('audio:record-result',{detail:{blob,fileName:filename,durationSeconds:elapsed}}));
        setStatus(limit?t.limit+' '+t.done:t.done);update();
      };
      for(const track of acquired.getAudioTracks())track.addEventListener('ended',()=>{if(token===generation&&!disposed)finish();},{once:true});
      active.start(250);clearResult();started=performance.now();state='recording';
      clock=setInterval(()=>{if(duration()>=maxSeconds){limit=true;finish();}else update();},200);
      setStatus(t.recording);update();
    }catch{fail(t.failed);}
  });
  pause.addEventListener('click',()=>{
    if(!recorder)return;
    try{
      if(state==='recording'){const seconds=duration();recorder.pause();elapsed=seconds;state='paused';setStatus(t.paused);}
      else if(state==='paused'){recorder.resume();started=performance.now();state='recording';setStatus(t.recording);}
      update();
    }catch{fail(t.failed);}
  });
  stop.addEventListener('click',finish);
  download.addEventListener('click',()=>{if(!url||!filename)return;const a=document.createElement('a');a.href=url;a.download=filename;document.body.append(a);a.click();a.remove();});
  window.addEventListener('pagehide',()=>{disposed=true;generation++;if(recorder&&recorder.state!=='inactive')try{recorder.stop();}catch{}release();chunks=[];clearResult();},{once:true});
  setStatus(supported?t.ready:t.unsupported,!supported);update();
}
