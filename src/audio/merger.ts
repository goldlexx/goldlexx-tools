import { AudioDispatcher, AudioError } from './dispatcher.ts';
import type { AudioErrorCode, AudioInputProfile, AudioProgress, AudioResult } from './contracts.ts';
import { audioLimits } from './limits.ts';

const messages = {
  ru: {
    checking:'Проверяем файл',ready:'Файлы готовы к объединению.',working:'Объединяем записи в браузере…',
    done:'Объединённая запись готова к скачиванию.',noFiles:'Сначала выберите аудиофайлы.',
    atLeast:'Выберите не менее двух аудиофайлов.',tooMany:'Можно объединить не более 20 файлов за один раз.',
    tooLarge:'Общий размер выбранных файлов не должен превышать 128 МиБ.',
    invalid:'Не удалось прочитать аудиофайл. Проверьте формат и целостность файла.',
    unsupported:'Этот аудиоформат или профиль обработки не поддерживается текущим инструментом.',
    limits:'Общий файл превышает ограничения локальной обработки. Уменьшите число файлов или их длительность.',
    quota:'Недостаточно локального хранилища. Освободите место и попробуйте снова.',
    engine:'Не удалось загрузить аудиодвижок. Обновите страницу и повторите попытку.',
    failed:'Не удалось объединить файлы. Проверьте записи и попробуйте снова.',
    cancelled:'Обработка отменена.',someInvalid:'Некоторые файлы не удалось прочитать. Удалите их или выберите другие файлы.',
    moveUp:'Переместить вверх',moveDown:'Переместить вниз',remove:'Удалить',
    summary:'Файлов: {count} · Общий размер: {size} · Длительность: {duration}',
    mono:'моно',stereo:'стерео',seconds:'сек.',output:'WAV · PCM 16-bit · 48 кГц · стерео',
    opfs:'локальный временный файл',buffer:'память браузера',
  },
  en: {
    checking:'Checking file',ready:'Files are ready to merge.',working:'Merging recordings in your browser…',
    done:'The merged recording is ready to download.',noFiles:'Choose audio files first.',
    atLeast:'Choose at least two audio files.',tooMany:'You can merge up to 20 files at a time.',
    tooLarge:'The total size of selected files must not exceed 128 MiB.',
    invalid:'Could not read this audio file. Check its format and integrity.',
    unsupported:'This audio format or processing profile is not supported by this tool.',
    limits:'The merged file exceeds local processing limits. Reduce the number or duration of files.',
    quota:'Not enough local storage. Free up space and try again.',
    engine:'Could not load the audio engine. Reload the page and try again.',
    failed:'Could not merge these files. Check the recordings and try again.',
    cancelled:'Processing cancelled.',someInvalid:'Some files could not be read. Remove them or choose different files.',
    moveUp:'Move up',moveDown:'Move down',remove:'Remove',
    summary:'Files: {count} · Total size: {size} · Duration: {duration}',
    mono:'mono',stereo:'stereo',seconds:'sec.',output:'WAV · PCM 16-bit · 48 kHz · stereo',
    opfs:'local temporary file',buffer:'browser memory',
  },
} as const;
type MergeMessages = { [K in keyof typeof messages.ru]: string };
type MergeItem = { file: File; profile?: AudioInputProfile; error?: string };
function formatBytes(bytes:number) {
  if(bytes<1024)return bytes+' B';
  if(bytes<1024**2)return (bytes/1024).toFixed(1)+' KiB';
  return (bytes/1024**2).toFixed(1)+' MiB';
}
function formatDuration(seconds:number) {
  const safe=Math.max(0,Math.floor(seconds));
  return Math.floor(safe/60)+':'+String(safe%60).padStart(2,'0');
}
function errorText(code:AudioErrorCode,t:MergeMessages) {
  if(code==='input-invalid')return t.invalid;
  if(code==='codec-unavailable')return t.unsupported;
  if(code==='limits')return t.limits;
  if(code==='quota')return t.quota;
  if(code==='engine-load')return t.engine;
  if(code==='cancelled')return t.cancelled;
  return t.failed;
}
export function bindAudioMerger(lang:'ru'|'en') {
  const root=document.querySelector<HTMLElement>('[data-audio-tool="merge"]');
  if(!root)return;
  const t=messages[lang];
  const fileInput=root.querySelector<HTMLInputElement>('#audio-files')!;
  const controls=root.querySelector<HTMLElement>('#audio-merge-controls')!;
  const list=root.querySelector<HTMLOListElement>('#audio-merge-list')!;
  const summary=root.querySelector<HTMLElement>('#audio-merge-summary')!;
  const run=root.querySelector<HTMLButtonElement>('#audio-merge-run')!;
  const cancel=root.querySelector<HTMLButtonElement>('#audio-merge-cancel')!;
  const progress=root.querySelector<HTMLProgressElement>('#audio-progress')!;
  const status=root.querySelector<HTMLElement>('#audio-status')!;
  const resultPanel=root.querySelector<HTMLElement>('#audio-merge-result')!;
  const preview=root.querySelector<HTMLAudioElement>('#audio-merge-preview')!;
  const download=root.querySelector<HTMLButtonElement>('#audio-merge-download')!;
  const dispatcher=new AudioDispatcher();
  let items:MergeItem[]=[];
  let result:AudioResult|undefined, controller:AbortController|undefined, objectUrl:string|undefined;
  let generation=0,busy=false;
  const setStatus=(value:string,error=false)=>{status.textContent=value;status.dataset.state=error?'error':'info';};
  const clearResult=()=>{
    void result?.cleanup?.();
    if(objectUrl)URL.revokeObjectURL(objectUrl);
    objectUrl=undefined;result=undefined;preview.removeAttribute('src');preview.load();resultPanel.hidden=true;
  };
  const updateControls=()=>{
    fileInput.disabled=busy;
    run.disabled=busy||items.length<2||items.some(item=>!item.profile||Boolean(item.error));
    cancel.hidden=!busy;
    list.querySelectorAll<HTMLLIElement>('.audio-merge-item').forEach((row,index)=>{
      const [up,down,remove]=row.querySelectorAll<HTMLButtonElement>('button');
      up.disabled=busy||index===0;down.disabled=busy||index===items.length-1;remove.disabled=busy;
    });
  };
  const setBusy=(value:boolean)=>{
    busy=value;updateControls();
    if(!busy)progress.hidden=true;
  };
  const renderSummary=()=>{
    const bytes=items.reduce((sum,item)=>sum+item.file.size,0);
    const seconds=items.reduce((sum,item)=>sum+(item.profile?.durationSeconds??0),0);
    summary.textContent=t.summary.replace('{count}',String(items.length)).replace('{size}',formatBytes(bytes)).replace('{duration}',formatDuration(seconds));
  };
  const renderList=()=>{
    controls.hidden=items.length===0;
    list.replaceChildren();
    items.forEach((item,index)=>{
      const row=document.createElement('li');row.className='audio-merge-item';
      const detail=document.createElement('div');detail.className='audio-merge-item__detail';
      const name=document.createElement('strong');name.textContent=item.file.name;name.title=item.file.name;
      const meta=document.createElement('small');
      if(item.error)meta.textContent=item.error;
      else if(item.profile){
        const channels=item.profile.channels===1?t.mono:item.profile.channels===2?t.stereo:String(item.profile.channels);
        meta.textContent=formatBytes(item.file.size)+' · '+formatDuration(item.profile.durationSeconds)+' · '+(item.profile.sampleRate/1000)+' kHz · '+channels;
      }else meta.textContent=formatBytes(item.file.size);
      detail.append(name,meta);
      const actions=document.createElement('div');actions.className='audio-merge-item__actions';
      const up=document.createElement('button');up.type='button';up.className='audio-merge-move';up.textContent='↑';
      up.setAttribute('aria-label',t.moveUp+': '+item.file.name);up.disabled=busy||index===0;
      up.addEventListener('click',()=>move(index,-1));
      const down=document.createElement('button');down.type='button';down.className='audio-merge-move';down.textContent='↓';
      down.setAttribute('aria-label',t.moveDown+': '+item.file.name);down.disabled=busy||index===items.length-1;
      down.addEventListener('click',()=>move(index,1));
      const remove=document.createElement('button');remove.type='button';remove.className='audio-merge-remove';remove.textContent=lang==='ru'?'Удалить':'Remove';
      remove.setAttribute('aria-label',t.remove+': '+item.file.name);remove.disabled=busy;
      remove.addEventListener('click',()=>removeItem(index));
      actions.append(up,down,remove);row.append(detail,actions);list.append(row);
    });
    renderSummary();updateControls();
  };
  const move=(index:number,delta:number)=>{
    const target=index+delta;
    if(busy||target<0||target>=items.length)return;
    clearResult();
    [items[index],items[target]]=[items[target],items[index]];
    renderList();setStatus(t.ready);
  };
  const removeItem=(index:number)=>{
    if(busy)return;
    clearResult();items.splice(index,1);renderList();
    const invalid=items.some(item=>!item.profile||Boolean(item.error));
    setStatus(invalid?t.someInvalid:items.length<2?t.atLeast:t.ready,invalid||items.length<2);
  };
  const onProgress=(value:AudioProgress)=>{
    progress.hidden=false;
    if(value.totalFrames&&value.totalFrames>0){progress.removeAttribute('value');progress.value=Math.min(100,value.processedFrames/value.totalFrames*100);}
    else progress.removeAttribute('value');
  };
  fileInput.addEventListener('change',async()=>{
    generation++;
    const current=generation;
    controller?.abort();dispatcher.cancel();clearResult();
    const files=[...(fileInput.files??[])];
    fileInput.value='';
    items=files.map(file=>({file}));
    renderList();
    if(!files.length){setBusy(false);setStatus(t.noFiles);return;}
    if(files.length<2){setBusy(false);setStatus(t.atLeast,true);return;}
    if(files.length>audioLimits.mergeFiles){items.forEach(item=>item.error=t.tooMany);renderList();setBusy(false);setStatus(t.tooMany,true);return;}
    const totalBytes=files.reduce((sum,file)=>sum+file.size,0);
    if(totalBytes>audioLimits.mergeInputBytes){items.forEach(item=>item.error=t.tooLarge);renderList();setBusy(false);setStatus(t.tooLarge,true);return;}
    controller=new AbortController();setBusy(true);setStatus(t.checking+' 1 '+(lang==='ru'?'из':'of')+' '+files.length+'…');
    for(let index=0;index<items.length;index++){
      if(current!==generation)return;
      if(controller.signal.aborted)break;
      const item=items[index];
      setStatus(t.checking+' '+(index+1)+' '+(lang==='ru'?'из':'of')+' '+items.length+'…');
      try{
        item.profile=await dispatcher.probe(item.file,controller.signal,onProgress,'merge');
      }catch(error){
        if(current!==generation)return;
        const code=error instanceof AudioError?error.code:'processing';
        item.error=errorText(code,t);
      }
      if(current!==generation)return;
      renderList();
    }
    if(current===generation){
      const wasCancelled=controller?.signal.aborted??false;
      setBusy(false);controller=undefined;
      if(wasCancelled){setStatus(t.cancelled,true);return;}
      const invalid=items.some(item=>!item.profile||Boolean(item.error));
      if(invalid)setStatus(t.someInvalid,true);
      else if(items.length<2)setStatus(t.atLeast,true);
      else setStatus(t.ready);
    }
  });
  run.addEventListener('click',async()=>{
    if(items.length<2||items.some(item=>!item.profile||Boolean(item.error))){setStatus(t.atLeast,true);return;}
    clearResult();controller=new AbortController();setBusy(true);setStatus(t.working);progress.hidden=false;progress.value=0;
    try{
      const value=await dispatcher.mergeToWav(items.map(item=>item.file),controller.signal,onProgress);
      result=value;
      root.dispatchEvent(new CustomEvent('audio:result',{detail:{blob:value.blob,fileName:value.fileName,bytes:value.bytes}}));
      objectUrl=URL.createObjectURL(value.blob);preview.src=objectUrl;
      root.querySelector<HTMLElement>('#audio-result-details')!.textContent=
        t.done+' '+formatBytes(value.bytes)+' · '+formatDuration(value.durationSeconds)+' · '+value.sampleRate+' Hz · '+(value.storage==='opfs'?t.opfs:t.buffer);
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
  },{once:true});
  renderList();
}
