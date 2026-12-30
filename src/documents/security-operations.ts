import { compressionStreams } from './compression-streams.ts';
import { DocumentError, documentLimits, documentResultLimit, MiB, safeArtifactName, useFullPdfVerification, validatePdfInputs, type CompressionProfile, type CompressionResult, type DocumentRequest, type DocumentProgress, type DocumentResult } from './contracts.ts';
import type { Qpdf, QpdfFactory } from './qpdf-operations.ts';
import { validPassword, validateProtection } from './security-settings.ts';
import { imageCandidates, jpegDigest, jpegProfiles, recompressImages, type Dict, type Json, type Replacement } from './image-recompress.ts';
const dict=(v:Json|undefined):Dict=>v!==null&&typeof v==='object'&&!Array.isArray(v)?v:{};
const arr=(v:Json|undefined):Json[]=>Array.isArray(v)?v:[];
const refPattern=/^\d+ \d+ R$/;
const fail=(code:ConstructorParameters<typeof DocumentError>[0]):never=>{throw new DocumentError(code);};
const sha=async(value:string|Uint8Array<ArrayBuffer>)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',typeof value==='string'?new TextEncoder().encode(value):value)),n=>n.toString(16).padStart(2,'0')).join('');
const structural=['--object-streams=generate','--compress-streams=y','--decode-level=generalized','--recompress-flate','--compression-level=9'];
interface Probe { file:string; password:string; objects:Dict; pages:Json[]; encrypt:Dict; fields:Json[]; }
export async function executeSecurityPdf(job:DocumentRequest,factory:QpdfFactory,wasmUrl:string,progress:(p:DocumentProgress)=>void):Promise<DocumentResult>{
  if(job.operation!=='pdf-protect'&&job.operation!=='pdf-unlock'&&job.operation!=='pdf-compress'&&job.operation!=='pdf-compress-target')return fail('unsupported');
  await validatePdfInputs(job.files,job.operation);if(job.files.length!==1)return fail('input-limit');
  const op=job.operation, file=job.files[0], protect=op==='pdf-protect', unlock=op==='pdf-unlock', target=op==='pdf-compress-target';
  const resultLimit=documentResultLimit(op);
  const passwords=protect?validateProtection(job.options.userPassword,job.options.ownerPassword):undefined;
  const password=unlock?validPassword(job.options.password,true):'';
  const requested=op==='pdf-compress'?job.options.profile:'structural';
  if(!['structural','jpeg90','jpeg75','jpeg55'].includes(requested))return fail('unsupported');
  const goal=target?job.options.targetBytes:undefined;
  if(target&&(!Number.isSafeInteger(goal)||goal!<1||goal!>resultLimit||typeof job.options.allowLossy!=='boolean'))return fail('invalid-target');
  const allowImages=target?job.options.allowLossy:requested!=='structural';
  const input='/job/input.pdf', output='/job/output.pdf';
  const stem=safeArtifactName(file.name.replace(/\.pdf$/i,'')).slice(0,120);
  let lines:string[]=[], chars=0, capture=true;
  const print=(line:string)=>{if(!capture)return;chars+=line.length+1;if(chars>128*MiB)return fail('result-limit');lines.push(line);};
  progress({stage:'engine',completed:0,total:null});
  let q:Qpdf;
  try {q=await factory({noInitialRun:true,thisProgram:'qpdf',print,printErr:print,locateFile:()=>wasmUrl});}catch(e){if(e instanceof DocumentError)throw e;return fail('engine-unavailable');}
  function cli(args:string[],collect=true){
    lines=[];chars=0;capture=collect;let rc:number;
    try{rc=q.callMain(args);}catch(e){const status=(e as {status?:number})?.status;if(!Number.isInteger(status))throw e;rc=status!;}
    const text=lines.join('\n');lines=[];chars=0;return {rc,text};
  }
  function checked(args:string[],inputCheck=false,collect=true){
    const result=cli(args,collect);
    if(result.rc===3)return fail(inputCheck?'recovery-required':'verification-failed');
    if(result.rc!==0)return fail(inputCheck?(/invalid password|password required/i.test(result.text)?'password-required':'invalid-pdf'):'verification-failed');
    return result.text;
  }
  function json(args:string[],inputCheck=false):Dict{
    const raw=checked(args,inputCheck);
    try{const parsed=JSON.parse(raw.slice(raw.indexOf('{'),raw.lastIndexOf('}')+1));if(parsed.version!==2)return fail(inputCheck?'invalid-pdf':'verification-failed');return parsed;}catch(e){if(e instanceof DocumentError)throw e;return fail(inputCheck?'invalid-pdf':'verification-failed');}
  }
  function probe(path:string,pw:string,inputCheck:boolean):Probe{
    const raw=json(['--password='+pw,'--json','--json-key=pages','--json-key=acroform','--json-key=encrypt','--json-key=qpdf','--decode-level=none',path],inputCheck);
    const objects=dict(arr(raw.qpdf)[1]),pages=arr(raw.pages),encrypt=dict(raw.encrypt),fields=arr(dict(raw.acroform).fields);
    if(!pages.length||pages.length>documentLimits.pages)return fail('page-limit');
    const objectCount=Object.keys(objects).length;
    if(!objectCount||objectCount>500_000)return fail('unsafe-structure');
    let signed=fields.some(f=>dict(f).fieldtype==='/Sig'),complex=false;
    function examine(v:Json|undefined,depth=0){
      if(depth>64)return fail('unsafe-structure');if(Array.isArray(v)){for(const x of v)examine(x,depth+1);return;}
      if(v===null||typeof v!=='object')return;
      if(v['/Type']==='/Sig'||v['/Type']==='/DocTimeStamp'||v['/FT']==='/Sig'||'/ByteRange' in v||'/DocMDP' in v||'/UR3' in v)signed=true;
      if((protect||unlock)&&('/EmbeddedFiles' in v||'/AF' in v))complex=true;
      if(['/XFA','/Collection','/OCProperties','/NeedsRendering','/JS','/JavaScript','/RichMedia','/3D','/FileAttachment'].some(k=>k in v)||v['/S']==='/Launch'||['/Launch','/RichMedia','/Movie','/Sound','/FileAttachment','/3D'].includes(String(v['/Subtype']??v['/S'])))complex=true;
      for(const x of Object.values(v))examine(x,depth+1);
    }
    for(const obj of Object.values(objects))examine(obj);
    if(signed)return fail('signed-pdf');if(complex)return fail('unsafe-structure');
    checked(['--password='+pw,'--check',path],inputCheck);
    return {file:path,password:pw,objects,pages,encrypt,fields};
  }
  // Object-number-independent reachable graph, including pages, annotations, outlines, forms,
  // fonts and content streams. Generalized filters are decoded by QPDF, so structural
  // recompression is compared by decoded bytes, not compressed representation.
  // Cycles are represented by deterministic traversal IDs; non-reachable objects may disappear.
  const compressionReaders=new WeakMap<Probe,ReturnType<typeof compressionStreams>>();
  let verifiedStreams=0;
  function streamReader(doc:Probe,phase:'verify'|'process'='verify'){
    let reader=compressionReaders.get(doc);
    if(!reader){
      let last=0;
      reader=compressionStreams(q,doc.objects,doc.file,args=>json(['--password='+doc.password,...args]),sha,n=>{
        if(phase==='verify')progress({stage:'verify',completed:verifiedStreams+=n-last,total:null});
        last=n;
      });
      compressionReaders.set(doc,reader);
    }
    return reader;
  }
  async function snapshot(doc:Probe,security:boolean,select?:(ref:string,position:number)=>Replacement|undefined,verifyPatch=false){
    const visited=new Map<string,number>();
    const trailer=dict(dict(doc.objects.trailer).value);
    if(!trailer['/Root'])return fail('verification-failed');
    const reader=streamReader(doc);
    await reader.prefetch([trailer['/Root'],trailer['/Info']??null]);
    async function walk(v:Json|undefined,depth=0):Promise<string>{
      if(depth>96)return fail('unsafe-structure');
      if(typeof v==='string'&&refPattern.test(v)){
        if(visited.has(v))return '@'+visited.get(v);
        if(visited.size>=10000)return fail('unsafe-structure');
        const index=visited.size;visited.set(v,index);
        const obj=dict(doc.objects['obj:'+v]);if(!Object.keys(obj).length)return fail('verification-failed');
        if(obj.stream){
          const replacement=select?.(v,index);
          const sd={...dict(dict(obj.stream).dict)};
          if(replacement&&sd['/Subtype']!=='/Image')return fail('verification-failed');
          if(replacement&&!verifyPatch){
            const properties=imageProperties(sd);
            await reader.prefetch([properties]);
            return '@'+index+':image:'+await walk(properties,depth+1);
          }
          const entry=reader.get(v), decoded={...entry.dict};
          if(replacement){
            if(decoded['/Filter']!=='/DCTDecode'||decoded['/Width']!==replacement.width||decoded['/Height']!==replacement.height||
              decoded['/BitsPerComponent']!==8||'/DecodeParms' in decoded||entry.digest!==replacement.digest)return fail('verification-failed');
            const properties=imageProperties(sd);
            await reader.prefetch([properties]);
            return '@'+index+':image:'+await walk(properties,depth+1);
          }
          delete decoded['/Length'];
          await reader.prefetch([decoded]);
          return '@'+index+':stream:'+entry.digest+':'+await walk(decoded,depth+1);
        }
        return '@'+index+':'+await walk(obj.value,depth+1);
      }
      if(Array.isArray(v)){const parts:string[]=[];for(const x of v)parts.push(await walk(x,depth+1));return '['+parts.join(',')+']';}
      if(v&&typeof v==='object'){
        const parts:string[]=[];for(const k of Object.keys(v).sort()){
          // QPDF can add the AES extension/version declaration to the Catalog. Only these
          // declaration keys are excluded during encryption/decryption, not page objects.
          if(security&&v['/Type']==='/Catalog'&&k==='/Extensions') {
            const extensions={...dict(v[k])},adbe=dict(extensions['/ADBE']);
            if(adbe['/BaseVersion']==='/1.7'&&adbe['/ExtensionLevel']===8&&Object.keys(adbe).length===2)delete extensions['/ADBE'];
            if(!Object.keys(extensions).length)continue;
            parts.push(JSON.stringify(k)+':'+await walk(extensions,depth+1));continue;
          }
          parts.push(JSON.stringify(k)+':'+await walk(v[k],depth+1));
        }return '{'+parts.join(',')+'}';
      }
      return JSON.stringify(v??null);
    }
    return sha(await walk(trailer['/Root'])+'\n'+await walk(trailer['/Info']));
  }
  function imageProperties(image:Dict) {
    for(const key of ['/Length','/Width','/Height','/Filter','/DecodeParms','/BitsPerComponent'])delete image[key];
    return image;
  }
  async function verifyPatch(doc:Probe,after:Probe,replacements:Map<string,Replacement>){
    const positions=new Map<number,Replacement>();
    const before=await snapshot(doc,false,(ref,index)=>{
      const replacement=replacements.get(ref);
      if(replacement)positions.set(index,replacement);
      return replacement;
    });
    const actual=await snapshot(after,false,(_,index)=>positions.get(index),true);
    if(actual!==before||!positions.size)return fail('verification-failed');
  }
  q.FS.mkdir('/job');
  try{
    progress({stage:'read',completed:0,total:1});q.FS.writeFile(input,new Uint8Array(await file.arrayBuffer()));
    const doc=probe(input,password,true);
    if(unlock&&doc.encrypt.encrypted!==true)return fail('not-encrypted');
    if(!unlock&&doc.encrypt.encrypted!==false)return fail('password-required');
    const fullVerification=useFullPdfVerification(file.size,doc.pages.length);
    const alreadyFits=target&&file.size<=goal!&&file.size<=resultLimit;
    const candidates=allowImages&&!alreadyFits?imageCandidates(doc.objects):undefined;
    const reasons:string[]=[];
    if(!fullVerification&&!candidates?.images.some(image=>image.iccProfile))doc.objects={};
    if(protect||unlock){
      progress({stage:'verify',completed:0,total:null});const before=fullVerification?await snapshot(doc,true):undefined;
      progress({stage:'process',completed:0,total:1});
      checked(protect?[input,'--stream-data=preserve','--password-mode=unicode','--encrypt','--user-password='+passwords!.user,'--owner-password='+passwords!.owner,'--bits=256','--',output]:['--password='+password,input,'--stream-data=preserve','--decrypt',output]);
      const size=q.FS.stat(output).size;if(size<5||size>resultLimit)return fail('result-limit');
      progress({stage:'verify',completed:0,total:1});
      const after=probe(output,protect?passwords!.user:'',false);
      if(after.pages.length!==doc.pages.length)return fail('verification-failed');
      if(protect){
        const params=dict(after.encrypt.parameters);
        if(after.encrypt.encrypted!==true||after.encrypt.userpasswordmatched!==true||after.encrypt.ownerpasswordmatched===true||params.bits!==256||params.R!==6||params.method!=='AESv3')return fail('verification-failed');
        const owner=dict(json(['--password='+passwords!.owner,'--json','--json-key=encrypt',output]).encrypt);
        if(owner.ownerpasswordmatched!==true||owner.userpasswordmatched===true)return fail('verification-failed');
        for(const wrong of ['', 'invalid-'+Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('')]){
          const invalid=cli(['--password='+wrong,'--check',output]);if(invalid.rc!==2||!/invalid password/i.test(invalid.text))return fail('verification-failed');
        }
      }else if(after.encrypt.encrypted!==false)return fail('verification-failed');
      if(before&&useFullPdfVerification(size,after.pages.length)&&before!==await snapshot(after,true))return fail('verification-failed');
      progress({stage:'export',completed:1,total:1});
      return {pageCount:doc.pages.length,artifacts:[{name:`${stem}-${protect?'protected':'unlocked'}.pdf`,blob:new Blob([new Uint8Array(q.FS.readFile(output))],{type:'application/pdf'})}]};
    }
    let bestProfile:CompressionProfile='original', bestSize=file.size,bestBlob:Blob=file;
    const attempts:CompressionResult['attempts'][number][]=[];
    const done=(status:CompressionResult['status']):DocumentResult=>{
      if(bestSize<5||bestSize>resultLimit)return fail('result-limit');
      return {pageCount:doc.pages.length,artifacts:[{name:bestProfile==='original'?safeArtifactName(file.name):`${stem}-compressed.pdf`,blob:bestBlob}],compression:{originalBytes:file.size,resultBytes:bestSize,profile:bestProfile,status,targetBytes:goal,imageGuards:reasons,attempts}};
    };
    if(alreadyFits)return done('already-fits');
    progress({stage:'verify',completed:0,total:null});
    const exact=fullVerification?await snapshot(doc,false):undefined;
    const profiles: { profile: Exclude<CompressionProfile,'original'>; settings?: {quality:number;maxSide:number} }[] =
      [{profile:'structural'}];
    if(candidates?.images.length){
      const jpeg=target?(['jpeg90','jpeg75','jpeg55'] as const):[requested as keyof typeof jpegProfiles];
      for(const profile of jpeg)profiles.push({profile,settings:jpegProfiles[profile]});
      if(target)profiles.push({profile:'jpeg55',settings:{quality:0.45,maxSide:960}});
    }
    const skipped=new Set(candidates?.reasons);
    const profileSteps=(candidates?.images.length??0)+1;
    const checkedProfiles=new Map<string,boolean>();
    async function isStandardRgb(ref:string){
      const known=checkedProfiles.get(ref);
      if(known!==undefined)return known;
      const reader=streamReader(doc,'process');
      await reader.prefetch([ref]);
      const {digest,dict:profile}=reader.get(ref);
      // Windows sRGB Color Space Profile. The digest covers decoded ICC data.
      const standard=profile['/Filter']===undefined&&digest==='2b3aa1645779a9e634744faf9b01e9102b0c9b88fd6deced7934df86b949af7e';
      checkedProfiles.set(ref,standard);
      return standard;
    }
    let eligible=false;
    for(let i=0;i<profiles.length;i++){
      const {profile,settings}=profiles[i];
      progress({stage:'process',completed:i*profileSteps,total:profiles.length*profileSteps});
      let size=0,accepted=false;
      try {
        let replacements:Map<string,Replacement>|undefined;
        if(settings&&candidates){
          const result=await recompressImages(q,json,checked,input,output,structural,candidates.images,settings,
            (completed)=>progress({stage:'process',completed:i*profileSteps+completed+1,total:profiles.length*profileSteps}),isStandardRgb);
          for(const reason of result.reasons)skipped.add(reason);
          if(!result.replacements.size)continue;
          replacements=result.replacements;
          eligible=true;
        }else checked([input,...structural,output]);
        size=q.FS.stat(output).size;
        if(size>=5&&size<=resultLimit&&size<bestSize){
          progress({stage:'verify',completed:verifiedStreams,total:null});const after=probe(output,'',false);
          if(after.encrypt.encrypted!==false||after.pages.length!==doc.pages.length)return fail('verification-failed');
          if(exact){
            if(replacements)await verifyPatch(doc,after,replacements);
            else if(exact!==await snapshot(after,false))return fail('verification-failed');
          }
          bestBlob=new Blob([new Uint8Array(q.FS.readFile(output))],{type:'application/pdf'});bestSize=size;bestProfile=profile;accepted=true;
        }
      } catch(error) {
        if(!settings||!(error instanceof DocumentError))throw error;
        if(bestProfile==='original'||bestProfile==='structural')reasons.push('JPEG_VERIFICATION_FAILED');
        attempts.push({profile,size,accepted:false});
        break;
      } finally { if(q.FS.analyzePath(output).exists)q.FS.unlink(output); }
      attempts.push({profile,size,accepted});
      if(target&&bestSize<=goal!)break;
    }
    if(candidates&&!eligible&&!reasons.length&&attempts.length===1&&!(target&&bestSize<=goal!)){
      reasons.push(...(skipped.size?skipped:['NO_ELIGIBLE_XOBJECT']));
    }
    progress({stage:'export',completed:1,total:1});
    return done(target?(bestSize<=goal!?'met':'unreachable'):bestProfile==='original'?'original':'smaller');
  }finally{
    lines=[];chars=0;
    try{for(const entry of q.FS.readdir('/job'))if(entry!=='.'&&entry!=='..')q.FS.unlink('/job/'+entry);q.FS.rmdir('/job');}catch{throw new DocumentError('verification-failed');}
  }
}
