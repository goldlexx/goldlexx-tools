import type { Lang } from '../i18n.ts';
import type { PrintDocumentId } from './registry.ts';
import { printBlocks, inlineParts, MAX_PRINT_LENGTH } from './print-core.ts';
import { MAX_TEXT_FILE_BYTES } from './text-core.ts';

export function mountPrintWorkspace(root:HTMLElement,lang:Lang,id:PrintDocumentId){
 const ru=lang==='ru',source=root.querySelector<HTMLTextAreaElement>('#text-before')!,file=root.querySelector<HTMLInputElement>('#print-file')!,status=root.querySelector<HTMLElement>('#print-status')!,preview=root.querySelector<HTMLElement>('#print-preview')!,panel=root.querySelector<HTMLElement>('#print-preview-panel')!,save=root.querySelector<HTMLButtonElement>('#print-save')!;
 let version=0;let sheet:HTMLElement|undefined;
 const invalidate=()=>{version++;sheet?.remove();sheet=undefined;document.body.classList.remove('print-export-ready');preview.replaceChildren();panel.hidden=true;save.disabled=true;status.textContent='';};
 const inline=(element:HTMLElement,text:string)=>{for(const part of inlineParts(text)){
  if(part.kind==='text')element.append(document.createTextNode(part.text));
  else {const child=document.createElement(part.kind);child.textContent=part.text;element.append(child);}
 }};
 const prepare=()=>{
  invalidate();
  try{
   const blocks=printBlocks(source.value,id==='markdown-to-pdf');
   if(!blocks.length){status.textContent=ru?'Добавьте текст.':'Add some text.';return;}
   const fragment=document.createDocumentFragment();
   for(const block of blocks){
    const tag=block.kind==='heading'?'h'+Math.max(1,Math.min(6,block.level??1)):block.kind==='paragraph'?'p':block.kind==='quote'?'blockquote':block.kind==='code'||block.kind==='plain'?'pre':block.kind;
    const element=document.createElement(tag);
    if(block.kind==='plain'||block.kind==='code'){element.textContent=block.text;if(block.kind==='plain')element.classList.add('print-plain');}
    else if(block.items){for(const item of block.items){const li=document.createElement('li');inline(li,item);element.append(li);}}
    else inline(element,block.text);
    fragment.append(element);
   }
   preview.replaceChildren(fragment);panel.hidden=false;
   sheet=preview.cloneNode(true) as HTMLElement;sheet.removeAttribute('id');sheet.classList.add('print-export-sheet');sheet.setAttribute('aria-hidden','true');document.body.append(sheet);document.body.classList.add('print-export-ready');save.disabled=false;
   status.textContent=ru?'Предпросмотр готов. Выберите сохранение в PDF в окне печати.':'Preview ready. Select Save as PDF in the print dialog.';
  }catch{status.textContent=ru?'Превышен лимит текста или строк.':'Text or line limit exceeded.';}
 };
 source.addEventListener('input',invalidate);
 file.addEventListener('change',async()=>{
  const selected=file.files?.[0];file.value='';if(!selected)return;
  invalidate();const current=version;
  if(selected.size>MAX_TEXT_FILE_BYTES){status.textContent=ru?'Файл больше 1 МБ.':'File exceeds 1 MB.';return;}
  try{const value=new TextDecoder('utf-8',{fatal:true}).decode(await selected.arrayBuffer());if(version!==current)return;
   if(value.length>MAX_PRINT_LENGTH||value.includes('\0'))throw new RangeError('text-limit');
   source.value=value;prepare();
  }catch{if(version===current)status.textContent=ru?'Некорректный UTF-8 или превышен лимит.':'Invalid UTF-8 or text exceeds the limit.';}
 });
 root.querySelector('#print-preview-run')!.addEventListener('click',prepare);
 root.querySelector('#print-clear')!.addEventListener('click',()=>{invalidate();source.value='';source.focus();});
 save.addEventListener('click',()=>{if(!sheet)return;try{window.print();}catch{status.textContent=ru?'Печать недоступна в этом браузере.':'Printing is unavailable in this browser.';}});
}
