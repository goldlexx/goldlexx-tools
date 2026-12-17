import { AudioDispatcher, AudioError } from './dispatcher.ts';
import type { AudioInputProfile, AudioResult } from './contracts.ts';
import { audioLimits, safeAudioBaseName, wavPcm16Bytes } from './limits.ts';
import { buildZipBlob } from '../core/zip.ts';

import { splitRanges } from './split-ranges.ts';

export function bindAudioSplitter(lang:'ru'|'en'){
  const root=document.querySelector<HTMLElement>('[data-audio-tool="split"]');
  if(!root)return;
  const ru=lang==='ru';
  const file=root.querySelector<HTMLInputElement>('#audio-file')!;
  const controls=root.querySelector<HTMLElement>('#audio-split-controls')!;
  const source=root.querySelector<HTMLAudioElement>('#audio-split-source')!;
  const info=root.querySelector<HTMLElement>('#audio-split-info')!;
  const mode=root.querySelector<HTMLSelectElement>('#audio-split-mode')!;
  const value=root.querySelector<HTMLInputElement>('#audio-split-value')!;
  const hint=root.querySelector<HTMLElement>('#audio-split-hint')!;
  const run=root.querySelector<HTMLButtonElement>('#audio-split-run')!;
  const cancel=root.querySelector<HTMLButtonElement>('#audio-split-cancel')!;
  const status=root.querySelector<HTMLElement>('#audio-status')!;
  const progress=root.querySelector<HTMLProgressElement>('#audio-progress')!;
  const panel=root.querySelector<HTMLElement>('#audio-split-result')!;
  const list=root.querySelector<HTMLOListElement>('#audio-split-list')!;
  const zip=root.querySelector<HTMLButtonElement>('#audio-split-zip')!;
  const dispatcher=new AudioDispatcher();
  let selected:File|undefined,profile:AudioInputProfile|undefined,controller:AbortController|undefined;
  let sourceUrl:string|undefined,zipUrl:string|undefined,busy=false;
  let parts:{result:AudioResult;name:string;url:string}[]=[];
  let ranges:{start:number;end:number}[]=[];
  const setStatus=(message:string,error=false)=>{status.textContent=message;status.dataset.state=error?'error':'info';};
  const clear=async()=>{
    panel.hidden=true;list.replaceChildren();
    if(zipUrl)URL.revokeObjectURL(zipUrl);zipUrl=undefined;
    const old=parts;parts=[];
    await Promise.allSettled(old.map(async part=>{URL.revokeObjectURL(part.url);await part.result.cleanup?.();}));
  };
  const update=()=>{
    const rawRanges=profile?splitRanges(profile.durationSeconds,profile.sampleRate,mode.value,Number(value.value)):[];
    const maxBytes=profile?.outputStorage==='opfs'?audioLimits.opfsBytes:audioLimits.bufferBytes;
    let tooLarge=false;
    ranges=rawRanges;
    if(profile&&rawRanges.length){
      const size=rawRanges.reduce((sum,r)=>sum+wavPcm16Bytes(Math.round(r.end*profile!.sampleRate)-Math.round(r.start*profile!.sampleRate),profile!.channels),0);
      if(size>maxBytes){ranges=[];tooLarge=true;}
    }
    file.disabled=busy;mode.disabled=busy;value.disabled=busy;run.disabled=busy||!ranges.length;cancel.hidden=!busy;zip.disabled=busy;
    const maxMiB=Math.round(maxBytes/(1024*1024));
    hint.textContent=!profile?'':ranges.length?(ru?'Частей: ':'Parts: ')+ranges.length:tooLarge?(ru?'Общий размер частей превышает лимит обработки '+maxMiB+' МиБ.':'Total size of parts exceeds the '+maxMiB+' MiB processing limit.'):(ru?'Укажите 2–20 частей или подходящую длительность.':'Choose 2–20 parts or a suitable duration.');
  };
  const setBusy=(state:boolean)=>{busy=state;update();if(!state)progress.hidden=true;};
  const download=(url:string,name:string)=>{const a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();};
  const fail=(e:unknown)=>setStatus(e instanceof AudioError&&e.code==='cancelled'?(ru?'Обработка отменена.':'Processing cancelled.'):e instanceof AudioError&&e.code==='limits'?(ru?'Превышен лимит размера или длительности для текущего режима хранения. Уменьшите длительность каждой части или выберите меньше частей.':'The current storage mode limit was exceeded. Shorten each part or choose fewer parts.'):(ru?'Не удалось обработать запись. Проверьте формат и ограничения.':'Could not process recording. Check its format and limits.'),true);
  file.addEventListener('change',async()=>{
    if(busy)return;
    const picked=file.files?.[0];
    file.value='';
    setBusy(true);
    try{
      await clear();
      if(sourceUrl)URL.revokeObjectURL(sourceUrl);sourceUrl=undefined;source.removeAttribute('src');source.load();
      profile=undefined;selected=picked;controls.hidden=true;
      if(!selected)return;
      if(selected.size>audioLimits.inputBytes){
        setStatus(ru?'Файл превышает ограничение 128 МиБ. Выберите файл меньшего размера.':'File exceeds the 128 MiB limit. Choose a smaller file.',true);
        return;
      }
      controller=new AbortController();setStatus(ru?'Проверяем аудиофайл…':'Checking audio file…');
      profile=await dispatcher.probe(selected,controller.signal,undefined,'trim');
      sourceUrl=URL.createObjectURL(selected);source.src=sourceUrl;
      info.textContent=selected.name+' · '+profile.durationSeconds.toFixed(2)+(ru?' сек.':' sec.')+' · '+profile.sampleRate+' Hz';
      controls.hidden=false;setStatus(ru?'Запись готова.':'Recording is ready.');
    }catch(e){fail(e);}finally{controller=undefined;setBusy(false);}
  });
  const changed=()=>{if(parts.length){void clear();setStatus(ru?'Запись готова.':'Recording is ready.');}update();};
  mode.addEventListener('change',()=>{
    if(mode.value==='count'){value.min='2';value.max='20';value.step='1';value.value='2';}
    else{value.min='0.001';value.max=String(profile?.durationSeconds??600);value.step='0.001';value.value=String(Math.max(.001,Math.floor((profile?.durationSeconds??60)*500)/1000));}
    changed();
  });
  value.addEventListener('input',changed);
  run.addEventListener('click',async()=>{
    if(busy||!selected||!ranges.length)return;
    const plan=ranges.slice(),input=selected;
    setBusy(true);controller=new AbortController();const signal=controller.signal;
    try{
      await clear();signal.throwIfAborted();progress.hidden=false;progress.value=0;
      for(let i=0;i<plan.length;i++){
        setStatus((ru?'Обработка части ':'Processing part ')+(i+1)+' / '+plan.length);
        const range=plan[i];
        const result=await dispatcher.trimToWav(input,range.start,range.end,signal,p=>{
          if(p.totalFrames)progress.value=100*(i+Math.min(1,p.processedFrames/p.totalFrames))/plan.length;
        });
        if(signal.aborted){await result.cleanup?.();signal.throwIfAborted();}
        const name=safeAudioBaseName(input.name)+'-part-'+String(i+1).padStart(2,'0')+'.wav';
        const url=URL.createObjectURL(result.blob);parts.push({result,name,url});
      }
      signal.throwIfAborted();
      for(const part of parts){
        const li=document.createElement('li');li.className='audio-merge-item';
        const text=document.createElement('span');text.className='audio-merge-item__detail';
        const name=document.createElement('strong');name.textContent=part.name;
        const meta=document.createElement('small');meta.textContent=part.result.durationSeconds.toFixed(2)+(ru?' сек.':' sec.')+' · '+(part.result.bytes/1024).toFixed(1)+' KiB';
        text.append(name,meta);
        const a=document.createElement('a');a.className='btn btn--secondary btn--sm';a.href=part.url;a.download=part.name;a.textContent=ru?'Скачать':'Download';a.setAttribute('aria-label',a.textContent+' '+part.name);
        li.append(text,a);list.append(li);
      }
      panel.hidden=false;setStatus(ru?'Все части готовы.':'All parts are ready.');
      root.dispatchEvent(new CustomEvent('audio:split-result',{detail:parts.map(p=>({name:p.name,blob:p.result.blob}))}));
    }catch(e){await clear();if(signal.aborted)setStatus(ru?'Обработка отменена.':'Processing cancelled.');else fail(e);}
    finally{controller=undefined;setBusy(false);}
  });
  zip.addEventListener('click',async()=>{
    if(busy||!parts.length||!selected)return;
    setBusy(true);controller=new AbortController();const signal=controller.signal;
    try{
      if(!zipUrl)zipUrl=URL.createObjectURL(await buildZipBlob(parts.map(p=>({name:p.name,blob:p.result.blob})),signal));
      signal.throwIfAborted();download(zipUrl,safeAudioBaseName(selected.name)+'-parts.zip');
    }catch(e){if(signal.aborted)setStatus(ru?'Обработка отменена.':'Processing cancelled.');else fail(e);}
    finally{controller=undefined;setBusy(false);}
  });
  cancel.addEventListener('click',()=>{controller?.abort();dispatcher.cancel();});
  window.addEventListener('pagehide',()=>{controller?.abort();dispatcher.dispose();void clear();if(sourceUrl)URL.revokeObjectURL(sourceUrl);},{once:true});
  update();
}
