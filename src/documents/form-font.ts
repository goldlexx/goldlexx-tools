import type {FontProvider} from './form-prototype.ts';
import {DocumentError} from './contracts.ts';
// Already part of the project's hash-approved PDF.js assets. This module is
// used by QA only until the browser integration and dependency notices pass.
const EXPECTED_SHA256='f8ace1f892b2bd9dc1792ba7f097fa7588f84fed48321480e04de5390828221f';
export async function createVerifiedFormFont(bytes:Uint8Array):Promise<FontProvider>{
 const source=new Uint8Array(bytes);
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',source)),b=>b.toString(16).padStart(2,'0')).join('');
 if(hash!==EXPECTED_SHA256)throw new DocumentError('engine-unavailable');
 return async doc=>{
  try{
   const {default:fontkit}=await import('@pdf-lib/fontkit');
   doc.registerFontkit(fontkit);
   // Full embedding retains coverage for later edits instead of a glyph subset.
   return await doc.embedFont(source,{subset:false});
  }catch{throw new DocumentError('engine-unavailable');}
 };
}
