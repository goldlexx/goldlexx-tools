// Run after qa:release-tools builds. Horizontal keyboard access at 320 CSS px.
import {preview} from 'vite';
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const b=await chromium.launch();
const failures=[];
try {
  for(const site of ['audio','documents','photo','video']){
    const s=await preview({configFile:false,appType:'mpa',build:{outDir:'dist-'+site},preview:{host:'127.0.0.1',port:0}});
    try {
      for(const path of ['','en/']){
        const p=await b.newPage({viewport:{width:320,height:844},serviceWorkers:'block'});
        const url=s.resolvedUrls.local[0]+path;
        await p.goto(url);
        const tabs=p.locator('.cat-tabs button[data-cat]');
        const count=await tabs.count();
        assert.ok(count>1);
        await tabs.first().focus();
        const top=await p.evaluate(()=>scrollY);
        for(let i=0;i<2*count-1;i++){
          if(i)await p.keyboard.press(i<count?'Tab':'Shift+Tab');
          const tab=tabs.nth(i<count?i:2*count-i-2);
          const m=await tab.evaluate(e=>{
            const r=e.getBoundingClientRect(),t=e.parentElement.getBoundingClientRect();
            return [e===document.activeElement,Math.min(r.right,t.right)-Math.max(r.left,t.left),r.width,scrollY];
          });
          console.log(site,path||'ru/',i,...m);
          if(!m[0]||m[1]<m[2]-.5||m[3]!==top)failures.push([site,path,i,...m]);
          await p.keyboard.press('Enter');
          assert.equal(await tab.getAttribute('aria-pressed'),'true');
          assert.equal(p.url(),url);
        }
        await p.close();
      }
    } finally {await s.close();}
  }
} finally {await b.close();}
assert.deepEqual(failures,[]);
