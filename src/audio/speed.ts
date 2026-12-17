import { AudioDispatcher, AudioError } from './dispatcher.ts';
import type { AudioErrorCode, AudioInputProfile, AudioProgress, AudioResult } from './contracts.ts';
import { audioLimits } from './limits.ts';

const messages = {
  ru: {
    probing:'Проверяем аудиофайл…',ready:'Запись готова к обработке.',working:'Меняем скорость с сохранением высоты тона…',
    processing:'Обрабатываем аудио в браузере…',finalizing:'Сохраняем WAV…',done:'Запись с новой скоростью готова.',
    noFile:'Сначала выберите аудиофайл.',invalid:'Не удалось прочитать аудиофайл. Проверьте формат и целостность файла.',
    unsupported:'Этот аудиоформат или профиль обработки не поддерживается текущим инструментом.',
    limits:'Файл или результат превышает текущие ограничения. Попробуйте файл меньшего размера или длительности.',
    quota:'Недостаточно локального хранилища. Освободите место и попробуйте снова.',
    engine:'Не удалось загрузить аудиодвижок. Обновите страницу и повторите попытку.',
    failed:'Не удалось обработать файл. Попробуйте другую запись.',cancelled:'Обработка отменена.',
    source:'Исходная длительность',result:'Длительность результата',speed:'Скорость',pitch:'Высота тона сохраняется',
    opfs:'локальный временный файл',buffer:'память браузера',mono:'моно',stereo:'стерео',
  },
  en: {
    probing:'Checking audio file…',ready:'Recording is ready to process.',working:'Changing speed while preserving pitch…',
    processing:'Processing audio in your browser…',finalizing:'Saving WAV…',done:'The recording with the new speed is ready.',
    noFile:'Choose an audio file first.',invalid:'Could not read this audio file. Check its format and integrity.',
    unsupported:'This audio format or processing profile is not supported by this tool.',
    limits:'The file or output exceeds current limits. Try a smaller or shorter file.',
    quota:'Not enough local storage. Free up space and try again.',
    engine:'Could not load the audio engine. Reload the page and try again.',
    failed:'Could not process this file. Try another recording.',cancelled:'Processing cancelled.',
    source:'Original duration',result:'Result duration',speed:'Speed',pitch:'Pitch is preserved',
    opfs:'local temporary file',buffer:'browser memory',mono:'mono',stereo:'stereo',
  },
} as const;
type SpeedMessages={ [K in keyof typeof messages.ru]:string };
function formatBytes(bytes:number){
  if(bytes<1024)return bytes+' B';
  if(bytes<1024**2)return (bytes/1024).toFixed(1)+' KiB';
  return (bytes/1024**2).toFixed(1)+' MiB';
}
function formatDuration(seconds:number){
  const safe=Math.max(0,Math.floor(seconds));
  return Math.floor(safe/60)+':'+String(safe%60).padStart(2,'0');
}
function errorText(code:AudioErrorCode,t:SpeedMessages){
  if(code==='input-invalid')return t.invalid;
  if(code==='codec-unavailable')return t.unsupported;
  if(code==='limits')return t.limits;
  if(code==='quota')return t.quota;
  if(code==='engine-load')return t.engine;
  if(code==='cancelled')return t.cancelled;
  return t.failed;
}
export function bindAudioSpeed(lang:'ru'|'en'){
  const root=document.querySelector<HTMLElement>('[data-audio-tool="speed"]');
  if(!root)return;
  const t=messages[lang];
  const fileInput=root.querySelector<HTMLInputElement>('#audio-file')!;
  const info=root.querySelector<HTMLElement>('#audio-file-info')!;
  const sourcePreview=root.querySelector<HTMLAudioElement>('#audio-speed-source-preview')!;
  const speedInput=root.querySelector<HTMLInputElement>('#audio-speed-value')!;
  const speedOutput=root.querySelector<HTMLOutputElement>('#audio-speed-label')!;
  const estimate=root.querySelector<HTMLElement>('#audio-speed-estimate')!;
  const run=root.querySelector<HTMLButtonElement>('#audio-speed-run')!;
  const cancel=root.querySelector<HTMLButtonElement>('#audio-speed-cancel')!;
  const progress=root.querySelector<HTMLProgressElement>('#audio-progress')!;
  const status=root.querySelector<HTMLElement>('#audio-status')!;
  const resultPanel=root.querySelector<HTMLElement>('#audio-speed-result')!;
  const preview=root.querySelector<HTMLAudioElement>('#audio-speed-preview')!;
  const download=root.querySelector<HTMLButtonElement>('#audio-speed-download')!;
  const dispatcher=new AudioDispatcher();
  let selected:File|undefined,profile:AudioInputProfile|undefined,result:AudioResult|undefined;
  let controller:AbortController|undefined,sourceUrl:string|undefined,objectUrl:string|undefined;
  let generation=0,busy=false;
  const setStatus=(value:string,error=false)=>{status.textContent=value;status.dataset.state=error?'error':'info';};
  const clearResult=()=>{
    void result?.cleanup?.();
    if(objectUrl)URL.revokeObjectURL(objectUrl);
    objectUrl=undefined;result=undefined;preview.removeAttribute('src');preview.load();resultPanel.hidden=true;
  };
  const updateEstimate=()=>{
    const speed=Number(speedInput.value);
    speedOutput.value=speed.toFixed(2).replace(/0+$/,'').replace(/\.$/,'')+'×';
    estimate.textContent=profile?formatDuration(profile.durationSeconds/speed):'—';
    root.querySelectorAll<HTMLButtonElement>('[data-speed-preset]').forEach(button=>{
      button.setAttribute('aria-pressed',String(Number(button.dataset.speedPreset)===speed));
    });
  };
  const updateControls=()=>{
    fileInput.disabled=busy;speedInput.disabled=busy;
    root.querySelectorAll<HTMLButtonElement>('[data-speed-preset]').forEach(button=>button.disabled=busy);
    run.disabled=busy||!profile;cancel.hidden=!busy;
  };
  const setBusy=(value:boolean)=>{busy=value;updateControls();if(!busy)progress.hidden=true;};
  const onProgress=(value:AudioProgress)=>{
    progress.hidden=false;
    if(value.phase==='probe')setStatus(t.probing);
    else if(value.phase==='process')setStatus(t.processing);
    else if(value.phase==='finalize')setStatus(t.finalizing);
    if(value.totalFrames&&value.totalFrames>0)progress.value=Math.min(100,value.processedFrames/value.totalFrames*100);
    else progress.removeAttribute('value');
  };
  const showProfile=(value:AudioInputProfile,name:string)=>{
    root.querySelector<HTMLElement>('#audio-info-name')!.textContent=name;
    profile=value;info.hidden=false;
    root.querySelector<HTMLElement>('#audio-info-size')!.textContent=formatBytes(value.fileBytes);
    root.querySelector<HTMLElement>('#audio-info-duration')!.textContent=formatDuration(value.durationSeconds);
    root.querySelector<HTMLElement>('#audio-info-rate')!.textContent=value.sampleRate.toLocaleString(lang==='ru'?'ru-RU':'en-US')+' Hz';
    root.querySelector<HTMLElement>('#audio-info-channels')!.textContent=value.channels===1?t.mono:value.channels===2?t.stereo:String(value.channels);
    root.querySelector<HTMLElement>('#audio-info-codec')!.textContent=value.codec;
    updateEstimate();updateControls();
  };
  fileInput.addEventListener('change',async()=>{
    generation++;
    const current=generation;
    controller?.abort();dispatcher.cancel();clearResult();
    if(sourceUrl)URL.revokeObjectURL(sourceUrl);
    sourceUrl=undefined;sourcePreview.removeAttribute('src');sourcePreview.load();
    selected=fileInput.files?.[0]??undefined;fileInput.value='';profile=undefined;info.hidden=true;
    if(!selected){setBusy(false);setStatus(t.noFile);return;}
    if(selected.size<=0||selected.size>audioLimits.inputBytes){setBusy(false);setStatus(t.limits,true);return;}
    sourceUrl=URL.createObjectURL(selected);sourcePreview.src=sourceUrl;sourcePreview.load();
    controller=new AbortController();setBusy(true);setStatus(t.probing);
    try{
      const value=await dispatcher.probe(selected,controller.signal,onProgress,'speed');
      if(current!==generation)return;
      showProfile(value,selected.name);setStatus(t.ready);
    }catch(error){
      if(current!==generation)return;
      const code=error instanceof AudioError?error.code:'processing';setStatus(errorText(code,t),true);
    }finally{if(current===generation){setBusy(false);controller=undefined;}}
  });
  const changed=()=>{if(result){clearResult();setStatus(t.ready);}updateEstimate();};
  speedInput.addEventListener('input',changed);
  root.querySelectorAll<HTMLButtonElement>('[data-speed-preset]').forEach(button=>button.addEventListener('click',()=>{
    speedInput.value=button.dataset.speedPreset??'1';changed();
  }));
  run.addEventListener('click',async()=>{
    if(!selected||!profile){setStatus(t.noFile,true);return;}
    const speed=Number(speedInput.value);
    if(!Number.isFinite(speed)||speed<0.5||speed>2){setStatus(t.failed,true);return;}
    clearResult();controller=new AbortController();setBusy(true);setStatus(t.working);progress.hidden=false;progress.removeAttribute('value');
    try{
      const value=await dispatcher.speedToWav(selected,speed,controller.signal,onProgress);
      result=value;
      root.dispatchEvent(new CustomEvent('audio:speed-result',{detail:{
        blob:value.blob,fileName:value.fileName,bytes:value.bytes,durationSeconds:value.durationSeconds,speed,
      }}));
      objectUrl=URL.createObjectURL(value.blob);preview.src=objectUrl;preview.load();
      root.querySelector<HTMLElement>('#audio-speed-result-details')!.textContent=
        t.source+': '+formatDuration(profile.durationSeconds)+' · '+t.result+': '+formatDuration(value.durationSeconds)+
        ' · '+t.speed+': '+speed.toFixed(2)+'× · '+t.pitch+' · '+value.sampleRate+' Hz · '+
        (value.storage==='opfs'?t.opfs:t.buffer);
      resultPanel.hidden=false;setStatus(t.done);
    }catch(error){
      const code=error instanceof AudioError?error.code:'processing';setStatus(errorText(code,t),true);
    }finally{setBusy(false);controller=undefined;}
  });
  cancel.addEventListener('click',()=>{controller?.abort();dispatcher.cancel();});
  download.addEventListener('click',()=>{
    if(!result||!objectUrl)return;
    const anchor=document.createElement('a');anchor.href=objectUrl;anchor.download=result.fileName;
    document.body.append(anchor);anchor.click();anchor.remove();
  });
  window.addEventListener('pagehide',()=>{
    controller?.abort();dispatcher.dispose();void result?.cleanup?.();
    if(objectUrl)URL.revokeObjectURL(objectUrl);
    if(sourceUrl)URL.revokeObjectURL(sourceUrl);
  },{once:true});
  updateEstimate();updateControls();
}
