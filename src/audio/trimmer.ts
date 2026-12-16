import { AudioDispatcher, AudioError } from './dispatcher.ts';
import type { AudioErrorCode, AudioInputProfile, AudioProgress, AudioResult } from './contracts.ts';
import { audioLimits, checkTrimRange } from './limits.ts';
import { validFades } from './fade.ts';

const messages = {
  ru: {
    probing:'Проверяем аудиофайл…', ready:'Запись готова. Укажите нужный фрагмент.', working:'Обрезаем аудио в браузере…',
    done:'Фрагмент готов к скачиванию.', noFile:'Сначала выберите аудиофайл.',
    invalid:'Не удалось прочитать аудиофайл. Проверьте формат и целостность файла.',
    unsupported:'Этот формат или аудиокодек не поддерживается данным браузером.',
    limits:'Файл или выбранный фрагмент превышает текущие ограничения.',
    quota:'Недостаточно локального хранилища. Освободите место и попробуйте снова.',
    engine:'Не удалось загрузить аудиодвижок. Обновите страницу и повторите попытку.',
    failed:'Не удалось обработать файл. Попробуйте другую запись.',
    cancelled:'Обработка отменена.', invalidRange:'Укажите начало и конец внутри длительности записи; конец должен быть позже начала.',
    sampleRate:'Частота',channels:'Каналы',duration:'Длительность',codec:'Кодек',mono:'моно',stereo:'стерео',
    bytes:'Размер',opfs:'локальный временный файл',buffer:'память браузера',
  },
  en: {
    probing:'Checking audio file…', ready:'Recording is ready. Choose the section to keep.', working:'Trimming audio in your browser…',
    done:'The trimmed audio is ready to download.', noFile:'Choose an audio file first.',
    invalid:'Could not read this audio file. Check its format and integrity.',
    unsupported:'This format or audio codec is not supported by this browser.',
    limits:'The file or selected section exceeds current limits.',
    quota:'Not enough local storage. Free up space and try again.',
    engine:'Could not load the audio engine. Reload the page and try again.',
    failed:'Could not process this file. Try another recording.',
    cancelled:'Processing cancelled.', invalidRange:'Choose a start and end within the recording; end must be after start.',
    sampleRate:'Sample rate',channels:'Channels',duration:'Duration',codec:'Codec',mono:'mono',stereo:'stereo',
    bytes:'Size',opfs:'local temporary file',buffer:'browser memory',
  },
} as const;
type AudioMessages = { [K in keyof typeof messages.ru]: string };
function formatBytes(bytes:number) {
  if(bytes<1024)return bytes+' B';
  if(bytes<1024**2)return (bytes/1024).toFixed(1)+' KB';
  return (bytes/1024**2).toFixed(1)+' MB';
}
function formatDuration(seconds:number) {
  const safe=Math.max(0,Math.floor(seconds));
  return Math.floor(safe/60)+':'+String(safe%60).padStart(2,'0');
}
function errorText(code:AudioErrorCode,t:AudioMessages) {
  if(code==='input-invalid')return t.invalid;
  if(code==='codec-unavailable')return t.unsupported;
  if(code==='limits')return t.limits;
  if(code==='invalid-range')return t.invalidRange;
  if(code==='quota')return t.quota;
  if(code==='engine-load')return t.engine;
  if(code==='cancelled')return t.cancelled;
  return t.failed;
}
export function bindAudioTrimmer(lang:'ru'|'en') {
  const root=document.querySelector<HTMLElement>('[data-audio-tool="trim"], [data-audio-tool="ringtone"]');
  if(!root)return;
  const t=messages[lang];
  const ringtone=root.dataset.audioTool==='ringtone';
  const ringtoneFormat=root.querySelector<HTMLSelectElement>('#audio-ringtone-format');
  const done=ringtone?(lang==='ru'?'Рингтон готов к скачиванию.':'Your ringtone is ready to download.'):t.done;
  const fileInput=root.querySelector<HTMLInputElement>('#audio-file')!;
  const info=root.querySelector<HTMLElement>('#audio-file-info')!;
  const controls=root.querySelector<HTMLElement>('#audio-trim-controls')!;
  const sourcePreview=root.querySelector<HTMLAudioElement>('#audio-source-preview')!;
  const startInput=root.querySelector<HTMLInputElement>('#audio-trim-start')!;
  const endInput=root.querySelector<HTMLInputElement>('#audio-trim-end')!;
  const fadeInInput=root.querySelector<HTMLInputElement>('#audio-fade-in')!;
  const fadeOutInput=root.querySelector<HTMLInputElement>('#audio-fade-out')!;
  const rangeError=root.querySelector<HTMLElement>('#audio-trim-range-error')!;
  const run=root.querySelector<HTMLButtonElement>('#audio-trim-run')!;
  const cancel=root.querySelector<HTMLButtonElement>('#audio-trim-cancel')!;
  const progress=root.querySelector<HTMLProgressElement>('#audio-progress')!;
  const status=root.querySelector<HTMLElement>('#audio-status')!;
  const resultPanel=root.querySelector<HTMLElement>('#audio-trim-result')!;
  const preview=root.querySelector<HTMLAudioElement>('#audio-trim-preview')!;
  const download=root.querySelector<HTMLButtonElement>('#audio-trim-download')!;
  const dispatcher=new AudioDispatcher();
  let selected:File|undefined, profile:AudioInputProfile|undefined, result:AudioResult|undefined;
  let controller:AbortController|undefined, objectUrl:string|undefined, sourceUrl:string|undefined, downloadUrl:string|undefined;
  let generation=0, busy=false, rangeValid=false;
  const setStatus=(value:string,error=false)=>{status.textContent=value;status.dataset.state=error?'error':'info';};
  const updateControls=()=>{
    fileInput.disabled=busy;
    if(ringtoneFormat)ringtoneFormat.disabled=busy||!profile;
    startInput.disabled=busy||!profile;
    endInput.disabled=busy||!profile;
    fadeInInput.disabled=fadeOutInput.disabled=busy||!profile;
    run.disabled=busy||!profile||!rangeValid;
    cancel.hidden=!busy;
  };
  const setBusy=(value:boolean)=>{
    busy=value;updateControls();
    if(!busy)progress.hidden=true;
  };
  const clearResult=()=>{
    void result?.cleanup?.();
    if(objectUrl)URL.revokeObjectURL(objectUrl);
    if(downloadUrl)URL.revokeObjectURL(downloadUrl);downloadUrl=undefined;
    objectUrl=undefined;result=undefined;preview.removeAttribute('src');preview.load();resultPanel.hidden=true;
  };
  const clearSource=()=>{
    if(sourceUrl)URL.revokeObjectURL(sourceUrl);
    sourceUrl=undefined;sourcePreview.removeAttribute('src');sourcePreview.load();
    controls.hidden=true;
  };
  const validateRange=()=>{
    const startText=startInput.value.trim(), endText=endInput.value.trim();
    const start=Number(startText), end=Number(endText);
    // Firefox may serialize a number input a few ulps above the source
    // duration. Match the engine's tolerance; never allow an empty range.
    rangeValid=!!profile&&startText!==''&&endText!==''&&start<profile.durationSeconds&&
      checkTrimRange(start,end,profile.durationSeconds)===null;
    const fadesValid=fadeInInput.value!==''&&fadeOutInput.value!==''&&validFades(Number(fadeInInput.value),Number(fadeOutInput.value),end-start);
    rangeError.textContent=profile&&!rangeValid?t.invalidRange:profile&&!fadesValid?(lang==='ru'?'Сумма плавного начала и затухания не должна превышать длительность фрагмента.':'Combined fades must not exceed the selected duration.'):'';
    if(ringtone&&rangeValid&&end-start>30.000001){rangeError.textContent=lang==='ru'?'Выберите фрагмент не длиннее 30 секунд.':'Choose a clip no longer than 30 seconds.';rangeValid=false;}
    rangeValid=rangeValid&&fadesValid;
    updateControls();
  };
  const showProfile=(value:AudioInputProfile,name:string)=>{
    root.querySelector<HTMLElement>('#audio-info-name')!.textContent=name;
    info.hidden=false;controls.hidden=false;
    root.querySelector<HTMLElement>('#audio-info-size')!.textContent=formatBytes(value.fileBytes);
    root.querySelector<HTMLElement>('#audio-info-duration')!.textContent=formatDuration(value.durationSeconds);
    root.querySelector<HTMLElement>('#audio-info-rate')!.textContent=value.sampleRate.toLocaleString(lang==='ru'?'ru-RU':'en-US')+' Hz';
    root.querySelector<HTMLElement>('#audio-info-channels')!.textContent=value.channels===1?t.mono:value.channels===2?t.stereo:String(value.channels);
    root.querySelector<HTMLElement>('#audio-info-codec')!.textContent=value.codec;
    startInput.min='0';startInput.max=String(value.durationSeconds);startInput.value='0';
    endInput.min='0';endInput.max=String(value.durationSeconds);endInput.value=String(ringtone?Math.min(value.durationSeconds,30):value.durationSeconds);
    fadeInInput.value=fadeOutInput.value=ringtone?String(Math.min(.25,Number(endInput.value)/2)):'0';
  };
  const onProgress=(value:AudioProgress)=>{
    progress.hidden=false;
    if(value.totalFrames&&value.totalFrames>0){progress.removeAttribute('value');progress.value=Math.min(100,value.processedFrames/value.totalFrames*100);}
    else progress.removeAttribute('value');
  };
  fileInput.addEventListener('change',async()=>{
    generation++;
    const current=generation;
    controller?.abort();dispatcher.cancel();clearResult();clearSource();
    selected=fileInput.files?.[0]??undefined;profile=undefined;rangeValid=false;info.hidden=true;rangeError.textContent='';
    fileInput.value='';
    if(!selected){setBusy(false);setStatus(t.noFile);return;}
    if(selected.size<=0||selected.size>audioLimits.inputBytes){setBusy(false);setStatus(t.limits,true);return;}
    sourceUrl=URL.createObjectURL(selected);sourcePreview.src=sourceUrl;sourcePreview.load();
    controller=new AbortController();setBusy(true);setStatus(t.probing);
    try{
      const value=await dispatcher.probe(selected,controller.signal,onProgress,'trim');
      if(current!==generation)return;
      profile=value;showProfile(value,selected.name);validateRange();setStatus(t.ready);
    }catch(error){
      if(current!==generation)return;
      const code=error instanceof AudioError?error.code:'processing';setStatus(errorText(code,t),true);
    }finally{if(current===generation){setBusy(false);controller=undefined;}}
  });
  const changed=()=>{if(result){clearResult();setStatus(t.ready);}validateRange();};
  for(const input of [startInput,endInput,fadeInInput,fadeOutInput])input.addEventListener('input',changed);
  ringtoneFormat?.addEventListener('change',changed);
  run.addEventListener('click',async()=>{
    if(!selected||!profile||!rangeValid){setStatus(t.invalidRange,true);return;}
    const start=Number(startInput.value),end=Number(endInput.value);
    clearResult();controller=new AbortController();setBusy(true);setStatus(t.working);progress.hidden=false;progress.value=0;
    try{
      const fades={fadeInSeconds:Number(fadeInInput.value),fadeOutSeconds:Number(fadeOutInput.value)};
      const value=await (ringtone?(ringtoneFormat?.value==='m4r'?dispatcher.ringtoneToM4r(selected,start,end,fades,controller.signal,onProgress):dispatcher.ringtoneToMp3(selected,start,end,fades,controller.signal,onProgress)):dispatcher.trimToWav(selected,start,end,controller.signal,onProgress,fades));
      result=value;
      root.dispatchEvent(new CustomEvent('audio:result',{detail:{blob:value.blob,fileName:value.fileName,bytes:value.bytes}}));
      objectUrl=URL.createObjectURL(value.blob);preview.src=objectUrl;
      // Firefox may replace .m4r with .mp4 when saving an audio/mp4 Blob. Keep preview MIME and use a separate generic download Blob.
      if(value.fileName.endsWith('.m4r'))downloadUrl=URL.createObjectURL(value.blob.slice(0,value.blob.size,'application/octet-stream'));
      root.querySelector<HTMLElement>('#audio-result-details')!.textContent=
        done+' '+formatBytes(value.bytes)+' · '+formatDuration(value.durationSeconds)+' · '+value.sampleRate+' Hz · '+(value.storage==='opfs'?t.opfs:t.buffer);
      resultPanel.hidden=false;setStatus(done);
    }catch(error){
      const code=error instanceof AudioError?error.code:'processing';setStatus(errorText(code,t),true);
    }finally{setBusy(false);controller=undefined;}
  });
  cancel.addEventListener('click',()=>{controller?.abort();dispatcher.cancel();});
  download.addEventListener('click',()=>{
    if(!result||!objectUrl)return;
    const anchor=document.createElement('a');anchor.href=downloadUrl??objectUrl;anchor.download=result.fileName;
    document.body.append(anchor);anchor.click();anchor.remove();
  });
  window.addEventListener('pagehide',()=>{
    controller?.abort();dispatcher.dispose();void result?.cleanup?.();
    if(objectUrl)URL.revokeObjectURL(objectUrl);if(sourceUrl)URL.revokeObjectURL(sourceUrl);if(downloadUrl)URL.revokeObjectURL(downloadUrl);
  },{once:true});
  updateControls();
}
