import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,writeFile} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {chromium} from 'playwright';
import {PDFDocument} from 'pdf-lib';
const root=resolve('qa-results/ocr/site'),requests=[],violations=[],errors=[],results=[];
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript','.mjs':'text/javascript','.wasm':'application/wasm','.gz':'application/octet-stream','.ttf':'font/ttf','.bcmap':'application/octet-stream','.icc':'application/octet-stream'};
const csp="default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; connect-src 'self'; img-src 'self' blob: data:; style-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'";
const server=createServer(async(req,res)=>{
 try{
  const path=resolve(root,'.'+decodeURIComponent(new URL(req.url,'http://localhost').pathname)),file=path===root?resolve(root,'index.html'):path;
  if(!file.startsWith(root+sep)){res.writeHead(403).end();return;}
  const bytes=await readFile(file);requests.push(req.url);res.writeHead(200,{'Content-Type':mime[extname(file)]??'application/octet-stream','Content-Security-Policy':csp,'Cache-Control':'no-store'});res.end(bytes);
 }catch{res.writeHead(404).end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const origin='http://127.0.0.1:'+server.address().port,browser=await chromium.launch();
try{
 const context=await browser.newContext({serviceWorkers:'block'}),page=await context.newPage(),external=[];
 await context.route('**/*',route=>{const url=route.request().url();if(!url.startsWith(origin+'/')){external.push(url);return route.abort();}return route.continue();});
 page.on('pageerror',e=>errors.push(e.message));
 await page.exposeFunction('recordCsp',value=>violations.push(value));
 await page.addInitScript(()=>document.addEventListener('securitypolicyviolation',e=>globalThis.recordCsp(e.blockedURI+' '+e.violatedDirective)));
 await page.goto(origin+'/');
 const makePng=text=>page.evaluate(async text=>{
  const c=document.createElement('canvas');c.width=1200;c.height=300;const ctx=c.getContext('2d');
  ctx.fillStyle='white';ctx.fillRect(0,0,c.width,c.height);ctx.fillStyle='black';ctx.font='bold 64px Arial, sans-serif';ctx.fillText(text,45,140);
  const b=await new Promise(r=>c.toBlob(r,'image/png'));return Array.from(new Uint8Array(await b.arrayBuffer()));
 },text);
 const en=await makePng('HELLO WORLD 123'),ru=await makePng('ПРИВЕТ МИР 123');
 const call=async(bytes,kind,language)=>{
  const start=Date.now();const value=await page.evaluate(async({bytes,kind,language})=>{
   const {recognizeLocal}=await import('/ocr-browser.mjs');return recognizeLocal({file:new Blob([new Uint8Array(bytes)]),kind,language});
  },{bytes,kind,language});results.push({kind,language,ms:Date.now()-start,result:value});console.log('OCR',kind,language,JSON.stringify(value));return value;
 };
 const norm=s=>s.toUpperCase().replace(/\s+/g,' ').trim();
 assert.match(norm((await call(en,'png','eng'))[0].text),/HELLO WORLD 123/);
 assert.match(norm((await call(ru,'png','rus'))[0].text),/ПРИВЕТ МИР 123/);
 const pdf=await PDFDocument.create();
 for(const bytes of [en,ru]){const img=await pdf.embedPng(new Uint8Array(bytes)),p=pdf.addPage([600,150]);p.drawImage(img,{x:0,y:0,width:600,height:150});}
 const scanned=await call(Array.from(await pdf.save()),'pdf','eng+rus');
 assert.equal(scanned.length,2);assert.match(norm(scanned[0].text),/HELLO WORLD 123/);assert.match(norm(scanned[1].text),/ПРИВЕТ МИР 123/);
 const cancelled=await page.evaluate(async bytes=>{
  const {recognizeLocal}=await import('/ocr-browser.mjs'),controller=new AbortController();controller.abort();
  try{await recognizeLocal({file:new Blob([new Uint8Array(bytes)]),kind:'png',language:'eng',signal:controller.signal});return false;}catch(e){return e.name==='AbortError';}
 },en);assert.equal(cancelled,true);
 const oversized=await page.evaluate(async()=>{
  const {recognizeLocal}=await import('/ocr-browser.mjs');const fake=new Uint8Array(24);
  fake.set([137,80,78,71,13,10,26,10]);fake.set([73,72,68,82],12);const dv=new DataView(fake.buffer);dv.setUint32(16,100000);dv.setUint32(20,100000);
  try{await recognizeLocal({file:new Blob([fake]),kind:'png',language:'eng'});return false;}catch(e){return e.message==='pixel-limit';}
 });assert.equal(oversized,true);
 assert.deepEqual(external,[]);assert.deepEqual(violations,[]);assert.deepEqual(errors,[]);
 assert.ok(requests.some(p=>p.includes('eng.traineddata.gz')));assert.ok(requests.some(p=>p.includes('rus.traineddata.gz')));
 console.log('PASS OCR real browser PNG/PDF, Cyrillic/English, pre-cancel, pixel limit and privacy');
}finally{
 await writeFile('qa-results/ocr/report.json',JSON.stringify({results,requests,violations,errors},null,2));await browser.close();await new Promise(r=>server.close(r));
}
