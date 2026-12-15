import {DocumentError,safeArtifactName,type DocumentRequest,type DocumentProgress} from './contracts.ts';
import {executeBasicPdf,type QpdfFactory} from './qpdf-operations.ts';
import {loadPdfLib} from './engines.ts';
import {cropBox,type CropBox} from './crop-core.ts';

export async function executeCropPdf(job:Extract<DocumentRequest,{operation:'pdf-crop'}>,factory:QpdfFactory,wasmUrl:string,progress:(p:DocumentProgress)=>void){
 if(job.files.length!==1||job.files[0].size>25*1024*1024)throw new DocumentError('input-limit');
 if(job.options.acknowledge!==true)throw new DocumentError('acknowledgement-required');
 try{cropBox({x:0,y:0,width:100,height:100},0,job.options);}catch{throw new DocumentError('invalid-range');}
 const stem=safeArtifactName(job.files[0].name.replace(/\.pdf$/i,'')).slice(0,110);
 return executeBasicPdf({id:job.id,operation:'pdf-info',files:job.files,options:{}},factory,wasmUrl,progress,{mode:'crop',pages:[],name:stem+'-cropped.pdf',create:async file=>{
  const {PDFDocument}=await loadPdfLib();
  const load=(bytes:ArrayBuffer|Uint8Array)=>PDFDocument.load(bytes,{updateMetadata:false,ignoreEncryption:false,throwOnInvalidObject:true});
  const doc=await load(await file.arrayBuffer()),pages=doc.getPages(),expected:CropBox[]=[];
  for(const [i,page] of pages.entries()){
   const box=page.getCropBox(),media=page.getMediaBox();
   if(box.x<media.x-1e-6||box.y<media.y-1e-6||box.x+box.width>media.x+media.width+1e-6||box.y+box.height>media.y+media.height+1e-6)throw new DocumentError('unsafe-structure');
   let next:CropBox;try{next=cropBox(box,page.getRotation().angle,job.options);}catch{throw new DocumentError('invalid-range');}
   expected.push(next);page.setCropBox(next.x,next.y,next.width,next.height);
   progress({stage:'process',completed:i+1,total:pages.length});
  }
  const bytes=await doc.save({useObjectStreams:false,addDefaultPage:false,updateFieldAppearances:false});
  const result=await load(bytes);
  if(result.getPageCount()!==pages.length||result.getPages().some((p,i)=>{const a=p.getCropBox(),b=expected[i];return Math.abs(a.x-b.x)>1e-5||Math.abs(a.y-b.y)>1e-5||Math.abs(a.width-b.width)>1e-5||Math.abs(a.height-b.height)>1e-5;}))throw new DocumentError('verification-failed');
  return bytes;
 }});
}
