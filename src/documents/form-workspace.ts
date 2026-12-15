import type {Lang} from '../i18n.ts';
import {DocumentDispatcher} from './dispatcher.ts';
import {DocumentArtifacts} from './artifacts.ts';
import {DocumentError,documentError,type DocumentArtifact} from './contracts.ts';
import {documentErrors} from './workspace.ts';
import type {FormField,FormEdit,FormValue} from './form-prototype.ts';
export function mountFormWorkspace(root:HTMLElement,lang:Lang){
 const ru=lang==='ru',picker=root.querySelector<HTMLInputElement>('#form-file')!,inspect=root.querySelector<HTMLButtonElement>('#form-inspect')!,save=root.querySelector<HTMLButtonElement>('#form-save')!,cancel=root.querySelector<HTMLButtonElement>('#form-cancel')!,download=root.querySelector<HTMLButtonElement>('#form-download')!,status=root.querySelector<HTMLElement>('#form-status')!,fields=root.querySelector<HTMLElement>('#form-fields')!;
 const dispatcher=new DocumentDispatcher(),artifacts=new DocumentArtifacts();
 let descriptors:readonly FormField[]=[],controls:{field:FormField;input:HTMLInputElement|HTMLSelectElement}[]=[],result:DocumentArtifact|undefined,controller:AbortController|undefined;
 const invalidate=()=>{result=undefined;download.hidden=true;artifacts.clear();status.textContent='';};
 const read=(entry:typeof controls[number]):FormValue=>entry.field.kind==='checkbox'?(entry.input as HTMLInputElement).checked:entry.field.kind==='text'?entry.input.value:entry.input.value===''?null:entry.field.options[Number(entry.input.value)]??null;
 const edits=():FormEdit[]=>controls.filter(x=>!x.field.readonly&&read(x)!==x.field.value).map(x=>({name:x.field.name,value:read(x)}));
 const sync=()=>{const busy=Boolean(controller);picker.disabled=busy;inspect.disabled=busy||!picker.files?.length;save.disabled=busy||!edits().length;cancel.hidden=!busy;for(const c of controls)c.input.disabled=busy||c.field.readonly;};
 const reset=()=>{descriptors=[];controls=[];fields.replaceChildren();invalidate();sync();};
 function render(){
  const fragment=document.createDocumentFragment();controls=[];
  for(const [index,field] of descriptors.entries()){
   const wrap=document.createElement('label');wrap.className='doc-overlay-field';
   const label=document.createElement('span');label.textContent=field.name+(field.required?' *':'')+(field.readonly?(ru?' (только чтение)':' (read-only)'):'');wrap.append(label);
   let input:HTMLInputElement|HTMLSelectElement;
   if(field.kind==='text'||field.kind==='checkbox'){
    input=document.createElement('input');input.type=field.kind==='text'?'text':'checkbox';
    if(field.kind==='text'){input.value=String(field.value??'');input.maxLength=1000;input.autocomplete='off';input.spellcheck=false;}else input.checked=field.value===true;
   }else{
    input=document.createElement('select');
    if(field.value===null){const option=document.createElement('option');option.value='';option.textContent=ru?'Не выбрано':'Not selected';option.disabled=true;input.append(option);}
    for(const [j,value] of field.options.entries()){const option=document.createElement('option');option.value=String(j);option.textContent=value;input.append(option);}
    input.value=field.value===null?'':String(field.options.indexOf(String(field.value)));
   }
   input.id='form-value-'+index;input.dataset.formField=field.name;wrap.append(input);controls.push({field,input});fragment.append(wrap);
   input.addEventListener('input',()=>{invalidate();sync();});input.addEventListener('change',()=>{invalidate();sync();});
  }
  fields.replaceChildren(fragment);
 }
 picker.addEventListener('change',reset);
 cancel.addEventListener('click',()=>controller?.abort());
 download.addEventListener('click',()=>{if(result)artifacts.download(result);});
 inspect.addEventListener('click',async()=>{
  const file=picker.files?.[0];if(!file||controller)return;reset();
  if(file.size>25*1024*1024){status.textContent=ru?'Файл больше 25 МБ.':'File exceeds 25 MB.';return;}
  controller=new AbortController();sync();status.textContent=ru?'Чтение полей…':'Reading fields…';
  try{const value=await dispatcher.run({id:crypto.randomUUID(),operation:'pdf-form-inspect',files:[file],options:{}},controller.signal);descriptors=value.formFields??[];if(!descriptors.length)throw new DocumentError('unsupported');render();status.textContent=ru?'Поля готовы к заполнению.':'Fields are ready to edit.';}
  catch(e){status.textContent=documentErrors[lang][documentError(e)];}
  finally{controller=undefined;sync();}
 });
 save.addEventListener('click',async()=>{
  const file=picker.files?.[0],changes=edits();if(!file||controller||!changes.length)return;invalidate();
  if(changes.some(e=>e.value===null)){status.textContent=ru?'Выберите значение.':'Choose a value.';return;}
  controller=new AbortController();sync();status.textContent=ru?'Заполнение и проверка PDF…':'Filling and verifying PDF…';
  try{const value=await dispatcher.run({id:crypto.randomUUID(),operation:'pdf-fill-form',files:[file],options:{edits:changes}},controller.signal);result=value.artifacts[0];if(!result)throw new DocumentError('failed');download.hidden=false;status.textContent=ru?'PDF готов. Проверьте внешний вид скачанного файла.':'PDF ready. Check the downloaded file appearance.';}
  catch(e){status.textContent=documentErrors[lang][documentError(e)];}
  finally{controller=undefined;sync();}
 });
 window.addEventListener('pagehide',event=>{if(!event.persisted){dispatcher.dispose();artifacts.dispose();}});sync();
}
