import {chromium,webkit} from 'playwright';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const dir=(process.env.GX_EVIDENCE||'qa-results')+'/photo-pixels/';
const base=process.argv[2]||'http://127.0.0.1:48161/';
for(const engine of [chromium,webkit]){
 const name=engine.name(), browser=await engine.launch();
 try{
 const p=await browser.newPage({hasTouch:true,viewport:{width:390,height:844},serviceWorkers:'block'});
 await p.addInitScript(()=>{
  const close=ImageBitmap.prototype.close;
  window.bitmapCloses=0;
  ImageBitmap.prototype.close=function(){window.bitmapCloses++;return close.call(this);};
 });
 p.setDefaultTimeout(4500);
 p.on('pageerror',console.error);
 for(const id of ['color-picker','blur','favicon']){
  await p.goto(base+(name==='webkit'?'en/':'')+id+'/');
  const opener=p.locator('#standalone-drop button').first();
  await opener.focus();
  await p.setInputFiles('#tool-file-input',dir+'sample.png');
  const view=p.locator('#px-view');
  await view.waitFor();
  assert.equal(await p.evaluate(()=>window.bitmapCloses),id==='blur'?0:1);
  assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.equal(await p.evaluate(()=>document.activeElement?.id),'replace-photo');
  if(id!=='favicon')await p.fill('#px-0','3');
  const snapshot=()=>view.evaluate(canvas=>canvas.toDataURL());
  const before=await snapshot();
  if(id==='blur'){
    await view.evaluate(canvas=>{
      const native=canvas.toBlob.bind(canvas);
      canvas.toBlob=(cb,...args)=>{
        delete canvas.toBlob;
        native(blob=>{window.finishPng=()=>cb(blob)},...args);
      };
    });
    await p.click('#px-save');
    await p.waitForFunction(()=>window.finishPng);
  }
  const [dialog]=await Promise.all([p.waitForEvent('filechooser'),p.click('#replace-photo')]);
  await dialog.setFiles({name:'invalid.svg',mimeType:'image/svg+xml',buffer:Buffer.from('<svg/>')});
  await p.locator('#tool-alert').waitFor();
  assert(await view.isVisible(),id+' must retain previous photo after rejected replacement');
  assert.equal(await snapshot(),before);
  if(id==='blur'){
    const [saved]=await Promise.all([p.waitForEvent('download'),p.evaluate(()=>window.finishPng())]);
    assert.equal(saved.suggestedFilename(),'edited.png');
    assert.equal(await saved.failure(),null);
    console.log(name,'delayed PNG survives rejected replacement');
  }
  if(id!=='favicon')assert.equal(await p.inputValue('#px-0'),'3');
  if(id==='color-picker'){
   assert.match(await p.innerText('#px-color'),/α 0\/255/);
   await p.locator('#px-zoom').fill('3');
   await view.tap({position:{x:140,y:115}});
   const {width,height}=await view.boundingBox();
   const x=Math.floor(140*64/width),y=Math.floor(115*64/height);
   assert.equal(await p.inputValue('#px-0'),String(x));
   assert.equal(await p.inputValue('#px-1'),String(y));
   await view.press('ArrowRight');
   assert((await p.innerText('#px-color')).includes(`rgb(${x+1}, ${y}, ${255*((x+y+1)%2)})`));
   console.log(name,await p.innerText('#px-color'));
  }else{
   for(const mode of id==='blur'?['blur','tiles']:['']){
    if(mode){
     for(const [i,v] of [10,11,20,25].entries())await p.fill('#px-'+i,String(v));
     await p.selectOption('#px-mode',mode);
    }
    const [download]=await Promise.all([p.waitForEvent('download'),p.click('#px-save')]);
    await download.saveAs(dir+name+mode+(mode?'.png':'.zip'));
    console.log(name,download.suggestedFilename());
   }
  }
  await p.click('#remove-photo');
  assert.equal(await p.evaluate(()=>window.bitmapCloses),1);
  assert(await opener.evaluate(el=>document.activeElement===el));
  console.log(name,id,'rejected replacement, canvas, focus OK');
 }
 if(process.argv[3]){
  const data=(await readFile(dir+name+'.ico')).toString('base64');
  const decoded=await p.evaluate(async data=>{const img=new Image();img.src='data:image/x-icon;base64,'+data;await img.decode();return img.width},data);assert([16,32,48].includes(decoded));console.log(name,'ICO decode',decoded);
 }
 }finally{await browser.close()}
}
