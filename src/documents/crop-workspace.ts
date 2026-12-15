import type {Lang} from '../i18n.ts';
import {DocumentDispatcher} from './dispatcher.ts';
import {DocumentArtifacts} from './artifacts.ts';
import {DocumentError,documentError,type DocumentArtifact} from './contracts.ts';
import {cropBox} from './crop-core.ts';
import {documentErrors} from './workspace.ts';
export function mountCropWorkspace(root:HTMLElement,lang:Lang){
 const ru=lang==='ru',picker=root.querySelector<HTMLInputElement>('#crop-file')!,ack=root.querySelector<HTMLInputElement>('#crop-ack')!,run=root.querySelector<HTMLButtonElement>('#crop-run')!,cancel=root.querySelector<HTMLButtonElement>('#crop-cancel')!,download=root.querySelector<HTMLButtonElement>('#crop-download')!,status=root.querySelector<HTMLElement>('#crop-status')!;
 const fields=['left','right','top','bottom'].map(key=>root.querySelector<HTMLInputElement>('#crop-'+key)!);
 const dispatcher=new DocumentDispatcher(),artifacts=new DocumentArtifacts();
 let result:DocumentArtifact|undefined,controller:AbortController|undefined;
 const invalidate=()=>{result=undefined;download.hidden=true;artifacts.clear();status.textContent='';};
 const margins=()=>({left:fields[0].valueAsNumber,right:fields[1].valueAsNumber,top:fields[2].valueAsNumber,bottom:fields[3].valueAsNumber});
 const sync=()=>{const busy=Boolean(controller);picker.disabled=busy;ack.disabled=busy;fields.forEach(f=>f.disabled=busy);run.disabled=busy||!picker.files?.length||!ack.checked;cancel.hidden=!busy;};
 picker.addEventListener('change',()=>{invalidate();sync();});ack.addEventListener('change',()=>{invalidate();sync();});fields.forEach(f=>f.addEventListener('input',()=>{invalidate();sync();}));
 cancel.addEventListener('click',()=>controller?.abort());
 download.addEventListener('click',()=>{if(result)artifacts.download(result);});
 run.addEventListener('click',async()=>{
  const file=picker.files?.[0];if(!file||controller||!ack.checked)return;invalidate();
  try{cropBox({x:0,y:0,width:100,height:100},0,margins());}catch{status.textContent=ru?'Укажите ненулевые поля от 0 до 45% (сумма по каждой оси меньше 90%).':'Enter nonzero margins between 0 and 45% (sum per axis below 90%).';return;}
  if(file.size>25*1024*1024){status.textContent=ru?'Файл больше 25 МБ.':'File exceeds 25 MB.';return;}
  const options={...margins(),acknowledge:true};controller=new AbortController();sync();status.textContent=ru?'Обработка PDF…':'Processing PDF…';
  try{const value=await dispatcher.run({id:crypto.randomUUID(),operation:'pdf-crop',files:[file],options},controller.signal);result=value.artifacts[0];if(!result)throw new DocumentError('failed');download.hidden=false;status.textContent=ru?'PDF готов. Скрытое содержимое сохранено.':'PDF ready. Hidden content is retained.';}
  catch(e){status.textContent=documentErrors[lang][documentError(e)]??(ru?'Не удалось обработать PDF.':'Unable to process PDF.');}
  finally{controller=undefined;sync();}
 });
 window.addEventListener('pagehide',event=>{if(!event.persisted){dispatcher.dispose();artifacts.dispose();}});sync();
}
