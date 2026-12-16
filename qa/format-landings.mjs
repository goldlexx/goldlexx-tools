// Run after the four standalone production builds. Requires FFmpeg and Playwright Chromium.
import { formats } from '../src/format-links.ts';
import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';
import { preview } from 'vite';
import { readFile,mkdtemp,rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const tmp=await mkdtemp(join(tmpdir(),'formats-'));
const browser=await chromium.launch();
const mime={jpg:'image/jpeg',png:'image/png',webp:'image/webp'};
const selectors={audio:['#audio-file','#audio-convert-run','#audio-download'],video:['#video-converter-file','#video-converter-start','#video-converter-download'],photo:['#tool-file-input','#compress-start','#compress-download'],documents:['[data-doc-input]','[data-doc-run]','.doc-result']};
async function inputFile(from,direction){
  if(from==='pdf')return 'qa/fixtures/d3/mixed.pdf';
  const audio=['-f','lavfi','-i','sine=duration=2'];
  const video=['-f','lavfi','-i','color=duration=2:size=160x90'];
  const file=join(tmp,'test.'+from);
  const args=direction==='photo'?[...video,'-frames:v','1']:['mov','mp4'].includes(from)?[...video,...audio,'-c:v','libx264','-c:a','aac']:from==='ogg'?[...audio,'-c:a','libopus']:audio;
  execFileSync('ffmpeg',['-v','error','-y',...args,file]);
  return file;
}
async function check(d,route,slug,lang,url,map){
  const [from,to]=slug.split('-to-');
  const prefix=lang==='ru'?'':'en/';
  const p=await browser.newPage({serviceWorkers:'block',viewport:{width:360,height:740}});
  p.setDefaultTimeout(12000);
  try{
    const source=await readFile('dist-'+d+'/'+prefix+route+'/index.html','utf8');
    assert(source.includes('href="'+'../'.repeat(route.split('/').length)+slug+'/"'));
    await p.goto(url+prefix+slug+'/');
    assert.equal(await p.locator('meta[name=robots]').getAttribute('content'),'index,follow');
    const canonical=await p.locator('link[rel=canonical]').getAttribute('href');
    assert.equal(new URL(canonical).pathname,'/'+prefix+slug+'/');
    assert(map.includes('<loc>'+canonical+'</loc>'));
    for(const l of ['ru','en']){
      const alt=await p.locator('link[hreflang='+l+']').getAttribute('href');
      assert.equal(alt,new URL('/'+(l==='ru'?'':'en/')+slug+'/',canonical).href);
    }
    assert.equal(await p.locator('h1').count(),1);
    assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await p.locator('main a').click();
    assert.equal(new URL(p.url()).pathname,'/'+prefix+route+'/');
    const back='a[href="'+'../'.repeat(route.split('/').length)+slug+'/"]';
    await p.locator(back).first().waitFor({state:'visible'});
    if(to!=='pdf'){
      const selector={audio:'#audio-output-format',video:'#video-converter-format',documents:'[data-doc-format]',photo:'[data-convert-format][aria-pressed=true]'}[d];
      await p.waitForFunction(([s,v])=>{const el=document.querySelector(s);return (el?.dataset.convertFormat??el?.value)===v},[selector,mime[to]??to]);
      await p.waitForFunction(hash=>document.querySelector('[data-lang-switch]').hash===hash,'#output-'+to);
    }
    if(lang==='en'){
      if(to!=='pdf'){
        await p.locator('#lang-switch [data-lang-switch="ru"]').evaluate(link=>link.click());
        await p.waitForURL(url+route+'/#output-'+to);
        const selector={audio:'#audio-output-format',video:'#video-converter-format',documents:'[data-doc-format]',photo:'[data-convert-format][aria-pressed=true]'}[d];
        await p.waitForFunction(([s,v])=>{const el=document.querySelector(s);return (el?.dataset.convertFormat??el?.value)===v},[selector,mime[to]??to]);
      }
      return;
    }
    const [input,run,download]=selectors[d];
    await p.setInputFiles(input,await inputFile(from,d));
    await p.locator(run).click();
    const [file]=await Promise.all([p.waitForEvent('download',{timeout:30000}),p.locator(download).first().click({timeout:30000})]);
    const path=await file.path();
    if(to==='pdf')assert.equal((await readFile(path)).subarray(0,5).toString(),'%PDF-');
    else{
      const data=JSON.parse(execFileSync('ffprobe',['-v','error','-show_streams','-of','json',path]));
      const codec={jpg:'mjpeg',png:'png',webp:'webp',mp3:'mp3',wav:'pcm_s16le',mp4:'h264',webm:'vp9'}[to];
      assert(data.streams.some(x=>x.codec_name===codec||(to==='webm'&&x.codec_name==='vp8')),slug);
      if(d==='video') assert(data.streams.some(x=>x.codec_type==='audio'));
    }
  }finally{await p.close()}
}
let count=0;
try{
  for(const [d,tools] of Object.entries(formats)){
    const outDir='dist-'+d;
    const map=await readFile(outDir+'/sitemap.xml','utf8');
    const server=await preview({configFile:false,build:{outDir},preview:{host:'127.0.0.1',port:0}});
    try{
      for(const [route,slugs] of Object.entries(tools))for(const slug of slugs){
        for(const lang of ['ru','en']){
          try{await check(d,route,slug,lang,server.resolvedUrls.local[0],map);count++}
          catch(e){console.error(slug,lang,e.message);process.exitCode=1;break}
        }
        console.log(slug,count);
      }
    }finally{await server.close()}
  }
  assert.equal(count,34);
}finally{await browser.close();await rm(tmp,{recursive:true,force:true})}
