import assert from 'node:assert/strict';
import {Worker} from 'node:worker_threads';
import {readFile,mkdir,writeFile,access} from 'node:fs/promises';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {PDFDocument,PDFName} from 'pdf-lib';
import {documentLimits,documentResultLimit,MiB} from '../src/documents/contracts.ts';
import {buildZipBlob} from '../src/core/zip.ts';
const fixtures=resolve(process.env.D2_P1_FIXTURES??'qa/fixtures/d2-p1');
const expected=JSON.parse(await readFile('qa/fixtures/d2-p1/SHA256.json','utf8'));
const out=resolve(process.env.D2_ENGINE_RESULTS??'qa-results/d2-engine');await mkdir(resolve(out,'outputs'),{recursive:true});
const checks=[],oracle=[];const bytes=new Map();const ack={acknowledge:true};
const sha=b=>createHash('sha256').update(b).digest('hex');
async function fixture(name){if(!bytes.has(name)){const b=await readFile(resolve(fixtures,name));assert.equal(sha(b),expected[name],name);bytes.set(name,b);}return bytes.get(name);}
let hasScan=true;try{await access(resolve(fixtures,'scan.pdf'));}catch{hasScan=false;}
for(const name of Object.keys(expected))if(name!=='scan.pdf'||hasScan)await fixture(name);
function launch(job,{cancel=false,fault}={}){
 return new Promise((resolve,reject)=>{
  const worker=new Worker(new URL('./d2-engine-worker.mjs',import.meta.url),{workerData:{job,fault}});let settled=false;const progress=[];
  const finish=async(error,value)=>{if(settled)return;settled=true;clearTimeout(timer);await worker.terminate();error?reject(error):resolve({...value,progress,terminated:true});};
  const timer=setTimeout(()=>void finish(Error('QA worker timed out at approved limit')),documentLimits.timeoutMs);
  worker.on('error',e=>void finish(e));worker.on('exit',code=>{if(!settled)void finish(Error('Worker exited '+code));});
  worker.on('message',m=>{if(m.type==='progress'){progress.push(m.progress);if(cancel&&m.progress.stage==='verify')void finish(null,{ok:false,code:'cancelled',cancelStage:'verify'});}else if(m.type==='complete')void finish(null,m);});
 });
}
async function job(operation,names,options,extra={}){return launch({id:'qa',operation,files:await Promise.all(names.map(async name=>({name,bytes:await fixture(name)}))),options},extra);}
async function record(name,fn){try{const result=await fn();checks.push({name,status:'PASS',...result});console.log('PASS',name,result?.metrics?JSON.stringify(result.metrics):'');}catch(e){checks.push({name,status:'FAIL',error:String(e.stack??e)});console.error('FAIL',name,e.message);}}
function metrics(r){assert(r.terminated);assert(r.metrics?.clean);assert.equal(r.metrics?.networkCalls,0);return {metrics:r.metrics,progress:r.progress.map(p=>p.stage)};}
async function success(name,operation,names,options,groups,rotations){await record(name,async()=>{
 const r=await job(operation,names,options);assert(r.ok,`${r.code} ${r.errorText}`);assert.equal(r.pageCount,groups.reduce((n,g)=>n+g.length,0));assert.equal(r.artifacts.length,groups.length);
 for(let i=0;i<groups.length;i++){
  const artifact=r.artifacts[i];const data=Buffer.from(artifact.bytes);assert.equal(data.subarray(0,5).toString(),'%PDF-');assert.equal(artifact.type,'application/pdf');
  const filename=name+'-'+(i+1)+'.pdf';await writeFile(resolve(out,'outputs',filename),data);
  oracle.push({output:'outputs/'+filename,expected:groups[i].map((x,j)=>({source:x[0],page:x[1],delta:rotations?.[i]?.[j]??0})),sha256:sha(data)});
 }
 return {...metrics(r),pageCount:r.pageCount,artifacts:r.artifacts.map(a=>({name:a.name,size:a.bytes.byteLength,sha256:sha(Buffer.from(a.bytes))}))};
});}
const p=(name,...indices)=>indices.map(n=>[name,n]);const all=(name,count)=>p(name,...Array.from({length:count},(_,i)=>i+1));
await record('info-rich',async()=>{const r=await job('pdf-info',['rich.pdf'],{});assert(r.ok);assert.equal(r.pageCount,3);assert.deepEqual(r.documents[0].pages.map(p=>p.rotation),[0,90,0]);assert.equal(r.artifacts.length,0);return {...metrics(r),documents:r.documents};});
await success('merge-small-rich','pdf-merge',['small.pdf','rich.pdf'],ack,[[...all('small.pdf',1),...all('rich.pdf',3)]]);
await success('merge-rich-small','pdf-merge',['rich.pdf','small.pdf'],ack,[[...all('rich.pdf',3),...all('small.pdf',1)]]);
await record('merge and merge preflight accept catalog attachments',async()=>{
 const pdf=await PDFDocument.load(await readFile('qa/fixtures/d3/attachment.pdf'));
 const names=pdf.catalog.lookup(PDFName.of('Names')).lookup(PDFName.of('EmbeddedFiles')).lookup(PDFName.of('Names'));
 const fileSpec=pdf.context.register(names.get(1));
 names.set(1,fileSpec);
 pdf.catalog.set(PDFName.of('AF'),pdf.context.obj([fileSpec]));
 const attached={name:'attachment.pdf',bytes:await pdf.save()};
 const second={name:'small.pdf',bytes:await fixture('small.pdf')};
 const info=await launch({id:'qa',operation:'pdf-info',files:[attached,second],options:{forOperation:'pdf-merge'}});
 assert(info.ok,info.errorText??info.code);assert.equal(info.pageCount,2);metrics(info);
 for(const files of [[attached,second],[second,attached]]){
   const result=await launch({id:'qa',operation:'pdf-merge',files,options:ack});
   assert(result.ok,result.errorText??result.code);assert.equal(result.pageCount,2);assert.equal(result.artifacts.length,1);metrics(result);
 }
});
await success('merge-eight','pdf-merge',Array(8).fill('small.pdf'),ack,[Array(8).fill(['small.pdf',1])]);
await success('merge-over-100-pages','pdf-merge',['pages.pdf','small.pdf'],ack,[[...all('pages.pdf',100),...all('small.pdf',1)]]);
await success('merge-50-files','pdf-merge',Array(documentLimits.files).fill('small.pdf'),ack,[Array(documentLimits.files).fill(['small.pdf',1])]);
await success('split-extract-order','pdf-split',['rich.pdf'],{...ack,mode:'extract',ranges:'3, 1'},[p('rich.pdf',3,1)]);
await success('split-all','pdf-split',['rich.pdf'],{...ack,mode:'pages',ranges:''},[p('rich.pdf',1),p('rich.pdf',2),p('rich.pdf',3)]);
await success('split-ranges','pdf-split',['rich.pdf'],{...ack,mode:'ranges',ranges:'1–2, 3'},[p('rich.pdf',1,2),p('rich.pdf',3)]);
await success('split-selected','pdf-split',['rich.pdf'],{...ack,mode:'pages',ranges:'3, 1'},[p('rich.pdf',3),p('rich.pdf',1)]);
await success('split-boundary','pdf-split',['pages.pdf'],{...ack,mode:'extract',ranges:'1–3, 5, 8–10, 100'},[p('pages.pdf',1,2,3,5,8,9,10,100)]);
await success('split-100-pages','pdf-split',['pages.pdf'],{...ack,mode:'pages',ranges:''},all('pages.pdf',100).map(x=>[x]));
await success('rotate-relative-90','pdf-rotate',['rich.pdf'],{...ack,pages:[2],degrees:90},[all('rich.pdf',3)],[[0,90,0]]);
await success('rotate-all-180','pdf-rotate',['rich.pdf'],{...ack,pages:[1,2,3],degrees:180},[all('rich.pdf',3)],[[180,180,180]]);
await success('rotate-selected-270','pdf-rotate',['rich.pdf'],{...ack,pages:[1,3],degrees:270},[all('rich.pdf',3)],[[270,0,270]]);
await success('rotate-100-pages','pdf-rotate',['pages.pdf'],{...ack,pages:Array.from({length:100},(_,i)=>i+1),degrees:90},[all('pages.pdf',100)],[Array(100).fill(90)]);
if(hasScan){await success('merge-scan','pdf-merge',['small.pdf','scan.pdf'],ack,[[...all('small.pdf',1),...all('scan.pdf',12)]]);await success('rotate-scan','pdf-rotate',['scan.pdf'],{...ack,pages:[1,12],degrees:270},[all('scan.pdf',12)],[[270,...Array(10).fill(0),270]]);}else checks.push({name:'scan tests',status:'NOT RUN',reason:'Set D2_P1_FIXTURES to accepted P1 fixture directory'});
for(const operation of ['pdf-merge','pdf-split','pdf-rotate']){
 const opts=operation==='pdf-merge'?ack:operation==='pdf-split'?{...ack,mode:'extract',ranges:'1'}:{...ack,pages:[1],degrees:90};
 for(const [file,code] of [['signed.pdf','signed-pdf'],['input-encrypted.pdf','password-required'],['recoverable.pdf','recovery-required'],['damaged.pdf','invalid-pdf']])await record(operation+' rejects '+file,async()=>{const r=await job(operation,operation==='pdf-merge'?[file,'small.pdf']:[file],opts);assert.equal(r.code,code,JSON.stringify(r));assert.equal(r.artifacts.length,0);return metrics(r);});
}
for(const range of ['0','1-4','2-1','1,1','a',''])await record('split rejects '+JSON.stringify(range),async()=>{const r=await job('pdf-split',['rich.pdf'],{...ack,mode:'extract',ranges:range});assert.equal(r.code,'invalid-range');return metrics(r);});
for(const [name,op,files,opts,code] of [
 ['merge single','pdf-merge',['small.pdf'],ack,'input-limit'],['too many files','pdf-merge',Array(documentLimits.files+1).fill('small.pdf'),ack,'input-limit'],['aggregate pages limit','pdf-merge',Array(Math.floor(documentLimits.pages/100)+1).fill('pages.pdf'),ack,'page-limit'],['signature in second input','pdf-merge',['small.pdf','signed.pdf'],ack,'signed-pdf'],['unsupported signature','pdf-info',['unsupported.bin'],{},'invalid-pdf'],['requires acknowledgment','pdf-merge',['small.pdf','rich.pdf'],{acknowledge:false},'acknowledgement-required'],['invalid angle','pdf-rotate',['rich.pdf'],{...ack,pages:[1],degrees:45},'invalid-range'],['duplicate selection','pdf-rotate',['rich.pdf'],{...ack,pages:[1,1],degrees:90},'invalid-range']
])await record(name,async()=>{const r=await job(op,files,opts);assert.equal(r.code,code);assert.equal(r.artifacts.length,0);return metrics(r);});
await record('document page limit',async()=>{
 const pdf=await PDFDocument.create();for(let i=0;i<=documentLimits.pages;i++)pdf.addPage();
 const r=await launch({id:'qa',operation:'pdf-rotate',files:[{name:'over-limit.pdf',bytes:await pdf.save()}],options:{...ack,pages:[1],degrees:90}});
 assert.equal(r.code,'page-limit');assert.equal(r.artifacts.length,0);return metrics(r);
});
await record('tagged PDF can be merged, split and organized',async()=>{
 const pdf=await PDFDocument.create();pdf.addPage([200,300]);
 pdf.catalog.set(PDFName.of('StructTreeRoot'),pdf.context.register(pdf.context.obj({Type:'StructTreeRoot',K:[]})));
 pdf.catalog.set(PDFName.of('MarkInfo'),pdf.context.obj({Marked:true}));
 const tagged={name:'tagged.pdf',bytes:await pdf.save()};
 const second={name:'small.pdf',bytes:await fixture('small.pdf')};
 for(const [operation,files,options,pages] of [
   ['pdf-merge',[tagged,second],ack,2],
   ['pdf-split',[tagged],{...ack,mode:'extract',ranges:'1'},1],
   ['pdf-organize',[tagged],{...ack,pages:[{source:1,rotation:90}]},1],
 ]){
   const r=await launch({id:'qa',operation,files,options});
   assert(r.ok,r.errorText??r.code);assert.equal(r.pageCount,pages);assert.equal(r.artifacts.length,1);metrics(r);
 }
 for(const key of ['JS','JavaScript','XFA','Launch']){
   const name=PDFName.of(key==='Launch'?'OpenAction':key);
   pdf.catalog.set(name,key==='Launch'?pdf.context.obj({S:'Launch',Subtype:'URI'}):pdf.context.obj([]));
   const r=await launch({id:'qa',operation:'pdf-split',files:[{...tagged,bytes:await pdf.save()}],options:{...ack,mode:'extract',ranges:'1'}});
   assert.equal(r.code,'unsafe-structure');assert.equal(r.artifacts.length,0);
   pdf.catalog.delete(name);
 }
});
await record('fast verification rejects a valid page of the wrong geometry',async()=>{
 const r=await job('pdf-split',['pages.pdf'],{...ack,mode:'extract',ranges:'1'},{fault:await fixture('small.pdf')});
 assert.equal(r.code,'verification-failed');assert.equal(r.artifacts.length,0);return metrics(r);
});
await record('valid-but-wrong output rejected (fault injection, real QPDF)',async()=>{const r=await job('pdf-split',['rich.pdf'],{...ack,mode:'extract',ranges:'1'},{fault:await fixture('small.pdf')});assert.equal(r.code,'verification-failed');assert.equal(r.artifacts.length,0);return metrics(r);});
await record('reject changed stream bytes in an otherwise valid rotated PDF',async()=>{
 const marker='content-verification-marker-A';
 const stream='q Q\n% '+marker+'\n';
 const objects=[
  '<< /Type /Catalog /Pages 2 0 R >>',
  '<< /Type /Pages /Count 1 /Kids [3 0 R] >>',
  '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << >> /Contents 4 0 R >>',
  '<< /Length '+stream.length+' >>\nstream\n'+stream+'endstream',
 ];
 let pdf='%PDF-1.7\n';const offsets=[];
 for(const [i,object] of objects.entries()){
  offsets.push(pdf.length);pdf+=(i+1)+' 0 obj\n'+object+'\nendobj\n';
 }
 const xref=pdf.length;
 pdf+='xref\n0 5\n0000000000 65535 f \n'+offsets.map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('')+
  'trailer\n<< /Size 5 /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n';
 const file=(bytes)=>({name:'stream.pdf',bytes});
 const request={id:'stream',operation:'pdf-rotate',files:[file(Buffer.from(pdf))],options:{...ack,pages:[1],degrees:90}};
 const baseline=await launch(request);assert(baseline.ok,baseline.errorText);
 const changed=Buffer.from(baseline.artifacts[0].bytes);
 const at=changed.indexOf(marker);
 assert.ok(at>=0);
 changed[at+marker.length-1]='B'.charCodeAt(0);
 const info=await launch({id:'stream-info',operation:'pdf-info',files:[file(changed)],options:{}});
 assert(info.ok,info.errorText);
 assert.equal(info.documents[0].pages[0].rotation,90);
 const rejected=await launch(request,{fault:changed});
 assert.equal(rejected.code,'verification-failed');
 assert.equal(rejected.artifacts.length,0);
 return metrics(rejected);
});
await record('cancel live Node worker during verification and retry',async()=>{const r=await job('pdf-split',['pages.pdf'],{...ack,mode:'pages',ranges:''},{cancel:true});assert.equal(r.code,'cancelled');assert(r.terminated);const retry=await job('pdf-split',['rich.pdf'],{...ack,mode:'extract',ranges:'1'});assert(retry.ok);return {cancelStage:r.cancelStage,retry:metrics(retry)};});
await record('real split outputs in shared STORE ZIP',async()=>{const r=await job('pdf-split',['rich.pdf'],{...ack,mode:'pages',ranges:''});assert(r.ok);const zip=await buildZipBlob(r.artifacts.map(a=>({name:a.name,blob:new Blob([a.bytes])})));const data=Buffer.from(await zip.arrayBuffer());assert.equal(data.readUInt32LE(0),0x04034b50);await writeFile(resolve(out,'outputs','split.zip'),data);return {...metrics(r),zipBytes:data.length};});
await record('split ZIP uses the operation limit',async()=>{
 const chunk=new Blob([new Uint8Array(MiB)]);
 const entries=[{name:'part-1.pdf',blob:new Blob(Array(65).fill(chunk))},{name:'part-2.pdf',blob:new Blob(Array(64).fill(chunk))}];
 await assert.rejects(buildZipBlob(entries),/128 MiB limit/);
 const zip=await buildZipBlob(entries,undefined,documentResultLimit('pdf-split'));
 assert(zip.size>129*MiB);
});
await writeFile(resolve(out,'oracle.json'),JSON.stringify({fixtures,outputs:oracle},null,2));await writeFile(resolve(out,'results.json'),JSON.stringify({runtime:process.version,checks},null,2));
console.log(`D2 real QPDF WASM / Node worker: ${checks.filter(x=>x.status==='PASS').length} PASS, ${checks.filter(x=>x.status==='FAIL').length} FAIL, ${checks.filter(x=>x.status==='NOT RUN').length} NOT RUN`);if(checks.some(x=>x.status==='FAIL'))process.exitCode=1;
