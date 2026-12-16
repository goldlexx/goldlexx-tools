// Release-gate benchmark: real production UI, QPDF WASM / PDF.js / pdf-lib.
// Uses real image streams (not appended padding); each case has a fresh browser.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { mkdtemp, mkdir, writeFile, readFile, open, stat, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve, extname, sep } from 'node:path';
import { spawnSync } from 'node:child_process';
import { chromium, firefox, webkit } from 'playwright';
import { base } from '../scripts/base.mjs';
import { ensureDirectionDist } from './direction-dist.mjs';
import { documentInputMB } from '../src/documents/contracts.ts';

const MiB=1024*1024, profile=process.env.DOC_LARGE_PROFILE??'chromium';
const browserType={chromium,firefox,webkit,mobile:chromium}[profile];
assert(browserType,'Unknown browser profile');
const dist=ensureDirectionDist('documents',base),temp=await mkdtemp(resolve(tmpdir(),'doc-large-'));
const out=resolve('qa-results','document-large-'+profile),results=[];
await mkdir(out,{recursive:true});
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.wasm':'application/wasm','.woff2':'font/woff2','.txt':'text/plain; charset=utf-8','.xml':'application/xml','.json':'application/json','.png':'image/png','.svg':'image/svg+xml','.bcmap':'application/octet-stream'};
const server=createServer(async(req,res)=>{try{
 const path=new URL(req.url,'http://127.0.0.1').pathname;
 if(req.method!=='GET'||!path.startsWith(base))return res.writeHead(404).end();
 const target=resolve(dist,'./'+decodeURIComponent(path.slice(base.length))+(path.endsWith('/')?'index.html':''));
 if(!target.startsWith(dist+sep))return res.writeHead(404).end();
 res.writeHead(200,{'Content-Type':mime[extname(target)]??'application/octet-stream','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}).end(await readFile(target));
 }catch{if(!res.headersSent)res.writeHead(404);res.end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const origin='http://127.0.0.1:'+server.address().port,sel=(p,k)=>p.locator('[data-doc-'+k+']');

// Build an actual, structurally valid PDF with text and unique RGB image streams.
// Keep one MiB of headroom for PDF/xref and encryption overhead.
async function fixture(name,mb){
 const target=(mb-1)*MiB, parts=[Buffer.from('%PDF-1.7\n%\xE2\xE3\xCF\xD3\n','latin1')], offsets=[0];
 let size=parts[0].length;
 const put=b=>{if(typeof b==='string')b=Buffer.from(b);parts.push(b);size+=b.length;};
 function obj(id,dict,bytes){offsets[id]=size;put(id+' 0 obj\n'+dict+'\n');if(bytes){put('stream\n');put(bytes);put('\nendstream\n');}put('endobj\n');}
 let remaining=target, count=Math.ceil(target/(1024*1024*3));
 obj(1,'<< /Type /Catalog /Pages 2 0 R >>');
 obj(2,'<< /Type /Pages /Count '+count+' /Kids ['+Array.from({length:count},(_,i)=>(4+i*3)+' 0 R').join(' ')+'] >>');
 obj(3,'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
 for(let i=0;i<count;i++){
  const id=4+i*3,w=1024,h=Math.max(1,Math.min(1024,Math.floor(remaining/(3*w)))),len=w*h*3;
  const pixels=randomBytes(len);remaining-=len;
  obj(id,'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> /XObject << /Im '+(id+1)+' 0 R >> >> /Contents '+(id+2)+' 0 R >>');
  obj(id+1,'<< /Type /XObject /Subtype /Image /Width '+w+' /Height '+h+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Length '+len+' >>',pixels);
  const commands=Buffer.from('q 500 0 0 500 40 180 cm /Im Do Q BT /F1 14 Tf 40 100 Td (Large PDF QA '+(i+1)+') Tj ET\n');
  obj(id+2,'<< /Length '+commands.length+' >>',commands);
 }
 const xref=size;
 put('xref\n0 '+offsets.length+'\n0000000000 65535 f \n');
 for(let i=1;i<offsets.length;i++)put(String(offsets[i]).padStart(10,'0')+' 00000 n \n');
 put('trailer\n<< /Size '+offsets.length+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n');
 const path=resolve(temp,name+'.pdf');await writeFile(path,Buffer.concat(parts,size));return {path,pages:count,bytes:size};
}
const password='QA-large-PDF-2026';
// Create an independent encrypted fixture using the approved WASM directly,
// rather than relying on the application's protection operation passing.
function encryptedFixture(src,dest){
 const code="import makeQpdf from './vendor/qpdf/engine/qpdf.mjs';import{readFile,writeFile}from'node:fs/promises';const q=await makeQpdf({noInitialRun:true,wasmBinary:await readFile('vendor/qpdf/engine/qpdf.wasm')});q.FS.writeFile('/input.pdf',new Uint8Array(await readFile(process.argv[1])));let rc;try{rc=q.callMain(['/input.pdf','--stream-data=preserve','--password-mode=unicode','--encrypt','--user-password='+process.argv[3],'--owner-password=QA-owner-distinct-password','--bits=256','--','/output.pdf']);}catch(e){rc=e.status;if(rc!==0)throw e;}if(rc!==undefined&&rc!==0)throw Error('qpdf '+rc);await writeFile(process.argv[2],q.FS.readFile('/output.pdf'));";
 const p=spawnSync(process.execPath,['--input-type=module','-e',code,src,dest,password],{encoding:'utf8',timeout:120000});
 if(p.status!==0)throw Error('Encrypted fixture creation failed: '+p.stderr);
}
const operations=['pdf-merge','pdf-split','pdf-rotate','pdf-organize','pdf-protect','pdf-unlock','pdf-compress','pdf-compress-target','pdf-watermark','pdf-signature','pdf-number','pdf-to-images','pdf-text'];
const built=new Map();
async function input(mb){if(!built.has(mb))built.set(mb,await fixture('large-'+mb,mb));return built.get(mb);}
async function runCase(operation,mb){
 let browser,ctx,page,phase='fixture',started=performance.now(),inputBytes=0,files,errors=[];
 try{
  if(operation==='pdf-merge'){
   const a=await input(mb/2),b=await fixture('merge-second-'+mb,mb/2);files=[a.path,b.path];inputBytes=a.bytes+b.bytes;
  }else{
   const f=await input(mb);files=[f.path];inputBytes=f.bytes;
   if(operation==='pdf-unlock'){const path=resolve(temp,'protected-'+mb+'.pdf');encryptedFixture(f.path,path);files=[path];inputBytes=(await stat(path)).size;}
  }
  assert(inputBytes<=mb*MiB&&inputBytes>=(mb-3)*MiB,'Unexpected fixture size');
  phase='browser';browser=await browserType.launch({headless:true});
  ctx=await browser.newContext(profile==='mobile'?{viewport:{width:390,height:844},isMobile:true,hasTouch:true,acceptDownloads:true}:{acceptDownloads:true});
  page=await ctx.newPage();page.on('pageerror',e=>errors.push(String(e)));page.on('crash',()=>errors.push('Page crashed'));
  page.setDefaultTimeout(60000);
  phase='upload';const url=origin+base+'en/documents/'+operation+'/';
  assert.equal((await page.goto(url,{waitUntil:'domcontentloaded'})).status(),200);
  const uploadStart=performance.now();await sel(page,'input').setInputFiles(files);
  await page.waitForFunction(()=>{const q=document.querySelector('[data-doc-queue]'),e=document.querySelector('[data-doc-error]'),c=document.querySelector('[data-doc-cancel]');return !!e?.textContent||!!q&&!q.hidden&&!!c?.disabled;});
  assert.equal(await sel(page,'error').innerText(),'');
  const uploadMs=Math.round(performance.now()-uploadStart);
  phase='options';
  if(operation==='pdf-split')await sel(page,'ranges').fill('1');
  if(operation==='pdf-rotate')await sel(page,'all').click();
  if(operation==='pdf-organize')await page.locator('[data-doc-turn="90"]').click();
  if(operation==='pdf-protect'){await sel(page,'password').fill(password);await sel(page,'confirmation').fill(password);}
  if(operation==='pdf-unlock')await sel(page,'password').fill(password);
  if(operation==='pdf-compress-target'){await sel(page,'unit').selectOption('MiB');await sel(page,'target').fill('16');await sel(page,'lossy').check();}
  if(operation==='pdf-watermark')await sel(page,'text').fill('Large PDF QA');
  if(operation==='pdf-signature'){await sel(page,'mode').selectOption('image');await sel(page,'image').setInputFiles(resolve('qa/fixtures/alpha.png'));}
  if(await sel(page,'ack').count())await sel(page,'ack').check();
  await page.waitForFunction(()=>!document.querySelector('[data-doc-run]').disabled);
  const repeat = profile === 'mobile' && ((operation === 'pdf-rotate' && mb === 128) || operation === 'pdf-protect');
  if (repeat) {
   const cdp = await ctx.newCDPSession(page);
   await cdp.send('Emulation.setCPUThrottlingRate',{rate:4});
  }
  const processTimes=[];
  for(let attempt=0;attempt<(repeat?2:1);attempt++){
   if(attempt && operation==='pdf-protect'){
    await sel(page,'password').fill(password);
    await sel(page,'confirmation').fill(password);
   }
   phase=attempt===0?'process':'repeat';const processStart=performance.now();await sel(page,'run').click();
   await page.waitForFunction(()=>document.querySelector('[data-doc-error]').textContent||document.querySelector('[data-doc-results] button'),null,{timeout:65000});
   await page.waitForFunction(()=>document.querySelector('[data-doc-cancel]').disabled,null,{timeout:65000});
   assert.equal(await sel(page,'error').innerText(),'');
   processTimes.push(Math.round(performance.now()-processStart));
  }
  const [processMs,repeatProcessMs]=processTimes;
  if(operation==='pdf-text')assert.match(await sel(page,'text').inputValue(),/Large PDF QA/);
  phase='download';
  const [download]=await Promise.all([page.waitForEvent('download'),sel(page,'results').locator('button').first().click()]);
  assert.equal(await download.failure(),null);
  const path=await download.path(),bytes=(await stat(path)).size;assert(bytes>0);
  const fd=await open(path,'r');try{const head=Buffer.alloc(5);await fd.read(head,0,5,0);
   if(!['pdf-text','pdf-to-images'].includes(operation))assert.equal(head.toString(),'%PDF-');
  }finally{await fd.close();}
  assert.deepEqual(errors,[]);
  return {operation,mb,inputBytes,status:'PASS',uploadMs,processMs,repeatProcessMs,outputBytes:bytes,elapsedMs:Math.round(performance.now()-started)};
 }catch(e){return {operation,mb,inputBytes,status:'FAIL',phase,error:String(e.stack??e),pageErrors:errors,elapsedMs:Math.round(performance.now()-started)};}
 finally{await ctx?.close().catch(()=>{});await browser?.close().catch(()=>{});}
}
try{
 for(const operation of operations){
  // Exercise the new boundary on every tool; the 80 MB case additionally
  // checks the user's original scenario for tools accepting 128 MB.
  const cap=documentInputMB[operation];
  for(const mb of cap===128?[80,128]:[cap]){
   const result=await runCase(operation,mb);results.push(result);
   console.log(JSON.stringify(result));await writeFile(resolve(out,'results.json'),JSON.stringify({profile,results},null,2));
  }
 }
}finally{server.closeAllConnections();await new Promise(r=>server.close(r));await rm(temp,{recursive:true,force:true});}
if(results.some(r=>r.status==='FAIL'))process.exitCode=1;
