import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { chromium } from 'playwright';

const origin='http://127.0.0.1:4178';
const routes=['/','/convert/','/compress/','/extract/','/trim/','/ringtone/','/split/','/silence/','/denoise/','/equalizer/','/pitch/','/reverse/','/record/','/metadata/','/merge/','/volume/','/speed/','/en/','/en/convert/','/en/compress/','/en/extract/','/en/trim/','/en/ringtone/','/en/split/','/en/silence/','/en/denoise/','/en/equalizer/','/en/pitch/','/en/reverse/','/en/record/','/en/metadata/','/en/merge/','/en/volume/','/en/speed/'];
const viewports=[{width:320,height:780},{width:375,height:812},{width:768,height:900},{width:1280,height:900}];
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--host','127.0.0.1','--port','4178','--strictPort'],{stdio:'ignore',env:process.env});
let browser;
try{
  let ready=false;
  for(let i=0;i<80;i++){
    try{const response=await fetch(origin+'/');if(response.ok){ready=true;break;}}catch{}
    if(server.exitCode!==null)throw new Error('Vite preview exited before starting');
    await sleep(250);
  }
  assert.ok(ready,'AUDIO preview did not start');
  browser=await chromium.launch({headless:true,args:['--no-sandbox']});
  const page=await browser.newPage();
  await page.addInitScript({path:resolve('node_modules/axe-core/axe.min.js')}); // isolated test injection; production CSP remains unchanged.
  const external=[],nonGet=[];
  page.on('request',request=>{
    if(new URL(request.url()).origin!==origin)external.push(request.url());
    if(!['GET','HEAD'].includes(request.method()))nonGet.push({url:request.url(),method:request.method()});
  });
  for(const route of routes){
    await page.goto(origin+route,{waitUntil:'networkidle'});
    assert.equal(await page.locator('.site-header').count(),1,'shared header missing on '+route);
    assert.equal(await page.locator('.site-footer').count(),1,'shared footer missing on '+route);
    const slug=['convert','compress','extract','trim','ringtone','split','silence','denoise','equalizer','pitch','reverse','record','metadata','merge','volume','speed'].find(value=>route.endsWith('/'+value+'/'));
    const expectedEn=(route.startsWith('/en/')?'/':'/en/')+(slug?slug+'/':'');
    const target=await page.locator('a[data-lang-switch="'+(route.startsWith('/en/')?'ru':'en')+'"]').first().getAttribute('href');
    assert.equal(target,expectedEn,'language switch must preserve tool route '+route);
    for(const viewport of viewports){
      await page.setViewportSize(viewport);
      const metrics=await page.evaluate(()=>({
        width:innerWidth,scrollWidth:document.documentElement.scrollWidth,
        bodyWidth:document.body.scrollWidth,
        header:document.querySelector('.site-header')?.getBoundingClientRect().width??0,
        main:document.querySelector('main')?.getBoundingClientRect().width??0,
      }));
      assert.ok(metrics.scrollWidth<=metrics.width+1,'horizontal document overflow at '+viewport.width+'px on '+route+': '+JSON.stringify(metrics));
      assert.ok(metrics.bodyWidth<=metrics.width+1,'body overflow at '+viewport.width+'px on '+route);
      assert.ok(metrics.header<=metrics.width+1&&metrics.main<=metrics.width+1,'shell width overflow on '+route);
    }
    await page.setViewportSize({width:375,height:812});
    const menu=page.locator('#mobile-menu-toggle');
    await menu.click();
    assert.equal(await menu.getAttribute('aria-expanded'),'true','mobile menu should open');
    assert.equal(await page.locator('#mobile-drawer').isVisible(),true,'mobile drawer should be visible');
    await page.keyboard.press('Escape');
    assert.equal(await menu.getAttribute('aria-expanded'),'false','Escape should close mobile menu');
    if(route==='/'){
      assert.equal(await page.locator('.audio-home__trust').count(),0,'redundant trust strip removed');
      assert.equal(await page.locator('.audio-preview-note').count(),0,'redundant intro note removed');
      assert.equal(await page.locator('.audio-active-card').count(),16,'sixteen active tools');
      assert.equal(await page.locator('#audio-search, .audio-home .directory-toolbar .cmd-search').count(),0,'catalog has no extra inline search field');
      await page.locator('#audio-categories [data-cat="edit"]').click();
      assert.equal(await page.locator('.audio-active-card:visible').count(),13,'edit category shows thirteen active tools');
      await page.locator('#audio-categories [data-cat="format"]').click();
      assert.equal(await page.locator('.audio-active-card:visible').count(),3,'format category shows three active tools');
      await page.locator('#audio-categories [data-cat="all"]').click();
      assert.equal(await page.locator('.audio-active-card:visible').count(),16,'sixteen active tools');
    }
    if(route==='/speed/'){
      assert.equal(await page.locator('.subbar').count(),1,'audio workspace uses shared heading');
      assert.equal(await page.locator('.audio-breadcrumb').count(),0,'legacy breadcrumb removed');
      assert.equal(await page.locator('.privacy-bar').count(),1,'shared privacy bar retained');
      await page.locator('#tool-search-toggle').click();
      await page.locator('#global-tool-search').fill('скорость');
      const result=page.locator('.search-result[data-tool-kind="audio"]');
      await result.waitFor({state:'visible'});
      assert.equal(await result.count(),1,'global search should include AUDIO tools');
      assert.equal(await result.getAttribute('href'),'/speed/');
      await page.locator('#tool-search-dialog form button').click();
    }
  }
  await page.goto(origin+'/',{waitUntil:'networkidle'});
  await page.setViewportSize({width:1280,height:900});
  const axeTags={type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']};
  const summarize=results=>results.violations.filter(item=>['critical','serious'].includes(item.impact))
    .map(item=>({id:item.id,impact:item.impact,nodes:item.nodes.map(node=>({target:node.target,failureSummary:node.failureSummary,checks:node.any.map(check=>check.data)}))}));
  const axeLight=await page.evaluate(async tags=>await window.axe.run(document,{runOnly:tags}),axeTags);
  assert.deepEqual(summarize(axeLight),[],'AUDIO home light-theme accessibility violations');
  const lightTheme=await page.locator('html').getAttribute('data-theme');
  await page.locator('#theme-toggle').click();
  await page.waitForTimeout(180);
  assert.notEqual(await page.locator('html').getAttribute('data-theme'),lightTheme,'desktop theme toggle should work');
  const axeDark=await page.evaluate(async tags=>await window.axe.run(document,{runOnly:tags}),axeTags);
  assert.deepEqual(summarize(axeDark),[],'AUDIO home dark-theme accessibility violations');
  await page.locator('#theme-toggle').click();
  await page.goto(origin+'/speed/',{waitUntil:'networkidle'});
  await page.setViewportSize({width:375,height:812});
  const beforeMobileTheme=await page.locator('html').getAttribute('data-theme');
  await page.locator('#mobile-menu-toggle').click();
  await page.locator('[data-mobile-theme]').click();
  await page.waitForTimeout(180);
  assert.notEqual(await page.locator('html').getAttribute('data-theme'),beforeMobileTheme,'mobile theme toggle should work');
  await page.keyboard.press('Escape');
  const axeMobile=await page.evaluate(async tags=>await window.axe.run(document,{runOnly:tags}),axeTags);
  assert.deepEqual(summarize(axeMobile),[],'AUDIO speed mobile dark-theme accessibility violations');
  await page.locator('#tool-search-toggle').click();
  await page.locator('#global-tool-search').fill('speed');
  assert.ok(await page.locator('.search-result[data-tool-kind="audio"]').count()>=1);
  assert.deepEqual(external,[],'AUDIO pages must not contact external origins');
  assert.deepEqual(nonGet,[],'AUDIO pages must not upload user files');
  console.log('AUDIO A6 responsive, shared navigation, catalog categories, global search and accessibility browser checks passed');
}finally{
  await browser?.close();
  server.kill('SIGTERM');
}
