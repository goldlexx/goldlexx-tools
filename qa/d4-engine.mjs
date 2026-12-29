// Real approved QPDF WASM on fresh Node worker threads; no browser claims.
import assert from 'node:assert/strict';
import {Worker} from 'node:worker_threads';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {PDFDocument,PDFName} from 'pdf-lib';
import {documentLimits,documentResultLimit,documentTimeout,MiB} from '../src/documents/contracts.ts';
const out=resolve(process.env.D4_ENGINE_RESULTS??'qa-results/d4-engine');await mkdir(resolve(out,'outputs'),{recursive:true});
const corpus=JSON.parse(await readFile('qa/fixtures/d4/corpus.json','utf8'));const checks=[],outputs=[];
const sha=b=>createHash('sha256').update(b).digest('hex');const get=async f=>Buffer.isBuffer(f)?f:readFile(corpus[f]??f);
const user='Привет 😀 пароль',owner='Owner-отдельный-🔐';
async function launch(f,operation,options,extra={}){const bytes=await get(f);return new Promise((resolve,reject)=>{
 const worker=new Worker(new URL('./d4-engine-worker.mjs',import.meta.url),{workerData:{job:{operation,id:'1',files:[{name:typeof f==='string'?f.split('/').at(-1):'fixture.pdf',bytes}],options},fault:extra.fault,faultJpegOnly:extra.faultJpegOnly}});
 let settled=false;const finish=async(e,r)=>{if(settled)return;settled=true;clearTimeout(timer);await worker.terminate();e?reject(e):resolve(r);};const timer=setTimeout(()=>void finish(Error('timeout')),documentTimeout(operation));
 worker.on('error',e=>void finish(e));worker.on('exit',c=>{if(!settled)void finish(Error('worker exited '+c));});worker.on('message',m=>{if(extra.cancel&&m.type==='progress'&&m.progress.stage==='engine')void finish(null,{cancelled:true});else if(m.type==='complete')void finish(null,m);});});}
async function record(name,fn){try{const evidence=await fn();checks.push({name,status:'PASS',evidence});console.log('PASS',name);}catch(e){checks.push({name,status:'FAIL',error:String(e.stack??e)});console.error('FAIL',name,e.message);}}
function good(r){assert(r.ok,r.errorText??r.code);assert.equal(r.artifacts.length,1);assert.equal(r.metrics.clean,true);assert.equal(r.metrics.networkCalls,0);return Buffer.from(r.artifacts[0].bytes);}
async function save(name,r,source,sourcePassword='',outputPassword=''){const bytes=good(r),file=`outputs/${name}.pdf`;await writeFile(resolve(out,file),bytes);outputs.push({file,source:typeof source==='string'?(corpus[source]??source):null,sourcePassword,outputPassword,profile:r.compression?.profile??'security',sha256:sha(bytes)});return bytes;}
let protectedPdf,protectedAgain,exactPdf;
await record('AES-256 R6 Cyrillic emoji and rich structure',async()=>{const r=await launch('rich.pdf','pdf-protect',{userPassword:user,ownerPassword:owner});protectedPdf=await save('protected-rich',r,'rich.pdf','',user);assert(protectedPdf.length>0);return r.metrics;});
await record('same input and passwords produce randomized distinct ciphertext',async()=>{const r=await launch('rich.pdf','pdf-protect',{userPassword:user,ownerPassword:owner});protectedAgain=await save('protected-again',r,'rich.pdf','',user);assert.notEqual(sha(protectedPdf),sha(protectedAgain));return r.metrics;});
await record('127 bytes accepted without truncation',async()=>{const exact='я'.repeat(63)+'x';const r=await launch('small.pdf','pdf-protect',{userPassword:exact,ownerPassword:owner});exactPdf=await save('protected-127',r,'small.pdf','',exact);return r.metrics;});
for(const [name,options] of [['128 bytes',{userPassword:'я'.repeat(64),ownerPassword:owner}],['empty user',{userPassword:'',ownerPassword:owner}],['same owner',{userPassword:user,ownerPassword:user}],['null char',{userPassword:'a\0b',ownerPassword:owner}],['lone surrogate',{userPassword:'\ud800',ownerPassword:owner}]])await record('reject '+name,async()=>{const r=await launch('small.pdf','pdf-protect',options);assert.equal(r.code,'password-invalid');assert.equal(r.artifacts.length,0);return r.metrics;});
for(const [name,password] of [['user',user],['owner',owner]])await record('decrypt with '+name+' password',async()=>{const r=await launch(protectedPdf,'pdf-unlock',{password});await save('unlocked-'+name,r,'rich.pdf');return r.metrics;});
await record('external P1 encrypted document',async()=>{const r=await launch('input-encrypted.pdf','pdf-unlock',{password:'p0-style-test'});await save('unlocked-external',r,'input-encrypted.pdf','p0-style-test');return r.metrics;});
await record('wrong and missing password',async()=>{for(const password of ['wrong','']){const r=await launch(protectedPdf,'pdf-unlock',{password});assert.equal(r.code,'password-required');assert.equal(r.artifacts.length,0);assert(r.metrics.clean);} });
await record('127-byte password is not silently truncated to 126',async()=>{const r=await launch(exactPdf,'pdf-unlock',{password:'я'.repeat(63)});assert.equal(r.code,'password-required');});
await record('not encrypted',async()=>{const r=await launch('small.pdf','pdf-unlock',{password:'known'});assert.equal(r.code,'not-encrypted');});
const tooManyPages=await PDFDocument.create();for(let i=0;i<=documentLimits.pages;i++)tooManyPages.addPage();
const overPageLimit=Buffer.from(await tooManyPages.save());
for(const op of ['pdf-protect','pdf-compress','pdf-compress-target'])for(const [f,code] of [['signed.pdf','signed-pdf'],['input-encrypted.pdf','password-required'],['damaged.pdf','invalid-pdf'],['recoverable.pdf','recovery-required'],[overPageLimit,'page-limit']])await record(op+' rejects '+(typeof f==='string'?f:'over page limit'),async()=>{const options=op==='pdf-protect'?{userPassword:user,ownerPassword:owner}:op==='pdf-compress'?{profile:'structural'}:{targetBytes:1,allowLossy:true};const r=await launch(f,op,options);assert.equal(r.code,code,r.errorText);assert.equal(r.artifacts.length,0);assert(r.metrics.clean);return r.metrics;});
await record('complex attachment rejected',async()=>{const r=await launch('qa/fixtures/d3/attachment.pdf','pdf-compress',{profile:'jpeg55'});assert.equal(r.code,'unsafe-structure');});
const negatives=new Set(['signed.pdf','input-encrypted.pdf','damaged.pdf','recoverable.pdf']);
for(const f of Object.keys(corpus).filter(f=>!negatives.has(f))){
 await record('structural '+f,async()=>{const r=await launch(f,'pdf-compress',{profile:'structural'}),b=await save('structural-'+f.replace('.pdf',''),r,f);assert(b.length<=(await get(f)).length);assert(['original','structural'].includes(r.compression.profile));if(r.compression.profile==='original')assert.equal(sha(b),sha(await get(f)));return {...r.compression,metrics:r.metrics};});
}
const guarded={'alpha.pdf':'MASK_OR_IMAGE_ATTRIBUTES','color-mask.pdf':'MASK_OR_IMAGE_ATTRIBUTES','photo-cmyk.pdf':'COLORSPACE','photo-icc.pdf':'COLORSPACE','icc.pdf':'COLORSPACE','jpeg-embedded-icc.pdf':'JPEG_EMBEDDED_ICC','jpx.pdf':'FILTER','inline.pdf':'NO_ELIGIBLE_XOBJECT'};
for(const [f,reason] of Object.entries(guarded))await record('JPEG guard '+f,async()=>{const r=await launch(f,'pdf-compress',{profile:'jpeg55'});await save('guard-'+f.replace('.pdf',''),r,f);assert(r.compression.imageGuards.includes(reason),JSON.stringify(r.compression));assert(['original','structural'].includes(r.compression.profile));assert.equal(r.compression.attempts.length,1);return r.compression;});
const sizes={};for(const profile of ['jpeg90','jpeg75','jpeg55'])await record('actual '+profile,async()=>{const r=await launch('photo-flate.pdf','pdf-compress',{profile});const b=await save(profile,r,'photo-flate.pdf');assert.equal(r.compression.profile,profile);sizes[profile]=b.length;return r.compression;});
await record('QPDF fallback recompresses a shared image',async()=>{
 const r=await launch('shared.pdf','pdf-compress',{profile:'jpeg55'});
 assert(good(r).length<692968/2);assert.equal(r.compression.profile,'jpeg55');
 assert.deepEqual(r.compression.imageGuards,[]);return r.compression;
});
await record('target exactly original returns original byte-for-byte',async()=>{const b=await get('photo-flate.pdf'),r=await launch('photo-flate.pdf','pdf-compress-target',{targetBytes:b.length,allowLossy:true});assert.equal(sha(good(r)),sha(b));assert.equal(r.compression.status,'already-fits');assert.equal(r.compression.attempts.length,0);return r.compression;});
for(const [name,targetBytes,expected] of [['90-boundary',()=>sizes.jpeg90,'jpeg90'],['90-minus-one',()=>sizes.jpeg90-1,'jpeg75'],['75-minus-one',()=>sizes.jpeg75-1,'jpeg55'],['55-minus-one',()=>sizes.jpeg55-1,'jpeg55'],['impossible',()=>1,'jpeg55']])await record('target '+name,async()=>{const goal=targetBytes(),r=await launch('photo-flate.pdf','pdf-compress-target',{targetBytes:goal,allowLossy:true});const bytes=await save('target-'+name,r,'photo-flate.pdf');assert.equal(r.compression.profile,expected);assert.equal(r.compression.status,goal>=bytes.length?'met':'unreachable');assert.equal(bytes.length,r.compression.resultBytes);if(name==='55-minus-one'||name==='impossible'){assert(bytes.length<sizes.jpeg55);assert.equal(r.compression.attempts.filter(a=>a.profile==='jpeg55').length,2);}else assert(bytes.length<=goal);return r.compression;});
await record('target unreachable without permission for losses',async()=>{const r=await launch('photo-flate.pdf','pdf-compress-target',{targetBytes:1,allowLossy:false});good(r);assert.equal(r.compression.status,'unreachable');assert.equal(r.compression.profile,'structural');assert.equal(r.compression.attempts.length,1);return r.compression;});
await record('target guarded falls back without pretending to meet goal',async()=>{const r=await launch('alpha.pdf','pdf-compress-target',{targetBytes:1,allowLossy:true});good(r);assert.equal(r.compression.status,'unreachable');assert.equal(r.compression.attempts.length,1);return r.compression;});
await record('reject invalid target',async()=>{for(const goal of [0,1.1,documentResultLimit('pdf-compress-target')+1])assert.equal((await launch('small.pdf','pdf-compress-target',{targetBytes:goal,allowLossy:false})).code,'invalid-target');});
async function largePdf(mib){
 const pdf=await PDFDocument.create(),page=pdf.addPage([200,300]);
 const contents=pdf.context.register(pdf.context.stream(Buffer.alloc(mib*MiB,32)));
 page.node.set(PDFName.of('Contents'),contents);
 return Buffer.from(await pdf.save());
}
await record('structural compression and target accept a 53 MiB stream',async()=>{
 const large=await largePdf(53);
 const measurements=[];
 for(const [operation,options] of [['pdf-compress',{profile:'structural'}],['pdf-compress-target',{targetBytes:MiB,allowLossy:false}]]){
   const r=await launch(large,operation,options);assert(good(r).length<MiB);assert.equal(r.pageCount,1);assert.equal(r.compression.profile,'structural');measurements.push(r.compression.resultBytes);
 }
 const wrong=await launch(large,'pdf-compress',{profile:'structural'},{fault:await get('rich.pdf')});
 assert.equal(wrong.code,'verification-failed');assert.equal(wrong.artifacts.length,0);
 return {originalBytes:large.length,compressedBytes:measurements};
});
await record('protect and unlock a 19 MiB stream with password validation',async()=>{
 const large=await largePdf(19);
 const protectedBytes=good(await launch(large,'pdf-protect',{userPassword:user,ownerPassword:owner}));
 const wrong=await launch(protectedBytes,'pdf-unlock',{password:'wrong'});
 assert.equal(wrong.code,'password-required');
 const unlocked=await launch(protectedBytes,'pdf-unlock',{password:owner});
 assert(good(unlocked).length>19*MiB);assert.equal(unlocked.pageCount,1);
});
await record('injected wrong candidate cannot replace original content',async()=>{const r=await launch('rich.pdf','pdf-compress',{profile:'structural'},{fault:await get('small.pdf')});assert.equal(r.code,'verification-failed');assert.equal(r.artifacts.length,0);});
await record('injected JPEG verification failure safely falls back to structural',async()=>{const r=await launch('photo-flate.pdf','pdf-compress-target',{targetBytes:10000,allowLossy:true},{fault:await get('small.pdf'),faultJpegOnly:true});good(r);assert.equal(r.compression.profile,'structural');assert.equal(r.compression.status,'unreachable');assert(r.compression.imageGuards.includes('JPEG_VERIFICATION_FAILED'));return r.compression;});
await record('cancel real worker and retry',async()=>{assert((await launch('scan.pdf','pdf-compress',{profile:'jpeg55'},{cancel:true})).cancelled);const r=await launch('small.pdf','pdf-compress',{profile:'structural'});good(r);return r.metrics;});
await writeFile(resolve(out,'results.json'),JSON.stringify({checks,outputs},null,2));const passed=checks.filter(x=>x.status==='PASS').length;console.log(`${passed}/${checks.length} real-WASM scenarios PASS`);if(passed!==checks.length)process.exitCode=1;
