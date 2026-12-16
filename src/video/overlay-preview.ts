import { prepareOverlay, type Overlay } from './overlay.ts';

export function overlayPreview(panel:HTMLFieldSetElement, source:HTMLVideoElement, ru:boolean, clear:()=>void) {
  const field=(key:string)=>panel.querySelector<HTMLInputElement>('#layer-'+key)!;
  const canvas=panel.querySelector<HTMLCanvasElement>('canvas')!;
  const note=panel.querySelector<HTMLElement>('#layer-note')!;
  function read():Overlay {
    const file=field('file').files?.[0];
    return panel.dataset.kind==='subtitles'?{kind:'subtitles',file,offset:field('offset').valueAsNumber}:
      {kind:'watermark',file,text:field('text').value.trim(),position:field('position').value,
        scale:field('scale').valueAsNumber,opacity:field('opacity').valueAsNumber};
  }
  let renderer:Awaited<ReturnType<typeof prepareOverlay>>|undefined;
  let generation=0;
  function paint(){
    canvas.hidden=true;
    if(!renderer || source.readyState<2 || source.videoWidth*source.videoHeight>2073600)return;
    if(canvas.width!==source.videoWidth)canvas.width=source.videoWidth;
    if(canvas.height!==source.videoHeight)canvas.height=source.videoHeight;
    const ctx=canvas.getContext('2d')!;
    ctx.drawImage(source,0,0);
    if (!renderer.draw(ctx, source.currentTime)) {
      note.textContent = ru ? 'На одном кадре больше шести строк.' : 'More than six lines on a frame.';
      return;
    }
    note.textContent = '';
    canvas.hidden=false;
  }
  panel.addEventListener('input',async ()=>{
    clear();
    const id=++generation;
    renderer?.close(); renderer=undefined;
    canvas.hidden=true;
    note.textContent='';
    try{
      const next=await prepareOverlay(read());
      if(generation!==id){next.close();return;}
      renderer=next;
      paint();
    }catch{
      if(generation===id)note.textContent=ru?'Проверьте текст, формат файла, ограничения и время.':'Check text, file format, limits and timing.';
    }
  });
  for(const event of ['timeupdate','seeked','loadeddata','emptied']) source.addEventListener(event,paint);
  return read;
}
