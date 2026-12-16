import { AudioDispatcher, AudioError } from './dispatcher.ts';
import type { AudioErrorCode, AudioInputProfile, AudioProgress, AudioResult } from './contracts.ts';
import { audioLimits } from './limits.ts';

const messages = {
  ru: {
    probing:'Проверяем аудиофайл…',ready:'Запись готова к обработке.',working:'Обрабатываем громкость в браузере…',
    analyzing:'Анализируем пиковый уровень…',applying:'Применяем настройки громкости…',finalizing:'Сохраняем WAV…',
    done:'Обработанная запись готова.',noFile:'Сначала выберите аудиофайл.',
    invalid:'Не удалось прочитать аудиофайл. Проверьте формат и целостность файла.',
    unsupported:'Этот формат или аудиокодек не поддерживается данным браузером.',
    limits:'Файл или результат превышает текущие ограничения. Попробуйте файл меньшего размера или длительности.',
    quota:'Недостаточно локального хранилища. Освободите место и попробуйте снова.',
    engine:'Не удалось загрузить аудиодвижок. Обновите страницу и повторите попытку.',
    failed:'Не удалось обработать файл. Попробуйте другую запись.',cancelled:'Обработка отменена.',
    sourcePeak:'Пик исходника',outputPeak:'Пик результата',appliedGain:'Фактическое усиление',
    clippingPrevented:'Клиппинг предотвращён: усиление автоматически снижено.',
    silent:'В исходной записи цифровая тишина.',noClip:'Защита от клиппинга выключена.',opfs:'локальный временный файл',buffer:'память браузера',
    mono:'моно',stereo:'стерео',dBFS:'dBFS',dB:'dB',
  },
  en: {
    probing:'Checking audio file…',ready:'Recording is ready to process.',working:'Adjusting volume in your browser…',
    analyzing:'Analyzing peak level…',applying:'Applying volume settings…',finalizing:'Saving WAV…',
    done:'The processed recording is ready.',noFile:'Choose an audio file first.',
    invalid:'Could not read this audio file. Check its format and integrity.',
    unsupported:'This format or audio codec is not supported by this browser.',
    limits:'The file or output exceeds current limits. Try a smaller or shorter file.',
    quota:'Not enough local storage. Free up space and try again.',
    engine:'Could not load the audio engine. Reload the page and try again.',
    failed:'Could not process this file. Try another recording.',cancelled:'Processing cancelled.',
    sourcePeak:'Source peak',outputPeak:'Output peak',appliedGain:'Applied gain',
    clippingPrevented:'Clipping prevented: gain was automatically reduced.',
    silent:'The source recording is digital silence.',noClip:'Clipping protection is off.',opfs:'local temporary file',buffer:'browser memory',
    mono:'mono',stereo:'stereo',dBFS:'dBFS',dB:'dB',
  },
} as const;
type VolumeMessages={ [K in keyof typeof messages.ru]:string };
function formatBytes(bytes:number){
  if(bytes<1024)return bytes+' B';
  if(bytes<1024**2)return (bytes/1024).toFixed(1)+' KB';
  return (bytes/1024**2).toFixed(1)+' MB';
}
function formatDuration(seconds:number){
  const safe=Math.max(0,Math.floor(seconds));
  return Math.floor(safe/60)+':'+String(safe%60).padStart(2,'0');
}
function formatDb(value:number,suffix:string){
  return Number.isFinite(value)?(value>0?'+':'')+value.toFixed(1)+' '+suffix:'−∞ '+suffix;
}
function errorText(code:AudioErrorCode,t:VolumeMessages){
  if(code==='input-invalid')return t.invalid;
  if(code==='codec-unavailable')return t.unsupported;
  if(code==='limits')return t.limits;
  if(code==='quota')return t.quota;
  if(code==='engine-load')return t.engine;
  if(code==='cancelled')return t.cancelled;
  return t.failed;
}
export function bindAudioVolume(lang:'ru'|'en'){
  const root=document.querySelector<HTMLElement>('[data-audio-tool="volume"]');
  if(!root)return;
  const t=messages[lang];
  const fileInput=root.querySelector<HTMLInputElement>('#audio-file')!;
  const info=root.querySelector<HTMLElement>('#audio-file-info')!;
  const controls=root.querySelector<HTMLElement>('#audio-volume-controls')!;
  const sourcePreview=root.querySelector<HTMLAudioElement>('#audio-volume-source-preview')!;
  const gainMode=root.querySelector<HTMLInputElement>('#audio-volume-mode-gain')!;
  const normalizeMode=root.querySelector<HTMLInputElement>('#audio-volume-mode-normalize')!;
  const lufsMode=root.querySelector<HTMLInputElement>('#audio-volume-mode-lufs')!;
  const lufsInfo=root.querySelector<HTMLElement>('#audio-volume-lufs-info')!;
  const gainControl=root.querySelector<HTMLElement>('#audio-volume-gain-control')!;
  const gainInput=root.querySelector<HTMLInputElement>('#audio-volume-gain')!;
  const gainValue=root.querySelector<HTMLOutputElement>('#audio-volume-gain-value')!;
  const targetControl=root.querySelector<HTMLElement>('#audio-volume-target-control')!;
  const targetInput=root.querySelector<HTMLInputElement>('#audio-volume-target')!;
  const protectInput=root.querySelector<HTMLInputElement>('#audio-volume-protect')!;
  const run=root.querySelector<HTMLButtonElement>('#audio-volume-run')!;
  const cancel=root.querySelector<HTMLButtonElement>('#audio-volume-cancel')!;
  const progress=root.querySelector<HTMLProgressElement>('#audio-progress')!;
  const status=root.querySelector<HTMLElement>('#audio-status')!;
  const resultPanel=root.querySelector<HTMLElement>('#audio-volume-result')!;
  const preview=root.querySelector<HTMLAudioElement>('#audio-volume-preview')!;
  const download=root.querySelector<HTMLButtonElement>('#audio-volume-download')!;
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
  const updateControls=()=>{
    fileInput.disabled=busy;
    gainMode.disabled=busy;normalizeMode.disabled=lufsMode.disabled=busy;
    gainInput.disabled=busy||!gainMode.checked;
    targetInput.disabled=busy||!normalizeMode.checked;
    protectInput.disabled=busy||lufsMode.checked;
    run.disabled=busy||!profile;
    cancel.hidden=!busy;
  };
  const setBusy=(value:boolean)=>{busy=value;updateControls();if(!busy)progress.hidden=true;};
  const updateMode=()=>{
    gainControl.hidden=!gainMode.checked;
    lufsInfo.hidden=!lufsMode.checked;
    protectInput.closest('label')!.hidden=lufsMode.checked;
    targetControl.hidden=!normalizeMode.checked;
    updateControls();
  };
  const onProgress=(value:AudioProgress)=>{
    progress.hidden=false;
    if(value.phase==='probe')setStatus(t.analyzing);
    else if(value.phase==='process')setStatus(t.applying);
    else if(value.phase==='finalize')setStatus(t.finalizing);
    if(value.totalFrames&&value.totalFrames>0){progress.removeAttribute('value');progress.value=Math.min(100,value.processedFrames/value.totalFrames*100);}
    else progress.removeAttribute('value');
  };
  const showProfile=(value:AudioInputProfile,name:string)=>{
    root.querySelector<HTMLElement>('#audio-info-name')!.textContent=name;
    info.hidden=false;controls.hidden=false;
    root.querySelector<HTMLElement>('#audio-info-size')!.textContent=formatBytes(value.fileBytes);
    root.querySelector<HTMLElement>('#audio-info-duration')!.textContent=formatDuration(value.durationSeconds);
    root.querySelector<HTMLElement>('#audio-info-rate')!.textContent=value.sampleRate.toLocaleString(lang==='ru'?'ru-RU':'en-US')+' Hz';
    root.querySelector<HTMLElement>('#audio-info-channels')!.textContent=value.channels===1?t.mono:value.channels===2?t.stereo:String(value.channels);
    root.querySelector<HTMLElement>('#audio-info-codec')!.textContent=value.codec;
  };
  fileInput.addEventListener('change',async()=>{
    generation++;
    const current=generation;
    controller?.abort();dispatcher.cancel();clearResult();
    if(sourceUrl)URL.revokeObjectURL(sourceUrl);
    sourceUrl=undefined;sourcePreview.removeAttribute('src');sourcePreview.load();
    selected=fileInput.files?.[0]??undefined;fileInput.value='';profile=undefined;info.hidden=true;controls.hidden=true;
    if(!selected){setBusy(false);setStatus(t.noFile);return;}
    if(selected.size<=0||selected.size>audioLimits.inputBytes){setBusy(false);setStatus(t.limits,true);return;}
    sourceUrl=URL.createObjectURL(selected);sourcePreview.src=sourceUrl;sourcePreview.load();
    controller=new AbortController();setBusy(true);setStatus(t.probing);
    try{
      const value=await dispatcher.probe(selected,controller.signal,onProgress,'volume');
      if(current!==generation)return;
      profile=value;showProfile(value,selected.name);setStatus(t.ready);
    }catch(error){
      if(current!==generation)return;
      const code=error instanceof AudioError?error.code:'processing';setStatus(code==='loudness-unavailable'?(lang==='ru'?'Для LUFS нужно от 0,4 с звука. Запись слишком короткая или тихая.':'LUFS requires at least 0.4 s of audio. Recording too short or quiet.'):errorText(code,t),true);
    }finally{if(current===generation){setBusy(false);controller=undefined;}}
  });
  const invalidateResult=()=>{if(result){clearResult();setStatus(t.ready);}};
  gainInput.addEventListener('input',()=>{gainValue.value=formatDb(Number(gainInput.value),t.dB);invalidateResult();});
  targetInput.addEventListener('input',invalidateResult);protectInput.addEventListener('change',invalidateResult);
  gainMode.addEventListener('change',()=>{updateMode();invalidateResult();});
  lufsMode.addEventListener('change',()=>{updateMode();invalidateResult();});
  normalizeMode.addEventListener('change',()=>{updateMode();invalidateResult();});
  run.addEventListener('click',async()=>{
    if(!selected||!profile){setStatus(t.noFile,true);return;}
    const normalizePeak=normalizeMode.checked;
    const targetPeakDb=normalizePeak?Number(targetInput.value):-1;
    const gainDb=!gainMode.checked?0:Number(gainInput.value);
    if(normalizePeak&&(!Number.isFinite(targetPeakDb)||targetPeakDb< -12||targetPeakDb> -0.1)){
      setStatus(lang==='ru'?'Укажите целевой пик от −12 до −0,1 dBFS.':'Choose a target peak between −12 and −0.1 dBFS.',true);return;
    }
    clearResult();controller=new AbortController();setBusy(true);setStatus(t.working);progress.hidden=false;progress.removeAttribute('value');
    try{
      const value=await dispatcher.volumeToWav(selected,{gainDb,normalizePeak,targetPeakDb,normalizeLufs:lufsMode.checked,protectClipping:lufsMode.checked||protectInput.checked},controller.signal,onProgress);
      result=value;
      root.dispatchEvent(new CustomEvent('audio:result',{detail:{
        blob:value.blob,fileName:value.fileName,bytes:value.bytes,appliedGainDb:value.appliedGainDb,
        sourcePeakDb:value.sourcePeakDb,outputPeakDb:value.outputPeakDb,clippingPrevented:value.clippingPrevented,
      }}));
      objectUrl=URL.createObjectURL(value.blob);preview.src=objectUrl;preview.load();
      const parts=[
        t.sourcePeak+': '+formatDb(value.sourcePeakDb??Number.NEGATIVE_INFINITY,t.dBFS),
        t.outputPeak+': '+formatDb(value.outputPeakDb??Number.NEGATIVE_INFINITY,t.dBFS),
        t.appliedGain+': '+formatDb(value.appliedGainDb??0,t.dB),
        value.sourceLufs!==undefined ? value.sourceLufs.toFixed(1)+' → '+(value.outputLufs?.toFixed(1)??'—')+' LUFS' : '',
        lufsMode.checked ? (value.clippingPrevented?(lang==='ru'?'Усиление ограничено':'Gain limited'):'') : value.clippingPrevented?t.clippingPrevented:protectInput.checked?'':t.noClip,
        value.sourcePeakDb===Number.NEGATIVE_INFINITY?t.silent:'',
        formatBytes(value.bytes)+' · '+formatDuration(value.durationSeconds)+' · '+value.sampleRate+' Hz · '+(value.storage==='opfs'?t.opfs:t.buffer),
      ].filter(Boolean);
      root.querySelector<HTMLElement>('#audio-volume-result-details')!.textContent=parts.join(' · ');
      resultPanel.hidden=false;setStatus(t.done);
    }catch(error){
      const code=error instanceof AudioError?error.code:'processing';setStatus(code==='loudness-unavailable'?(lang==='ru'?'Для LUFS нужно от 0,4 с звука. Запись слишком короткая или тихая.':'LUFS requires at least 0.4 s of audio. Recording too short or quiet.'):errorText(code,t),true);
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
  gainValue.value=formatDb(Number(gainInput.value),t.dB);
  updateMode();
}
