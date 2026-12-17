import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { chromium } from 'playwright';
import { renderAudioHtml } from '../src/audio/catalog.ts';

// Tables 3 and 4, skipping R&D; cross-direction entries resolve on their owner.
const expected = {
  audio:'convert extract record volume trim pitch ringtone split reverse compress merge equalizer speed denoise silence metadata',
  video:'extract converter video-to-gif compressor trimmer cropper gif-to-video reverse merge speed add-audio resizer subtitles rotator frames watermark mute photo-to-video split loop inspector',
  photo:'resize heic-to-jpg photo-to-pdf convert compress crop color-picker blur collage rotate favicon watermark remove-exif compress-target adjust',
  documents:'photo-to-pdf pdf-merge pdf-to-images pdf-compress pdf-split pdf-signature pdf-unlock pdf-text pdf-rotate pdf-crop pdf-organize pdf-watermark pdf-protect pdf-number pdf-compress-target',
};
const browser=await chromium.launch();
const result={};
try {
  for(const [direction,order] of Object.entries(expected)){
    const root='dist-'+direction;
    const origin='https://'+(direction==='documents'?'docs':direction)+'.goldlexx.ru';
    result[direction]={};
    for(const prefix of ['/','/en/']){
      const urls=order.split(' ').map(id=>{
        const host=id==='extract'?'https://audio.goldlexx.ru':id==='photo-to-pdf'?'https://photo.goldlexx.ru':origin;
        const path=id.startsWith('pdf-')?'documents/'+id:id;
        const owner=host.split('.')[0].split('//')[1];
        const target='dist-'+(owner==='docs'?'documents':owner)+prefix+path+'/index.html';
        assert(existsSync(target),target);
        const href=host+prefix+path+'/';
        if(host!==origin){
          // Preview AUDIO is intentionally noindex. Check canonical markup in memory only.
          const page=id==='extract'?renderAudioHtml(readFileSync('audio.html','utf8'),prefix==='/'?'ru':'en','/',false,'extract',true,host):readFileSync(target,'utf8');
          assert.deepEqual([...page.matchAll(/<link rel="canonical" href="([^"]+)"/g)].map(m=>m[1]),[href]);
        }
        return href;
      });
      const html=readFileSync(root+prefix+'index.html','utf8');
      const ssr=[...html.matchAll(/<a class="(?:video-tool-card|tool-card [^"]+)"[^>]*href="([^"]+)"/g)].map(m=>new URL(m[1],origin).href);
      assert.deepEqual(ssr,urls);
      for(const width of [390,1440]){
        const page=await browser.newPage({viewport:{width,height:900},serviceWorkers:'block'});
        const errors=[];
        page.on('pageerror',e=>errors.push(e.message));
        await page.route('**/*',route=>{
          const u=new URL(route.request().url());
          const path=root+u.pathname+(u.pathname.endsWith('/')?'index.html':'');
          return u.origin===origin&&existsSync(path)?route.fulfill({path}):route.abort();
        });
        await page.goto(origin+prefix);
        await page.evaluate(()=>document.fonts.ready);
        const cards=page.locator('.catalog-directory .tool-card:visible');
        const layout=await page.locator('.catalog-directory .tool-card-grid').evaluate(grid=>{
          const card=grid.querySelector('.tool-card'), title=card.querySelector('h3');
          return {columns:getComputedStyle(grid).gridTemplateColumns.split(' ').length,
            titleSize:getComputedStyle(title).fontSize, padding:getComputedStyle(card).paddingTop,
            overflow:document.documentElement.scrollWidth>innerWidth};
        });
        assert.deepEqual(layout,{columns:width===390?1:4,titleSize:'16px',padding:width===390?'12px':'16px',overflow:false},direction+' '+prefix+' '+width);
        const read=()=>cards.evaluateAll(nodes=>nodes.map(a=>a.href));
        assert.deepEqual(await read(),urls);
        assert.equal(await page.locator('.audio-tool-status,[aria-disabled="true"].tool-card').count(),0);
        const data=await cards.evaluateAll(nodes=>nodes.map(a=>{
          const {x,y}=a.getBoundingClientRect();
          return {x,y,title:a.querySelector('h3')?.textContent||a.innerText.split('\n')[0],href:a.href};
        }));
        assert.deepEqual(data.slice().sort((a,b)=>a.y-b.y||a.x-b.x),data);
        result[direction][prefix==='/'?'ru':'en']=data.map(({title,href})=>({title,href}));
        for(const tab of await page.locator('.cat-tab:not([data-cat="all"])').all()){
          await tab.click();
          const subset=await read();
          assert(subset.length>0&&subset.length<urls.length);
          assert.deepEqual(subset,urls.filter(x=>subset.includes(x)));
        }
        if(await page.locator('.cat-tab').count())await page.locator('.cat-tab[data-cat="all"]').click();
        assert.deepEqual(await read(),urls);
        assert.deepEqual(errors,[]);
        await page.close();
      }
    }
  }
  for(const lang of ['ru','en']){
    const links=Object.values(result).flatMap(d=>d[lang].map(c=>c.href));
    assert.equal(links.length,67);
    assert.equal(new Set(links).size,65);
  }
  console.log(JSON.stringify(result,null,2));
}finally{await browser.close();}
