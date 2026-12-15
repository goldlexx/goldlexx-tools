import type { Lang } from '../i18n.ts';
import { isPrintDocumentId, type TextDocumentId } from './registry.ts';
import { mountPrintWorkspace } from './print-workspace.ts';
import { countText, compareText, MAX_TEXT_LENGTH, MAX_TEXT_FILE_BYTES } from './text-core.ts';
export function mountTextWorkspace(root:HTMLElement,lang:Lang,id:TextDocumentId){
  if(isPrintDocumentId(id)){mountPrintWorkspace(root,lang,id);return;}
  const ru=lang==='ru',counter=id==='word-counter';
  const before=root.querySelector<HTMLTextAreaElement>('#text-before')!;
  const after=root.querySelector<HTMLTextAreaElement>('#text-after');
  const status=root.querySelector<HTMLElement>('#text-status')!;
  const list=root.querySelector<HTMLElement>('#text-diff');
  const inputs=[before,...(after?[after]:[])];
  const generations=new Map<HTMLTextAreaElement,number>();
  const advance=(field:HTMLTextAreaElement)=>{const next=(generations.get(field)??0)+1;generations.set(field,next);return next;};
  let timer:ReturnType<typeof setTimeout>|undefined;
  const clearResult=()=>{list?.replaceChildren();status.textContent='';};
  const updateCount=()=>{if(!counter)return;try{
    const stats=countText(before.value,lang);
    for(const [key,value] of Object.entries(stats))root.querySelector<HTMLElement>('#text-stat-'+key)!.textContent=value.toLocaleString(lang);
  }catch{status.textContent=ru?'Превышен лимит текста.':'Text limit exceeded.';}};
  for(const field of inputs){
    field.addEventListener('input',()=>{advance(field);clearResult();clearTimeout(timer);if(counter)timer=setTimeout(updateCount,100);});
    const key=field===before?'before':'after',picker=root.querySelector<HTMLInputElement>('#text-file-'+key)!;
    picker.addEventListener('change',async()=>{
      const file=picker.files?.[0],generation=advance(field);picker.value='';
      if(!file)return;
      if(file.size>MAX_TEXT_FILE_BYTES){status.textContent=ru?'Файл больше 1 МБ.':'File exceeds 1 MB.';return;}
      try{
        const value=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());
        if(generations.get(field)!==generation)return;
        if(value.length>MAX_TEXT_LENGTH||value.includes('\0'))throw new RangeError('text-limit');
        field.value=value;clearResult();updateCount();
      }catch{if(generations.get(field)===generation)status.textContent=ru?'Не удалось прочитать TXT в UTF-8 или превышен лимит.':'Could not read UTF-8 TXT or text exceeds the limit.';}
    });
  }
  root.querySelector('#text-clear')!.addEventListener('click',()=>{clearTimeout(timer);for(const field of inputs){advance(field);field.value='';}clearResult();updateCount();before.focus();});
  root.querySelector('#text-compare-run')?.addEventListener('click',()=>{
    clearResult();
    try{
      const diff=compareText(before.value,after!.value),fragment=document.createDocumentFragment();
      let added=0,removed=0;
      for(const row of diff){
        if(row.kind==='add')added++;if(row.kind==='remove')removed++;
        const li=document.createElement('li');li.dataset.kind=row.kind;
        li.textContent=(row.kind==='add'?'+ ':row.kind==='remove'?'− ':'  ')+row.text;
        fragment.append(li);
      }
      list!.replaceChildren(fragment);
      status.textContent=added||removed?(ru?'Добавлено: '+added+' · Удалено: '+removed:'Added: '+added+' · Removed: '+removed):(ru?'Тексты совпадают.':'Texts match.');
    }catch{status.textContent=ru?'Не более 1 000 строк и 200 000 символов на текст.':'Maximum 1,000 lines and 200,000 characters per text.';}
  });
  updateCount();
}
