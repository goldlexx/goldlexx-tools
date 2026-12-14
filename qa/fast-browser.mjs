import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createServer} from 'node:net';
import {once} from 'node:events';
import {setTimeout as sleep} from 'node:timers/promises';
import {chromium} from 'playwright';

const socket=createServer();
socket.listen(0,'127.0.0.1');
await once(socket,'listening');
const port=String(socket.address().port);
await new Promise(resolve=>socket.close(resolve));
const origin='http://127.0.0.1:'+port;
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--host','127.0.0.1','--port',port,'--strictPort'],{stdio:['ignore','pipe','pipe'],env:process.env});
let logs='',browser;
server.stdout.on('data',data=>logs+=data);
server.stderr.on('data',data=>logs+=data);
const routes=[['/','ru'],['/en/','en'],['/photo/','ru'],['/en/photo/','en'],['/documents/','ru'],['/en/documents/','en']];
const errors=[];
try{
  let ready=false;
  for(let i=0;i<80;i++){
    try{const response=await fetch(origin+'/');if(response.ok){ready=true;break;}}catch{}
    if(server.exitCode!==null)break;
    await sleep(250);
  }
  assert.ok(ready,'Combined preview did not start: '+logs);
  browser=await chromium.launch({headless:true,args:['--no-sandbox']});
  for(const theme of ['light','dark']){
    const context=await browser.newContext({viewport:{width:1280,height:900},colorScheme:theme});
    await context.addInitScript(value=>localStorage.setItem('image-tools-theme',value),theme);
    const page=await context.newPage();
    page.on('pageerror',error=>errors.push(error.message));
    for(const [route,lang] of routes){
      const response=await page.goto(origin+route,{waitUntil:'domcontentloaded'});
      assert.equal(response.status(),200,route);
      await page.locator('.site-header').waitFor();
      await page.locator('.site-footer').waitFor();
      await page.locator('h1').first().waitFor();
      assert.equal(await page.locator('html').getAttribute('lang'),lang,route);
      await page.evaluate(()=>document.fonts.ready);
      for(const width of [320,375,768,1280]){
        await page.setViewportSize({width,height:900});
        const scroll=await page.evaluate(()=>document.documentElement.scrollWidth);
        assert.ok(scroll<=width+1,route+' horizontal overflow at '+width+'px: '+scroll);
      }
    }
    await page.goto(origin+'/',{waitUntil:'domcontentloaded'});
    const before=await page.locator('html').getAttribute('data-theme');
    await page.locator('#theme-toggle').click();
    await page.waitForFunction(old=>document.documentElement.getAttribute('data-theme')!==old,before);
    await context.close();
  }
  assert.deepEqual(errors,[]);
  console.log('FAST UI smoke passed: 6 RU/EN catalogs, 4 viewport widths, light/dark themes, no page errors.');
}finally{
  await browser?.close();
  server.kill('SIGTERM');
}
