import {getLocale,type Lang} from '../i18n.ts';
import {inspectFiles,standardImages} from '../core/files.ts';
import {pixelLimit} from '../core/headers.ts';
import {triggerDownload} from '../core/download.ts';
import {effect,faviconKit,fit,png} from '../core/pixels.ts';
import {bindDrop,required} from './dom.ts';

export function mountPixels(id:'blur'|'favicon'|'color-picker',lang:Lang,zone:HTMLElement){
  const ru=lang==='ru', pick=id==='color-picker', blur=id==='blur';
  const t=getLocale(lang), loc=t.tools[id];
  const field=(key:string)=>required<HTMLInputElement>(key);
  const input=field('tool-file-input'), drop=required('standalone-drop'), bench=required('workbench'), error=required('tool-alert');
  drop.replaceChildren(zone);
  bench.hidden=true;
  const labels=['X','Y',ru?'Ширина':'Width',ru?'Высота':'Height'].slice(0,pick?2:4);
  bench.innerHTML=`<div class="u-ws-grid">
    <div class="u-canvas-panel">
      <div class="u-panel-head"><strong id="px-size"></strong>
        <button class="btn btn--ghost btn--sm" id="replace-photo">${t.ws.replacePhoto}</button>
        <button class="btn btn--ghost btn--sm" id="remove-photo">${t.ws.removeFile}</button>
      </div>
      <div style="overflow:auto;max-height:62vh;min-width:0">
        <div id="px-wrap" style="position:relative">
          <canvas id="px-view" tabindex="0" aria-label="${loc.heading}" style="display:block;width:100%;height:auto;${blur?'touch-action:none;':''}${pick?'image-rendering:pixelated;':''}cursor:crosshair"></canvas>
          <div id="px-mark" style="position:absolute;pointer-events:none;outline:1px solid white;box-shadow:0 0 0 2px black"></div>
        </div>
      </div>
    </div>
    <aside class="u-controls-panel"><div class="u-controls-card" style="display:grid;gap:14px;min-width:0">
      <p class="u-note">${loc.steps[1]}</p>
      ${pick||blur?`<label class="u-field">${ru?'Масштаб':'Zoom'}<input type="range" min="1" max="12" value="1" id="px-zoom"></label>
      <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px">${labels.map((l,i)=>`<label class="u-field">${l}<input class="u-input" type="number" min="${i<2?0:1}" id="px-${i}" style="width:100%"></label>`).join('')}</div>`:''}
      ${pick?`<output id="px-color" aria-live="polite"></output>
      <button class="btn btn--secondary" id="hex">${loc.actionLabel} HEX</button>
      <button class="btn btn--secondary" id="rgb">${loc.actionLabel} RGB</button>`:
      (blur?`<label class="u-field">${ru?'Эффект':'Effect'}<select id="px-mode" class="u-input"><option value="blur">${ru?'Размытие':'Blur'}</option><option value="tiles">${ru?'Мозаика':'Mosaic'}</option></select></label>
      <label class="u-field">${ru?'Интенсивность':'Strength'}<input type="range" id="px-power" min="2" max="96" value="12"></label>`:'')+
      `<button class="btn btn--primary" id="px-save">${loc.downloadLabel}</button>`}
      <span id="px-status" role="status"></span>
      <p class="u-note">${loc.note}</p>
    </div></aside></div>`;
  const view=required<HTMLCanvasElement>('px-view'), wrap=required('px-wrap'), mark=required('px-mark');
  const ctx=view.getContext('2d',{willReadFrequently:true})!;
  const coords=pick||blur?labels.map((_,i)=>field('px-'+i)):[];
  const status=required('px-status');
  let epoch=0, loadEpoch=0, source:ImageBitmap|undefined;
  const fail=()=>{status.textContent=ru?'Не удалось выполнить действие.':'Action failed.'};
  function render(){
    if(bench.hidden || !(pick||blur))return;
    status.textContent='';
    const W=view.width,H=view.height;
    const valid=coords.every(el=>el.value!==''&&el.validity.valid);
    const [x,y,w=1,h=1]=coords.map(el=>el.valueAsNumber);
    if(blur)field('px-save').disabled=!valid||x+w>W||y+h>H;
    if(!valid||x+w>W||y+h>H){
      status.textContent=ru?'Проверьте границы и целые координаты.':'Check bounds and integer coordinates.';
      mark.hidden=true;
      if(pick){
        required('px-color').textContent='';
        field('hex').disabled=field('rgb').disabled=true;
      }
      return;
    }
    mark.hidden=false;
    Object.assign(mark.style,{left:x/W*100+'%',top:y/H*100+'%',width:w/W*100+'%',height:h/H*100+'%'});
    if(blur){
      if(!source)return;
      ctx.clearRect(0,0,W,H);
      ctx.drawImage(source,0,0);
      const region=ctx.getImageData(x,y,w,h);
      effect(region,field('px-power').valueAsNumber,field('px-mode').value==='tiles');
      ctx.putImageData(region,x,y);
    }else{
      const [r,g,b,a]=ctx.getImageData(x,y,1,1).data;
      const hex='#'+(a===255?[r,g,b]:[r,g,b,a]).map(v=>v.toString(16).padStart(2,'0')).join('').toUpperCase();
      const rgb=a===255?`rgb(${r}, ${g}, ${b})`:`rgba(${r}, ${g}, ${b}, ${+(a/255).toFixed(5)})`;
      required('px-color').textContent=`${hex} · ${rgb} · α ${a}/255`;
      for(const [key,value] of Object.entries({hex,rgb})){
        field(key).disabled=false;
        field(key).onclick=async function copy(){
          const token=epoch;
          let feedback:string;
          try{await navigator.clipboard.writeText(value);feedback=ru?'Скопировано':'Copied'}
          catch{feedback=(ru?'Скопируйте вручную: ':'Copy manually: ')+value}
          if(token!==epoch||field(key).onclick!==copy)return;
          status.textContent=feedback;
          if(document.activeElement===field(key)||document.activeElement===document.body){
            status.scrollIntoView({block:'nearest'});
          }
        };
      }
    }
  }
  function set(...values:number[]){values.forEach((v,i)=>coords[i].value=String(v));render()}
  if(pick||blur){
    field('px-zoom').oninput=()=>wrap.style.width=field('px-zoom').valueAsNumber*100+'%';
    coords.forEach(c=>c.oninput=render);
    if(blur)field('px-mode').onchange=field('px-power').oninput=render;
    function point(e:MouseEvent){
      const rect=view.getBoundingClientRect();
      return [Math.max(0,Math.min(view.width-1,Math.floor((e.clientX-rect.left)*view.width/rect.width))),
        Math.max(0,Math.min(view.height-1,Math.floor((e.clientY-rect.top)*view.height/rect.height)))];
    }
    if(pick){
      view.onclick=e=>set(...point(e));
      view.onkeydown=e=>{
        if(!e.key.startsWith('Arrow'))return;
        e.preventDefault();
        const i=['ArrowLeft','ArrowRight'].includes(e.key)?0:1;
        const c=coords[i];
        c.value=String(Math.max(0,Math.min(+c.max,+c.value+(['ArrowLeft','ArrowUp'].includes(e.key)?-1:1))));
        render();
      };
    }else{
      let start:number[]=[];
      view.onpointerdown=e=>{start=point(e);view.setPointerCapture(e.pointerId)};
      view.onpointermove=view.onpointerup=e=>{
        if(!view.hasPointerCapture(e.pointerId))return;
        const [x,y]=point(e),[a,b]=start;
        set(Math.min(x,a),Math.min(y,b),Math.abs(x-a)+1,Math.abs(y-b)+1);
      };
    }
  }else mark.hidden=true;
  if(!pick)field('px-save').onclick=async()=>{
    const token=epoch;
    try{
      const blob=await (blur?png(view):faviconKit(view));
      if(token!==epoch)return;
      const url=URL.createObjectURL(blob);
      setTimeout(()=>URL.revokeObjectURL(url),60000);
      triggerDownload(url,blur?'edited.png':'favicon.zip');
    }catch{if(token===epoch)fail()}
  };
  function dispose(){
    loadEpoch++;
    epoch++;
    source?.close();source=undefined;
    view.width=view.height=1;
    drop.hidden=false;
    error.hidden=bench.hidden=true;
  }
  async function add(files:File[]){
    // Validate replacements before discarding the user's current selection.
    const token=++loadEpoch;
    let committed=false;
    const opener=zone.querySelector('button')!;
    const fromDrop=document.activeElement===opener;
    error.hidden=true;
    try{
      const result=await inspectFiles(files,standardImages.slice(0,3),1);
      if(!result.photos.length||result.issues.length)throw Error();
      const header=result.photos[0].header;
      if(blur&&header&&header.width*header.height>pixelLimit)throw Error();
      const next=await createImageBitmap(result.photos[0].original);
      if(loadEpoch!==token){next.close();return}
      const {width:w,height:h}=next;
      if(blur&&w*h>pixelLimit){next.close();throw Error()}
      committed=true;
      epoch++; // Only a valid replacement invalidates pending exports.
      source?.close();
      source=blur?next:undefined;
      drop.hidden=true;bench.hidden=false;
      required('px-size').textContent=w+' × '+h;
      view.width=pick||blur?w:512;view.height=pick||blur?h:512;
      try{ctx.drawImage(pick||blur?next:fit(next,w,h,512),0,0);}
      finally{if(!blur)next.close();}
      wrap.style.width='100%';
      status.textContent='';
      if(pick||blur){
        field('px-zoom').value='1';
        coords.forEach((c,i)=>c.max=String([w-1,h-1,w,h][i]));
        if(pick)set(0,0);
        else set(w>>2,h>>2,Math.max(1,w>>1),Math.max(1,h>>1));
      }
      if(fromDrop&&(document.activeElement===opener||document.activeElement===document.body))required('replace-photo').focus();
    }catch{
      if(token!==loadEpoch)return;
      if(committed)dispose();
      error.hidden=false;
      error.textContent=(ru?'Выберите один файл JPG, PNG или WebP до 50 МиБ.':'Choose one JPG, PNG or WebP up to 50 MiB.')+(blur?' '+loc.note:'');
    }
  }
  required('remove-photo').onclick=()=>{
    dispose();
    zone.querySelector('button')!.focus();
  };
  required('replace-photo').onclick=zone.querySelector('button')!.onclick=()=>input.click();
  input.onchange=()=>{const files=Array.from(input.files??[]);input.value='';if(files.length)void add(files)};
  bindDrop(zone,add);bindDrop(bench,add);
  return {add,dispose,get hasLocalWork(){return !bench.hidden}};
}
