import { chromium } from 'playwright';
import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
process.env.IMAGE_TOOLS_DIRECTION='audio';
const server=await createServer({server:{watch:null,hmr:false,host:'127.0.0.1',port:0}});
let browser;
try {
 await server.listen();
 browser=await chromium.launch();
 const page=await browser.newPage({viewport:{width:360,height:800}});
 page.setDefaultTimeout(7500);
 page.on('pageerror',console.error);
 for(const [lang,rate,ch] of [['',44100,1],['en/',48000,2]]) {
  await page.goto(server.resolvedUrls.local[0]+lang+'volume/');
  await page.evaluate(()=>document.querySelector('[data-audio-tool="volume"]').addEventListener("audio:result",e=>window.output=e.detail.blob));
  for (const kind of ['silence','short','cancel','spike','normal']) {
   const seconds=kind==='short'?0.25:kind==='cancel'?30:2;
   const samples=Int16Array.from({length:seconds*rate*ch},(_,i)=>kind==='silence'?0:kind==='spike'&&i===5?32767:Math.round((kind==='spike'?450:2200)*Math.sin(2*Math.PI*440*Math.floor(i/ch)/rate)));
   const wav=spawnSync('ffmpeg',['-loglevel','error','-f','s16le','-ar',String(rate),'-ac',String(ch),'-i','-','-f','wav','-'],{input:samples,maxBuffer:8000000}).stdout;
   wav.writeUInt32LE(wav.length-8,4);wav.writeUInt32LE(samples.byteLength,wav.length-samples.byteLength-4);
   await page.locator('#audio-file').setInputFiles({name:kind+'.wav',mimeType:'audio/wav',buffer:wav});
   await page.waitForSelector("#audio-volume-run:enabled");
   await page.check('#audio-volume-mode-lufs');
   assert.equal(await page.isVisible('#audio-volume-protect'),false);
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   if(kind==='cancel') await page.evaluate(()=>{document.querySelector('#audio-volume-run').click();document.querySelector('#audio-volume-cancel').click();});
   else await page.click('#audio-volume-run');
   await page.waitForSelector('#audio-volume-run:enabled');
   const status=await page.textContent('#audio-status');
   console.log(lang,kind,status);
   if(kind==='cancel'||kind==='silence'||kind==='short') {
    assert.match(status,kind==='cancel'?/отменена|cancelled/:/LUFS/);
    assert(!await page.isVisible('#audio-volume-result'));continue;
   }
   const details=await page.textContent('#audio-volume-result-details');
   console.log(details);assert.match(details,/LUFS/);
   const output=Buffer.from(await page.evaluate(async()=>Array.from(new Uint8Array(await window.output.arrayBuffer()))));
   const pcm=output.subarray(output.indexOf('data')+8);
   assert.equal(pcm.length,samples.byteLength);
   assert.equal(output.readUInt32LE(24),rate);assert.equal(output.readUInt16LE(22),ch);
   let peak=0;for(let i=0;i<pcm.length;i+=2)peak=Math.max(peak,Math.abs(pcm.readInt16LE(i)));
   assert(peak<=29205);
   const log=spawnSync('ffmpeg',['-i','-','-af','ebur128','-f','null','-'],{input:output}).stderr.toString();
   const actual=Number(log.match(/Integrated loudness:\s*I:\s*([-.\d]+)/)[1]);
   console.log({peak,actual});
   assert(Math.abs(actual-Number(details.match(/→ ([-.\d]+)/)[1]))<0.11);
   if(kind==='normal')assert(Math.abs(actual+16)<0.11);
   else assert(actual< -16);
   await page.check('#audio-volume-mode-gain');
   assert(!await page.isVisible('#audio-volume-result'));
  }
 }
} finally {
 try {await browser?.close()} finally {await server.close()}
}
