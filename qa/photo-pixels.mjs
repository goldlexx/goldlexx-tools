import {chromium,webkit} from 'playwright';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const dir=(process.env.GX_EVIDENCE||'qa-results')+'/photo-pixels/';
const base=process.argv[2]||'http://127.0.0.1:48161/';
for(const engine of [chromium,webkit]){
 const name=engine.name(), browser=await engine.launch();
 try{
 const p=await browser.newPage({hasTouch:true,viewport:{width:390,height:844},serviceWorkers:'block'});
 p.setDefaultTimeout(4500);
 p.on('pageerror',console.error);
 for(const id of ['color-picker','blur','favicon']){
  await p.goto(base+(name==='webkit'?'en/':'')+id+'/');
  await p.setInputFiles('#tool-file-input',dir+'sample.png');
  const view=p.locator('#px-view');
  await view.waitFor();
  assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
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
 }
 if(process.argv[3]){
  const data=(await readFile(dir+name+'.ico')).toString('base64');
  const decoded=await p.evaluate(async data=>{const img=new Image();img.src='data:image/x-icon;base64,'+data;await img.decode();return img.width},data);assert([16,32,48].includes(decoded));console.log(name,'ICO decode',decoded);
 }
 }finally{await browser.close()}
}
