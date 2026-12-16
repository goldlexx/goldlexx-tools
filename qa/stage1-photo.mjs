// Run python qa/stage1-photo.py, node qa/stage1-photo.mjs, python qa/stage1-photo.py verify
import {chromium} from 'playwright';
import {build} from 'esbuild';
import {readFile, writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';

const dir='qa-results/stage1-photo/';
const bundle=await build({entryPoints:['src/core/compress.ts'],bundle:true,format:'iife',globalName:'photos',
  external:['fs','path','crypto'],loader:{'.wasm':'dataurl'},write:false});
const browser=await chromium.launch();
try {
  const page=await browser.newPage();
  await page.addScriptTag({content:bundle.outputFiles[0].text});
  async function check(name,op,options={},expectedError){
    const src=/^test/.test(name)?dir:'qa/fixtures/';
    const bytes=await readFile(src+name);
    const result=await page.evaluate(async ({name,data,op,options})=>{
      const original=new File([Uint8Array.from(atob(data),c=>c.charCodeAt(0))],name);
      try {
        const ctrl=new AbortController();
        const a=await photos[op]({original},options,new OffscreenCanvas(1,1),()=>{if(options.cancel)ctrl.abort(new Error('cancelled'));},false,ctrl.signal);
        return {bytes:[...new Uint8Array(await a.blob.arrayBuffer())],w:a.width,h:a.height};
      }catch(e){return {error:e.message};}
    },{name,data:bytes.toString('base64'),op,options});
    console.log(name,op,options,result.error??[result.w,result.h,bytes.length,result.bytes.length]);
    assert.equal(result.error,expectedError);
    if(expectedError)return;
    if(op==='compress')assert(result.bytes.length<=bytes.length);
    if(op==='compressTarget')assert(result.bytes.length<=options.targetBytes);
    await writeFile(dir+op+'-'+name+String(options.keepColorProfile??''),Buffer.from(result.bytes));
  }
  await check('test.jpg','compress',{quality:75,maxWidth:0,cancel:true},'cancelled');
  for(const name of ['test.jpg','test.png','test.webp','alpha.png','alpha.webp']){
    await check(name,'compress',{quality:75,maxWidth:0});
    await check(name,'compressTarget',{targetBytes:1024,allowResize:false},
      name.startsWith('test')?(name.endsWith('png')?'target-png-resize-needed':'target-resize-needed'):undefined);
    await check(name,'compressTarget',{targetBytes:name==='test.png'?65536:16384,allowResize:true});
    for(const keepColorProfile of [true,false])await check(name,'removeExifPhoto',{quality:99,keepColorProfile});
  }
  for(let i=1;i<=8;i++)await check('exif-'+i+'.jpg','removeExifPhoto',{quality:99,keepColorProfile:false});
  await check('alpha.png','convertPhoto',{targetFormat:'image/jpeg',quality:98});
  for(const name of ['sample.heic','exif-6.heic','alpha.heic'])await check(name,'heifPhoto',{quality:95});
}finally{await browser.close();}
