// INTERNAL prototype only: no route, UI or worker dispatcher is registered.
// The public tool requires verified Unicode-font appearances, browser acceptance and dependency notices.
import {loadPdfLib} from './engines.ts';
import {DocumentError,documentLimits,validatePdfInputs,type DocumentProgress} from './contracts.ts';
import {executeBasicPdf,type QpdfFactory} from './qpdf-operations.ts';

type Lib=typeof import('pdf-lib');
type Doc=import('pdf-lib').PDFDocument;
type Font=import('pdf-lib').PDFFont;
type Field=import('pdf-lib').PDFField;
export type FieldKind='text'|'checkbox'|'radio'|'dropdown';
export type FormValue=string|boolean|null;
export type FormField={name:string;kind:FieldKind;value:FormValue;readonly:boolean;required:boolean;options:readonly string[];widgets:number};
export type FormEdit={name:string;value:FormValue};
export type FontProvider=(doc:Doc)=>Promise<Font>;
const MAX_BYTES=25*1024*1024,MAX_FIELDS=100,MAX_VALUE=1000;
const unsupported=():never=>{throw new DocumentError('unsupported');};
const invalid=():never=>{throw new DocumentError('invalid-range');};
const verify=():never=>{throw new DocumentError('verification-failed');};
const load=(lib:Lib,bytes:Uint8Array)=>lib.PDFDocument.load(bytes,{updateMetadata:false,ignoreEncryption:false,throwOnInvalidObject:true});
function descriptors(doc:Doc,lib:Lib):FormField[]{
 if(!doc.catalog.lookupMaybe(lib.PDFName.of('AcroForm'),lib.PDFDict))return unsupported();
 const form=doc.getForm();
 if(form.hasXFA())return unsupported();
 const fields=form.getFields();
 if(!fields.length||fields.length>MAX_FIELDS)return unsupported();
 const names=new Set<string>();
 return fields.map(field=>{
  const name=field.getName();
  if(!name||name.length>512||names.has(name))return unsupported();names.add(name);
  const base={name,readonly:field.isReadOnly(),required:field.isRequired(),widgets:field.acroField.getWidgets().length};
  if(base.widgets<1||base.widgets>100)return unsupported();
  if(field instanceof lib.PDFTextField){
   if(field.isPassword()||field.isFileSelector()||field.isRichFormatted())return unsupported();
   return {...base,kind:'text',value:field.getText()??'',options:[]};
  }
  if(field instanceof lib.PDFCheckBox)return {...base,kind:'checkbox',value:field.isChecked(),options:[]};
  if(field instanceof lib.PDFRadioGroup)return {...base,kind:'radio',value:field.getSelected()??null,options:field.getOptions()};
  if(field instanceof lib.PDFDropdown){
   if(field.isMultiselect()||field.isEditable()||field.getSelected().length>1)return unsupported();
   return {...base,kind:'dropdown',value:field.getSelected()[0]??null,options:field.getOptions()};
  }
  return unsupported();
 });
}
async function pageSnapshot(doc:Doc,lib:Lib){
 const digest=async(bytes:Uint8Array)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new Uint8Array(bytes))),b=>b.toString(16).padStart(2,'0')).join('');
 const pages=[];
 for(const page of doc.getPages()){
  const contents=page.node.Contents();
  const streams=contents instanceof lib.PDFArray?Array.from({length:contents.size()},(_,i)=>doc.context.lookup(contents.get(i))):contents?[contents]:[];
  const hashes=[];
  for(const stream of streams){if(!(stream instanceof lib.PDFStream))return unsupported();hashes.push(await digest(stream.getContents()));}
  pages.push({media:page.getMediaBox(),crop:page.getCropBox(),rotation:page.getRotation().angle,annots:page.node.Annots()?.size()??0,streams:hashes});
 }
 return pages;
}
async function checkedLoad(lib:Lib,bytes:Uint8Array){
 if(!bytes.length||bytes.length>MAX_BYTES)throw new DocumentError('input-limit');
 const doc=await load(lib,bytes);
 if(doc.getPageCount()<1||doc.getPageCount()>documentLimits.pages)throw new DocumentError('page-limit');
 return doc;
}
// Raw helpers are used only by fixtures; use the QPDF adapter for untrusted PDFs.
export async function inspectFormPrototype(bytes:Uint8Array):Promise<FormField[]>{
 const lib=await loadPdfLib();
 return descriptors(await checkedLoad(lib,bytes),lib);
}
function requireFontCoverage(font:Font,value:string){
 const coverage=new Set(font.getCharacterSet());
 if(Array.from(value).some(ch=>!coverage.has(ch.codePointAt(0)!)))return unsupported();
 try{font.encodeText(value);}catch{return unsupported();}
}
export async function fillFormPrototype(bytes:Uint8Array,edits:readonly FormEdit[],provideFont?:FontProvider):Promise<Uint8Array>{
 if(!Array.isArray(edits)||!edits.length||edits.length>MAX_FIELDS)return invalid();
 const lib=await loadPdfLib(),doc=await checkedLoad(lib,bytes),form=doc.getForm();
 const before=descriptors(doc,lib),geometry=await pageSnapshot(doc,lib);
 const requested=new Map<string,FormValue>(),available=new Map(before.map(f=>[f.name,f]));
 for(const edit of edits){
  if(!edit||typeof edit.name!=='string'||requested.has(edit.name))return invalid();
  const f=available.get(edit.name);if(!f||f.readonly)return invalid();
  const value=edit.value;
  if(f.kind==='checkbox'){if(typeof value!=='boolean'||f.required&&!value)return invalid();}
  else if(f.kind==='text'){
   if(typeof value!=='string'||value.length>MAX_VALUE||/[\u0000-\u001f\u007f]/u.test(value)||f.required&&!value.trim())return invalid();
   const field=form.getTextField(f.name),max=field.getMaxLength();if(max!==undefined&&value.length>max)return invalid();
  }else if(typeof value!=='string'||!f.options.includes(value))return invalid();
  requested.set(edit.name,value);
 }
 // No fallback or lossy transliteration. An approved custom font may be
 // injected later; the default WinAnsi font fails closed on Cyrillic.
 const font=provideFont?await provideFont(doc):await doc.embedFont(lib.StandardFonts.Helvetica);
 for(const f of before){
  if(!requested.has(f.name))continue;
  const value=requested.get(f.name)!;
  if(f.kind==='text'||f.kind==='dropdown')requireFontCoverage(font,String(value));
 }
 for(const f of before){
  if(!requested.has(f.name))continue;
  const value=requested.get(f.name)!,field:Field=form.getField(f.name);
  if(field instanceof lib.PDFTextField){field.setText(value as string);field.updateAppearances(font);}
  else if(field instanceof lib.PDFCheckBox){value?field.check():field.uncheck();field.updateAppearances();}
  else if(field instanceof lib.PDFRadioGroup){field.select(value as string);field.updateAppearances();}
  else if(field instanceof lib.PDFDropdown){field.select(value as string);field.updateAppearances(font);}
  else return unsupported();
 }
 const output=await doc.save({useObjectStreams:false,addDefaultPage:false,updateFieldAppearances:false});
 if(output.length>MAX_BYTES)throw new DocumentError('result-limit');
 const reopened=await checkedLoad(lib,output),after=descriptors(reopened,lib);
 const expected=before.map(f=>requested.has(f.name)?{...f,value:requested.get(f.name)!}:f);
 if(JSON.stringify(after)!==JSON.stringify(expected)||JSON.stringify(await pageSnapshot(reopened,lib))!==JSON.stringify(geometry))return verify();
 return output;
}
export async function executeFormPrototype(file:File,edits:readonly FormEdit[],factory:QpdfFactory,wasmUrl:string,progress:(p:DocumentProgress)=>void,provideFont?:FontProvider){
 await validatePdfInputs([file]);
 if(file.size>MAX_BYTES)throw new DocumentError('input-limit');
 const inspect=(input:File)=>executeBasicPdf({id:'form-prototype',operation:'pdf-info',files:[input],options:{}},factory,wasmUrl,progress);
 const before=await inspect(file);
 const bytes=await fillFormPrototype(new Uint8Array(await file.arrayBuffer()),edits,provideFont);
 const output=new File([new Uint8Array(bytes)],'filled.pdf',{type:'application/pdf'});
 const after=await inspect(output);
 if(after.pageCount!==before.pageCount||JSON.stringify(after.documents)!==JSON.stringify(before.documents))return verify();
 return output;
}
