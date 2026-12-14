import { AudioDispatcher, AudioError } from './dispatcher.ts';
import type { AudioErrorCode, AudioInputProfile, AudioProgress, AudioResult } from './contracts.ts';
import { audioLimits, checkBaselineWav } from './limits.ts';

const messages = {
  ru: {
    probing:'Проверяем аудиофайл…', ready:'Файл готов к обработке.', working:'Обработка выполняется в браузере…',
    done:'Аудиофайл готов к скачиванию.', noFile:'Сначала выберите аудиофайл.', invalid:'Не удалось прочитать аудиофайл. Проверьте формат и целостность файла.',
    unsupported:'Этот аудиоформат или профиль обработки не поддерживается текущим инструментом.',
    limits:'Операция превышает ограничения текущего режима хранения. Проверьте параметры исходного файла и результата.',
    inputLimit:'Исходный файл должен быть не больше 128 МиБ.',
    durationLimit:'Длительность исходной записи превышает допустимый предел 24 часа.',
    wavLimits:'Для WAV: до 10 минут и 128 МиБ в OPFS; в резервной памяти браузера — до 60 секунд и 16 МиБ.',
    encodedLimits:'Сжатый результат ограничен фактическим размером: до 128 МиБ в OPFS или 16 МиБ в памяти браузера.',
    quota:'Недостаточно локального хранилища. Освободите место и попробуйте снова.',
    engine:'Не удалось загрузить аудиодвижок. Обновите страницу и повторите попытку.',
    failed:'Не удалось обработать файл. Попробуйте другую запись.', cancelled:'Обработка отменена.',
    sampleRate:'Частота',channels:'Каналы',duration:'Длительность',codec:'Кодек',mono:'моно',stereo:'стерео',
    bytes:'Размер',opfs:'локальный временный файл',buffer:'память браузера',
  },
  en: {
    probing:'Checking audio file…', ready:'File is ready to process.', working:'Processing locally in your browser…',
    done:'Audio file is ready to download.', noFile:'Choose an audio file first.', invalid:'Could not read this audio file. Check its format and integrity.',
    unsupported:'This audio format or processing profile is not supported by this tool.',
    limits:'The operation exceeds the current browser storage limits. Check the source file and output settings.',
    inputLimit:'The input file must be 128 MiB or smaller.',
    durationLimit:'The source recording exceeds the maximum supported duration of 24 hours.',
    wavLimits:'WAV limits: up to 10 minutes and 128 MiB in OPFS; in browser memory, up to 60 seconds and 16 MiB.',
    encodedLimits:'Compressed output is limited by its actual size: up to 128 MiB in OPFS or 16 MiB in browser memory.',
    quota:'Not enough local storage. Free up space and try again.',
    engine:'Could not load the audio engine. Reload the page and try again.',
    failed:'Could not process this file. Try another recording.', cancelled:'Processing cancelled.',
    sampleRate:'Sample rate',channels:'Channels',duration:'Duration',codec:'Codec',mono:'mono',stereo:'stereo',
    bytes:'Size',opfs:'local temporary file',buffer:'browser memory',
  },
} as const;
function formatBytes(bytes:number) {
  if(bytes<1024)return bytes+' B';
  if(bytes<1024**2)return (bytes/1024).toFixed(1)+' KiB';
  return (bytes/1024**2).toFixed(1)+' MiB';
}
function formatDuration(seconds:number) {
  const safe=Math.max(0,Math.floor(seconds));
  return Math.floor(safe/60)+':'+String(safe%60).padStart(2,'0');
}
type AudioMessages = { [K in keyof typeof messages.ru]: string };
function errorText(code:AudioErrorCode,t:AudioMessages) {
  if(code==='input-invalid')return t.invalid;
  if(code==='codec-unavailable')return t.unsupported;
  if(code==='limits')return t.limits;
  if(code==='quota')return t.quota;
  if(code==='engine-load')return t.engine;
  if(code==='cancelled')return t.cancelled;
  return t.failed;
}
export function bindAudioConverter(lang:'ru'|'en') {
  const root=document.querySelector<HTMLElement>('[data-audio-tool="convert"], [data-audio-tool="compress"], [data-audio-tool="silence"], [data-audio-tool="denoise"], [data-audio-tool="equalizer"], [data-audio-tool="pitch"], [data-audio-tool="extract"], [data-audio-tool="reverse"]');
  if(!root)return;
  const t=messages[lang];
  const fileInput=root.querySelector<HTMLInputElement>('#audio-file')!;
  const info=root.querySelector<HTMLElement>('#audio-file-info')!;
  const run=root.querySelector<HTMLButtonElement>('#audio-convert-run')!;
  const compress=root.dataset.audioTool==='compress';
  const silence=root.dataset.audioTool==='silence';
  const denoise=root.dataset.audioTool==='denoise';
  const equalizer=root.dataset.audioTool==='equalizer';
  const pitch=root.dataset.audioTool==='pitch';
  const extract=root.dataset.audioTool==='extract';
  const reverse=root.dataset.audioTool==='reverse';
  const pitchValue=root.querySelector<HTMLInputElement>('#audio-pitch-value');
  const bands=[...root.querySelectorAll<HTMLInputElement>('[data-eq-band]')];
  const preset=root.querySelector<HTMLSelectElement>('#audio-eq-preset');
  const presets:Record<string,number[]>={flat:[0,0,0,0,0],bass:[8,4,0,0,0],voice:[-4,-2,3,5,0],treble:[0,0,0,4,7]};
  preset?.addEventListener('change',()=>{const values=presets[preset.value];if(values)bands.forEach((band,i)=>band.value=String(values[i]));});
  bands.forEach(band=>band.addEventListener('input',()=>{if(preset)preset.value='custom';}));
  const strength=root.querySelector<HTMLInputElement>('#audio-denoise-strength');
  const threshold=root.querySelector<HTMLInputElement>('#audio-silence-threshold');
  const pause=root.querySelector<HTMLInputElement>('#audio-silence-duration');
  const format=root.querySelector<HTMLSelectElement>('#audio-output-format');
  const bitrate=root.querySelector<HTMLSelectElement>('#audio-bitrate');
  const mp3Bitrate=root.querySelector<HTMLSelectElement>('#audio-mp3-bitrate');
  const quality=root.querySelector<HTMLElement>('#audio-mp3-quality');
  const syncQuality=()=>{if(quality)quality.hidden=format?.value!=='mp3';};
  format?.addEventListener('change',()=>{syncQuality();invalidateResult();});
  mp3Bitrate?.addEventListener('change',()=>invalidateResult());
  syncQuality();
  const target=root.querySelector<HTMLInputElement>('#audio-target-size');
  const cancel=root.querySelector<HTMLButtonElement>('#audio-convert-cancel')!;
  const progress=root.querySelector<HTMLProgressElement>('#audio-progress')!;
  const status=root.querySelector<HTMLElement>('#audio-status')!;
  const resultPanel=root.querySelector<HTMLElement>('#audio-result')!;
  const preview=root.querySelector<HTMLAudioElement>('#audio-preview')!;
  const download=root.querySelector<HTMLButtonElement>('#audio-download')!;
  const dispatcher=new AudioDispatcher();
  let selected:File|undefined, profile:AudioInputProfile|undefined, result:AudioResult|undefined;
  let controller:AbortController|undefined, objectUrl:string|undefined, generation=0;
  const setStatus=(value:string,error=false)=>{status.textContent=value;status.dataset.state=error?'error':'info';};
  const clearResult=()=>{
    void result?.cleanup?.();
    if(objectUrl)URL.revokeObjectURL(objectUrl);
    objectUrl=undefined;result=undefined;preview.removeAttribute('src');preview.load();resultPanel.hidden=true;
  };
  const invalidateResult=()=>{if(!result)return;clearResult();setStatus(t.ready);};
  for(const input of [bitrate,target,pitchValue,threshold,pause,strength,preset,...bands])input?.addEventListener('input',invalidateResult);
  preset?.addEventListener('change',invalidateResult);
  const setBusy=(busy:boolean)=>{
    fileInput.disabled=busy;if(pitchValue)pitchValue.disabled=busy;if(format)format.disabled=busy;if(bitrate)bitrate.disabled=busy;if(mp3Bitrate)mp3Bitrate.disabled=busy;if(target)target.disabled=busy;if(threshold)threshold.disabled=busy;if(pause)pause.disabled=busy;if(strength)strength.disabled=busy;if(preset)preset.disabled=busy;bands.forEach(band=>band.disabled=busy);run.disabled=busy||!profile;cancel.hidden=!busy;
    if(!busy)progress.hidden=true;
  };
  const showProfile=(value:AudioInputProfile,name:string)=>{
    root.querySelector<HTMLElement>('#audio-info-name')!.textContent=name;
    info.hidden=false;
    root.querySelector<HTMLElement>('#audio-info-size')!.textContent=formatBytes(value.fileBytes);
    root.querySelector<HTMLElement>('#audio-info-duration')!.textContent=formatDuration(value.durationSeconds);
    root.querySelector<HTMLElement>('#audio-info-rate')!.textContent=value.sampleRate.toLocaleString(lang==='ru'?'ru-RU':'en-US')+' Hz';
    root.querySelector<HTMLElement>('#audio-info-channels')!.textContent=value.channels===1?t.mono:value.channels===2?t.stereo:String(value.channels);
    root.querySelector<HTMLElement>('#audio-info-codec')!.textContent=value.codec;
  };
  const onProgress=(value:AudioProgress)=>{
    progress.hidden=false;
    if(value.totalFrames && value.totalFrames>0){progress.removeAttribute('value');progress.value=Math.min(100,value.processedFrames/value.totalFrames*100);}
    else progress.removeAttribute('value');
  };
  fileInput.addEventListener('change',async()=>{
    generation++;
    const current=generation;
    controller?.abort();dispatcher.cancel();clearResult();
    selected=fileInput.files?.[0]??undefined;profile=undefined;info.hidden=true;run.disabled=true;
    fileInput.value='';
    if(!selected){setStatus(t.noFile);return;}
    if(selected.size<=0){setStatus(t.invalid,true);return;}
    if(selected.size>audioLimits.inputBytes){setStatus(t.inputLimit,true);return;}
    controller=new AbortController();setBusy(true);setStatus(t.probing);
    try{
      const value=await dispatcher.probe(selected,controller.signal,onProgress,extract?'extract':'convert');
      if(current!==generation)return;
      if(reverse&&value.durationSeconds>60){setStatus(lang==='ru'?'Для обратного воспроизведения выберите запись до 60 секунд.':'Choose a recording up to 60 seconds to reverse.',true);return;}
      if((pitch||equalizer||silence)&&![44100,48000].includes(value.sampleRate)){setStatus(lang==='ru'?'Этот инструмент пока поддерживает записи 44,1 и 48 кГц.':'This tool currently supports 44.1 and 48 kHz recordings.',true);return;}
      if(denoise&&value.sampleRate!==48000){setStatus(lang==='ru'?'Шумоподавление пока поддерживает записи 48 кГц.':'Speech denoising currently requires 48 kHz recordings.',true);return;}
      profile=value;showProfile(value,selected.name);setStatus(t.ready);run.disabled=false;
    }catch(error){
      if(current!==generation)return;
      const code=error instanceof AudioError?error.code:'processing';
      const message=extract&&code==='input-invalid'?(lang==='ru'?'Не удалось открыть видео со звуковой дорожкой. Проверьте файл.':'Could not open a video with an audio track. Check the file.')
        :code==='limits'?t.durationLimit:errorText(code,t);
      setStatus(message,true);
    }finally{if(current===generation){setBusy(false);controller=undefined;}}
  });
  run.addEventListener('click',async()=>{
    if(!selected||!profile){setStatus(t.noFile,true);return;}
    if(pitch&&(!pitchValue?.value||!pitchValue.validity.valid)){setStatus(lang==='ru'?'Укажите от −12 до +12 полутонов.':'Choose −12 to +12 semitones.',true);return;}
    if(equalizer&&(bands.length!==5||bands.some(band=>!band.value||!band.validity.valid))){setStatus(lang==='ru'?'Укажите усиление от −12 до +12 дБ.':'Choose gains between −12 and +12 dB.',true);return;}
    if(denoise&&(!strength?.value||!strength.validity.valid)){setStatus(lang==='ru'?'Укажите силу от 0 до 100%.':'Choose strength from 0 to 100%.',true);return;}
    if(silence&&(!threshold?.value||!pause?.value||!threshold.validity.valid||!pause.validity.valid)){setStatus(lang==='ru'?'Проверьте порог и длительность паузы.':'Check threshold and pause duration.',true);return;}
    const targetKiB=target?.value?Number(target.value):undefined;
    if(targetKiB!==undefined&&(!target!.validity.valid||!Number.isFinite(targetKiB)||targetKiB<1)){setStatus(lang==='ru'?'Укажите корректный целевой размер.':'Enter a valid target size.',true);return;}
    const targetBytes=targetKiB===undefined?undefined:targetKiB*1024;
    const rates=[32,48,64,96,128,160,192];
    const rate=targetBytes===undefined?Number(bitrate?.value??96):rates.filter(n=>n<=targetBytes*8*.9/(profile!.durationSeconds*1000)).at(-1)??32;
    const mp3Rate=compress?rate:Number(mp3Bitrate?.value??128);
    if(format?.value==='mp3'&&![32,48,64,96,128,160,192,256,320].includes(mp3Rate)){setStatus(lang==='ru'?'Выберите допустимый битрейт MP3.':'Choose a valid MP3 bitrate.',true);return;}
    const outputFormat=reverse||pitch||equalizer||denoise||silence?'wav':compress?(format?.value??'opus'):(format?.value??'wav');
    if(outputFormat==='wav'){
      const limitError=checkBaselineWav(profile,profile.outputStorage);
      if(limitError){setStatus(limitError==='limits'?t.wavLimits:errorText(limitError,t),true);return;}
    }
    clearResult();
    controller=new AbortController();setBusy(true);setStatus(t.working);progress.hidden=false;progress.value=0;
    try{
      const value=await (reverse?dispatcher.reverseToWav(selected,controller.signal,onProgress):pitch?dispatcher.pitchToWav(selected,Number(pitchValue!.value),controller.signal,onProgress):equalizer?dispatcher.equalizeToWav(selected,bands.map(band=>Number(band.value)),controller.signal,onProgress):denoise?dispatcher.denoiseToWav(selected,Number(strength!.value)/100,controller.signal,onProgress):silence?dispatcher.silenceToWav(selected,Number(threshold!.value),Number(pause!.value),controller.signal,onProgress):format?.value==='m4a' ? dispatcher.convertToM4a(selected,controller.signal,onProgress) : format?.value==='flac' ? dispatcher.convertToFlac(selected,controller.signal,onProgress) : format?.value==='mp3' ? dispatcher.convertToMp3(selected,controller.signal,onProgress,mp3Rate*1000) : compress||format?.value==='opus' ? dispatcher.convertToOpus(selected,controller.signal,onProgress,rate*1000) : dispatcher.convertToWav(selected,controller.signal,onProgress));
      result=value;
      root.dispatchEvent(new CustomEvent('audio:result',{detail:{blob:value.blob,fileName:value.fileName,bytes:value.bytes}}));
      objectUrl=URL.createObjectURL(value.blob);preview.src=objectUrl;
      root.querySelector<HTMLElement>('#audio-result-details')!.textContent=
        t.done+' '+formatBytes(value.bytes)+' · '+formatDuration(value.durationSeconds)+' · '+value.sampleRate+' Hz · '+(value.storage==='opfs'?t.opfs:t.buffer);
      if(!compress&&format?.value==='mp3')root.querySelector<HTMLElement>('#audio-result-details')!.textContent+=' · '+mp3Rate+' kbps';
      if(silence){
        const removed=Math.max(0,profile.durationSeconds-value.durationSeconds);
        root.querySelector<HTMLElement>('#audio-result-details')!.textContent+=' · '+(lang==='ru'?'Удалено: ':'Removed: ')+removed.toFixed(2)+(lang==='ru'?' сек.':' sec.');
      }
      if(compress){
        const savings=(1-value.bytes/profile.fileBytes)*100;
        const summary=lang==='ru'?'Исходный размер: '+formatBytes(profile.fileBytes)+' · '+(savings>0?'Уменьшение: '+savings.toFixed(1)+'%':'Файл не стал меньше'):'Original: '+formatBytes(profile.fileBytes)+' · '+(savings>0?'Reduction: '+savings.toFixed(1)+'%':'File did not get smaller');
        const targetStatus=targetBytes===undefined?'':value.bytes<=targetBytes?(lang==='ru'?' · Целевой размер достигнут':' · Target size reached'):(lang==='ru'?' · Целевой размер не достигнут':' · Target size not reached');
        root.querySelector<HTMLElement>('#audio-result-details')!.textContent+=' · '+summary+' · '+rate+' kbps'+targetStatus;
      }
      resultPanel.hidden=false;setStatus(t.done);
    }catch(error){
      const code=error instanceof AudioError?error.code:'processing';
      const message=code==='limits'?(outputFormat==='wav'?t.wavLimits:t.encodedLimits):errorText(code,t);
      setStatus(message,true);
    }finally{setBusy(false);controller=undefined;}
  });
  cancel.addEventListener('click',()=>{controller?.abort();dispatcher.cancel();});
  download.addEventListener('click',()=>{
    if(!result||!objectUrl)return;
    const anchor=document.createElement('a');anchor.href=objectUrl;anchor.download=result.fileName;
    document.body.append(anchor);anchor.click();anchor.remove();
  });
  window.addEventListener('pagehide',()=>{controller?.abort();dispatcher.dispose();void result?.cleanup?.();if(objectUrl)URL.revokeObjectURL(objectUrl);},{once:true});
}
