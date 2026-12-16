import {readMp3Metadata,writeMp3Metadata,imageMime,coverMaxBytes,type Mp3Metadata,type MetadataFields,type Cover} from './id3.ts';
import {safeAudioBaseName} from './limits.ts';
export function bindAudioMetadata(lang:'ru'|'en'){
  const root=document.querySelector<HTMLElement>('[data-audio-tool="metadata"]');if(!root)return;
  const ru=lang==='ru';
  const file=root.querySelector<HTMLInputElement>('#audio-file')!,coverFile=root.querySelector<HTMLInputElement>('#audio-cover-file')!;
  const fieldsPanel=root.querySelector<HTMLElement>('#audio-metadata-fields')!,status=root.querySelector<HTMLElement>('#audio-status')!;
  const sourceName=root.querySelector<HTMLElement>('#audio-metadata-source')!;
  const run=root.querySelector<HTMLButtonElement>('#audio-metadata-run')!,remove=root.querySelector<HTMLButtonElement>('#audio-cover-remove')!;
  const picture=root.querySelector<HTMLImageElement>('#audio-cover-preview')!,note=root.querySelector<HTMLElement>('#audio-cover-note')!;
  const legacy=root.querySelector<HTMLElement>('#audio-legacy-note')!,result=root.querySelector<HTMLElement>('#audio-metadata-result')!;
  const preview=root.querySelector<HTMLAudioElement>('#audio-metadata-preview')!,download=root.querySelector<HTMLButtonElement>('#audio-metadata-download')!;
  const details=root.querySelector<HTMLElement>('#audio-result-details')!;
  const names=['title','artist','album','year','track','genre'] as const;
  const inputs=Object.fromEntries(names.map(k=>[k,root.querySelector<HTMLInputElement>('#audio-meta-'+k)!])) as Record<typeof names[number],HTMLInputElement>;
  let original:Mp3Metadata|undefined,selected:File|undefined,cover:Cover|null|undefined;
  let coverUrl:string|undefined,resultUrl:string|undefined,filename='',generation=0,coverGeneration=0,busy=false;
  const setStatus=(s:string,error=false)=>{status.textContent=s;status.dataset.state=error?'error':'info';};
  const update=()=>{run.disabled=busy||!original;file.disabled=busy;coverFile.disabled=busy||!original;remove.disabled=busy||!original;};
  const clearResult=()=>{if(resultUrl)URL.revokeObjectURL(resultUrl);resultUrl=undefined;preview.removeAttribute('src');preview.load();result.hidden=true;};
  const showCover=()=>{
    if(coverUrl)URL.revokeObjectURL(coverUrl);coverUrl=undefined;picture.removeAttribute('src');picture.hidden=true;
    const value=cover===undefined?original?.cover:cover;
    if(value){coverUrl=URL.createObjectURL(new Blob([value.bytes.slice().buffer as ArrayBuffer],{type:value.mime}));picture.src=coverUrl;picture.hidden=false;}
    note.textContent=cover===null?(ru?'Обложка будет удалена.':'Front cover will be removed.'):value?(ru?'Обложка готова.':'Front cover ready.'):(ru?'Нет доступной обложки для предпросмотра.':'No previewable front cover.');
  };
  file.addEventListener('change',async()=>{
    const token=++generation;coverGeneration++;clearResult();original=undefined;selected=file.files?.[0];cover=undefined;coverFile.value='';sourceName.textContent='';fieldsPanel.hidden=true;legacy.hidden=true;showCover();
    file.value='';
    if(!selected){setStatus('');update();return;}
    busy=true;update();setStatus(ru?'Читаем теги MP3…':'Reading MP3 tags…');
    try{
      const data=await readMp3Metadata(selected);
      if(token!==generation)return;
      original=data;for(const name of names)inputs[name].value=data.fields[name];sourceName.textContent=selected.name;fieldsPanel.hidden=false;legacy.hidden=!data.legacy;showCover();
      setStatus(ru?'Измените нужные поля.':'Edit the fields you need.');
    }catch(error){if(token!==generation)return;setStatus(error instanceof Error&&error.message==='unsupported-tag'?(ru?'Эти теги ID3 не поддерживаются. Исходный файл не изменён.':'These ID3 tags are unsupported. The original file is unchanged.'):(ru?'Не удалось прочитать MP3. Проверьте файл и размер до 128 МиБ.':'Could not read the MP3. Check the file and 128 MiB size limit.'),true);}
    finally{if(token===generation){busy=false;update();}}
  });
  coverFile.addEventListener('change',async()=>{
    const token=++coverGeneration,f=coverFile.files?.[0];if(!f||!original)return;
    coverFile.value='';
    try{
      if(f.size>coverMaxBytes)throw new Error('size');
      const bytes=new Uint8Array(await f.arrayBuffer()),mime=imageMime(bytes);if(!mime)throw new Error('format');
      if(token!==coverGeneration)return;
      const img=await createImageBitmap(new Blob([bytes],{type:mime}));img.close();
      if(token!==coverGeneration)return;
      cover={mime,bytes};clearResult();showCover();setStatus((ru?'Выбрана обложка: ':'Cover selected: ')+f.name);
    }catch{if(token===coverGeneration)setStatus(ru?'Выберите корректное изображение JPG или PNG до 5 МиБ.':'Choose a valid JPG or PNG up to 5 MiB.',true);}
  });
  const markUnsaved=()=>{
    clearResult();
    setStatus(ru?'Изменения не сохранены. Сохраните теги.':'Unsaved changes. Save the tags.');
  };
  remove.addEventListener('click',()=>{coverGeneration++;cover=null;coverFile.value='';markUnsaved();showCover();});
  for(const name of names)inputs[name].addEventListener('input',()=>{if(resultUrl)markUnsaved();});
  run.addEventListener('click',()=>{
    if(!selected||!original||busy)return;
    try{
      const values=Object.fromEntries(names.map(k=>[k,inputs[k].value])) as MetadataFields;
      const blob=writeMp3Metadata(selected,original,values,cover);
      clearResult();resultUrl=URL.createObjectURL(blob);filename=safeAudioBaseName(selected.name)+'-tags.mp3';preview.src=resultUrl;result.hidden=false;
      details.textContent=(blob.size/1024/1024).toFixed(2)+(ru?' МиБ · MP3':' MiB · MP3');
      root.dispatchEvent(new CustomEvent('audio:metadata-result',{detail:{blob,fileName:filename}}));
      setStatus(ru?'Теги сохранены. Звук не перекодирован.':'Tags saved. Audio was not re-encoded.');
    }catch{setStatus(ru?'Не удалось сохранить теги. Проверьте длину полей и обложку.':'Could not save tags. Check field lengths and cover.',true);}
  });
  download.addEventListener('click',()=>{if(!resultUrl)return;const a=document.createElement('a');a.href=resultUrl;a.download=filename;document.body.append(a);a.click();a.remove();});
  window.addEventListener('pagehide',()=>{generation++;coverGeneration++;if(coverUrl)URL.revokeObjectURL(coverUrl);if(resultUrl)URL.revokeObjectURL(resultUrl);},{once:true});
  update();
}
