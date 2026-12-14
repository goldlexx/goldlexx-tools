import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createServer} from 'node:net';
import {once} from 'node:events';
import {mkdir,mkdtemp,open,rm,stat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {setTimeout as sleep} from 'node:timers/promises';
import {chromium,firefox,webkit} from 'playwright';
const socket=createServer();socket.listen(0,'127.0.0.1');await once(socket,'listening');const port=String(socket.address().port);await new Promise(r=>socket.close(r));
const origin='http://127.0.0.1:'+port,server=spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--host','127.0.0.1','--port',port,'--strictPort'],{stdio:['ignore','pipe','pipe'],env:process.env});
let log='';server.stdout.on('data',d=>log+=d);server.stderr.on('data',d=>log+=d);
const tools=['convert','compress','extract','trim','ringtone','split','silence','denoise','equalizer','pitch','reverse','record','metadata','merge','volume','speed'];
function wav(){const rate=48000,frames=rate*2,buf=Buffer.alloc(44+frames*2);buf.write('RIFF',0);buf.writeUInt32LE(buf.length-8,4);buf.write('WAVEfmt ',8);buf.writeUInt32LE(16,16);buf.writeUInt16LE(1,20);buf.writeUInt16LE(1,22);buf.writeUInt32LE(rate,24);buf.writeUInt32LE(rate*2,28);buf.writeUInt16LE(2,32);buf.writeUInt16LE(16,34);buf.write('data',36);buf.writeUInt32LE(frames*2,40);for(let i=0;i<frames;i++)buf.writeInt16LE(Math.round(8000*Math.sin(i*2*Math.PI*440/rate)),44+2*i);return buf;}
function wavOfBytes(size,rate=48000){const channels=2,dataBytes=size-44;assert.ok(dataBytes>0&&dataBytes%(channels*2)===0);const frames=dataBytes/(channels*2),buf=Buffer.alloc(size);buf.write('RIFF',0);buf.writeUInt32LE(size-8,4);buf.write('WAVEfmt ',8);buf.writeUInt32LE(16,16);buf.writeUInt16LE(1,20);buf.writeUInt16LE(channels,22);buf.writeUInt32LE(rate,24);buf.writeUInt32LE(rate*channels*2,28);buf.writeUInt16LE(channels*2,32);buf.writeUInt16LE(16,34);buf.write('data',36);buf.writeUInt32LE(dataBytes,40);return buf;}
let browser;
try{
 let ready=false;for(let i=0;i<120;i++){try{if((await fetch(origin+'/')).ok){ready=true;break;}}catch{}if(server.exitCode!==null)break;await sleep(250);}assert.ok(ready,log);
 const name=process.env.AUDIO_BROWSER||'chromium',engine={chromium,firefox,webkit}[name];
 browser=await engine.launch({headless:true,...(name==='chromium'?{args:['--no-sandbox']}: {})});
 const context=await browser.newContext({viewport:{width:375,height:812},reducedMotion:'reduce'}),page=await context.newPage();
 const external=[],uploads=[],errors=[];
 context.on('request',r=>{if(!r.url().startsWith(origin+'/')&&!r.url().startsWith('blob:')&&!r.url().startsWith('data:'))external.push(r.url());if(!['GET','HEAD'].includes(r.method()))uploads.push(r.method());});
 page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript({path:resolve('node_modules/axe-core/axe.min.js')});
 const checkAxe=async()=>{await page.mouse.move(0,0);await page.evaluate(async()=>{await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));});const v=await page.evaluate(async()=>{const r=await window.axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}});return r.violations.filter(v=>['critical','serious'].includes(v.impact)).map(v=>({id:v.id,nodes:v.nodes.map(n=>({target:n.target,summary:n.failureSummary,checks:n.any.map(a=>a.data)}))}));});assert.deepEqual(v,[],page.url());};
 const sizes=[320,360,375,411,768,1280];
 const drop=async(picker,fixtures)=>{
   await picker.evaluate((label,files)=>{
     const dataTransfer=new DataTransfer();
     for(const file of files)dataTransfer.items.add(new File([Uint8Array.from(file.bytes)],file.name,{type:file.mimeType}));
     const event=type=>new DragEvent(type,{bubbles:true,cancelable:true,dataTransfer});
     if(label.dispatchEvent(event('dragover'))||!label.classList.contains('is-dragover'))throw new Error('File drag must highlight the picker');
     if(label.dispatchEvent(event('drop'))||label.classList.contains('is-dragover'))throw new Error('File drop must clear the highlight');
   },fixtures);
 };
 for(const lang of ['ru','en'])for(const slug of ['',...tools]){
   const route=(lang==='en'?'/en/':'/')+(slug?slug+'/':'');
   const response=await page.goto(origin+route,{waitUntil:'domcontentloaded'});
   if(!(await page.locator('.site-header').isVisible())){
     const debug=await page.evaluate(()=>({url:location.href,title:document.title,body:document.body.innerText.slice(0,1200),html:document.documentElement.outerHTML.slice(0,3500)}));
     console.error('A22 HEADER DEBUG '+JSON.stringify({status:response?.status(),debug,serverLog:log}));
   }
   await page.locator('.site-header').waitFor();
   assert.equal(await page.locator('html').getAttribute('lang'),lang);
   for(const width of sizes){
     await page.setViewportSize({width,height:900});
     assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),route+' overflow '+width);
   }
   if(slug){
     const pickers=page.locator('.audio-file-picker');
     assert.equal(await pickers.count(),slug==='record'?0:slug==='metadata'?2:1,route+' picker count');
     if(slug!=='record'){
       const expected=lang==='ru'?(slug==='merge'?'Выбрать файлы':'Выбрать файл'):(slug==='merge'?'Choose files':'Choose file');
       assert.equal(await pickers.first().getByRole('button',{name:expected,exact:true}).count(),1,route+' picker name');
     }
     const pickerAudit=await pickers.evaluateAll(labels=>labels.map(label=>{
       const input=label.querySelector('input[type="file"]');
       const inputStyle=input?getComputedStyle(input):null;
       const buttonStyle=getComputedStyle(label,'::after');
       return {
         inputCount:label.querySelectorAll('input[type="file"]').length,
         inputPosition:inputStyle?.position,
         inputWidth:inputStyle?.width,
         inputHeight:inputStyle?.height,
         inputClipPath:inputStyle?.clipPath,
         buttonContent:buttonStyle.content,
         buttonDisplay:buttonStyle.display,
         buttonMinHeight:buttonStyle.minHeight
       };
     }));
     assert.ok(pickerAudit.every(item=>item.inputCount===1&&item.inputPosition==='absolute'&&item.inputWidth==='1px'&&item.inputHeight==='1px'&&item.inputClipPath==='inset(50%)'&&item.buttonContent!=='none'&&item.buttonContent!=='normal'&&['flex','inline-flex'].includes(item.buttonDisplay)&&parseFloat(item.buttonMinHeight)>=44),route+' must show one centered custom file button and keep one accessible native input: '+JSON.stringify(pickerAudit));
     if(pickerAudit.length){
       const input=pickers.first().locator('input[type="file"]').first();
       if(await input.isEnabled()){
         await input.focus();
         assert.notEqual(await pickers.first().evaluate(el=>getComputedStyle(el).outlineStyle),'none',route+' file picker must show keyboard focus');
         await drop(pickers.first(),[{name:'invalid.txt',mimeType:'text/plain',bytes:[1,2,3]}]);
         await page.locator('#audio-status[data-state="error"]').waitFor();
         await page.locator('.audio-selection-feedback[data-state="error"]').waitFor();
         assert.match(await page.locator('.audio-selection-feedback').textContent(),/invalid\.txt/);
       }
     }
     const progress=page.locator('#audio-progress');
     if(await progress.count())assert.ok(await progress.getAttribute('aria-label'),route+' missing progress name');
     assert.equal(await page.locator('.privacy-bar').count(),1);
   }else {
     assert.equal(await page.locator('.audio-active-card').count(),16);
     const tabs=page.locator('#audio-categories [data-cat]');
     const expectedTabs=lang==='ru'
       ? ['Все (16)','Конвертация и сжатие (3)','Обрезка и склейка (5)','Звук и эффекты (6)','Запись и теги (2)']
       : ['All (16)','Conversion & compression (3)','Trim & merge (5)','Sound & effects (6)','Recording & tags (2)'];
     assert.deepEqual((await tabs.allTextContents()).map(value=>value.trim()),expectedTabs,route+' category labels');
     for(const [id,count] of [['format',3],['cut',5],['sound',6],['record',2]]){
       await page.locator('#audio-categories [data-cat="'+id+'"]').click();
       assert.equal(await page.locator('.audio-active-card:visible').count(),count,route+' '+id+' filter');
     }
     await page.locator('#audio-categories [data-cat="all"]').click();
     assert.equal(await page.locator('.audio-active-card:visible').count(),16,route+' all filter');
     const icons=await page.locator('.audio-active-card .tool-card__icon svg').evaluateAll(nodes=>nodes.map(node=>node.innerHTML));
     assert.equal(new Set(icons).size,16,route+' icons must be unique');
     const activePressed=await page.locator('#audio-categories [data-cat="all"]').getAttribute('aria-pressed');
     assert.equal(activePressed,'true',route+' all tab must be pressed');
     const activeTab=page.locator('#audio-categories [data-cat="all"]');
     const expectedAccent=await page.evaluate(()=>{const probe=document.createElement('span');probe.style.backgroundColor=getComputedStyle(document.documentElement).getPropertyValue('--accent-soft').trim();document.body.append(probe);const value=getComputedStyle(probe).backgroundColor;probe.remove();return value;});
     await activeTab.hover();
     assert.equal(await activeTab.evaluate(el=>getComputedStyle(el).backgroundColor),expectedAccent,route+' active filter hover color');
     await activeTab.focus();
     assert.equal(await activeTab.evaluate(el=>getComputedStyle(el).backgroundColor),expectedAccent,route+' active filter focus color');
     await page.mouse.move(0,0);
     await activeTab.evaluate(el=>el.blur());
     await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
     const activeColors=await page.locator('#audio-categories [data-cat="all"]').evaluate(el=>{
       const actual=getComputedStyle(el).backgroundColor;
       const probe=document.createElement('span');probe.style.backgroundColor=getComputedStyle(document.documentElement).getPropertyValue('--accent-soft').trim();
       document.body.append(probe);const expected=getComputedStyle(probe).backgroundColor;probe.remove();return {actual,expected};
     });
     assert.equal(activeColors.actual,activeColors.expected,route+' active filter must use the audio accent');
   }
   await page.setViewportSize({width:375,height:812});await checkAxe();
 }
 // Use the real theme control, then test dark workspaces.
 await page.setViewportSize({width:1280,height:900});
 const prior=await page.locator('html').getAttribute('data-theme');await page.locator('#theme-toggle').click();
 await page.waitForFunction(old=>document.documentElement.getAttribute('data-theme')!==old,prior);
 await page.evaluate(()=>localStorage.setItem('image-tools-theme','dark'));
 await page.reload({waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>document.documentElement.getAttribute('data-theme')==='dark');
 const darkTheme=await page.locator('html').getAttribute('data-theme');
 assert.equal(darkTheme,'dark');
 await page.goto(origin+'/',{waitUntil:'domcontentloaded'});
 await page.waitForFunction(theme=>document.documentElement.getAttribute('data-theme')===theme,darkTheme);
 const darkActiveColors=await page.locator('#audio-categories [data-cat="all"]').evaluate(el=>{
   const actual=getComputedStyle(el).backgroundColor;
   const probe=document.createElement('span');probe.style.backgroundColor=getComputedStyle(document.documentElement).getPropertyValue('--accent-soft').trim();
   document.body.append(probe);const expected=getComputedStyle(probe).backgroundColor;probe.remove();return {actual,expected};
 });
 assert.equal(darkActiveColors.actual,darkActiveColors.expected,'dark theme active filter must use the audio accent');
 const themeAudit=await page.evaluate(()=>({direction:document.documentElement.dataset.direction,primary:getComputedStyle(document.documentElement).getPropertyValue('--ink-primary').trim(),surface:getComputedStyle(document.documentElement).getPropertyValue('--bg-surface').trim()}));
 assert.equal(themeAudit.primary,'#f1f5f9','dark theme must load readable foreground tokens');
 for(const slug of tools){
   await page.goto(origin+'/'+slug+'/',{waitUntil:'domcontentloaded'});
   await page.setViewportSize({width:320,height:780});await page.waitForFunction(theme=>document.documentElement.getAttribute('data-theme')===theme,darkTheme);await checkAxe();
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 }
 const fixture={name:'voice.wav',mimeType:'audio/wav',buffer:wav()};
 // The real conversion/preview scenarios below exercise OPFS snapshots after cleanup.
 async function prepare(slug,run,selectedFixture=fixture){
   await page.goto(origin+'/'+slug+'/',{waitUntil:'domcontentloaded'});
   await page.setViewportSize({width:375,height:320});
   await page.locator('.audio-file-picker').evaluate(el=>el.scrollIntoView({block:'end',behavior:'auto'}));
   await page.evaluate(()=>{
     const input=document.querySelector('#audio-file');if(!input)return;
     window.__audioQaFeedbackDelay=null;
     window.__audioQaFeedbackVisible=false;
     let changeStarted=0;
     window.addEventListener('change',event=>{
       if(event.target===input)changeStarted=performance.now();
     },{capture:true,once:true});
     // This target-capture listener runs immediately after the app's own
     // feedback listener, before probing or other asynchronous work starts.
     input.addEventListener('change',()=>{
       const feedback=document.querySelector('.audio-selection-feedback');
       window.__audioQaFeedbackVisible=!!feedback&&!feedback.hidden;
       window.__audioQaFeedbackDelay=performance.now()-changeStarted;
     },{capture:true,once:true});
   });
   await page.locator('#audio-file').setInputFiles(selectedFixture);
   const immediate=await page.locator('.audio-selection-feedback').evaluate(el=>({hidden:el.hidden,text:el.textContent??''}));
   assert.equal(immediate.hidden,false,'file selection feedback must appear in the change event');
   assert.ok(immediate.text.includes(selectedFixture.name),'selected file name must appear immediately');
   assert.match(immediate.text,/Checking|Проверяем/,'the probing state must appear immediately');
   const feedbackTiming=await page.evaluate(()=>({delay:window.__audioQaFeedbackDelay,visible:window.__audioQaFeedbackVisible}));
   assert.equal(feedbackTiming.visible,true,'file feedback must be present synchronously in the change event');
   assert.ok(Number.isFinite(feedbackTiming.delay)&&feedbackTiming.delay<=100,`first file feedback DOM update must happen within 100 ms (measured ${feedbackTiming.delay} ms); Android QA must separately confirm the target device`);
   await page.waitForFunction(()=>{const el=document.querySelector('.audio-selection-feedback');if(!el||el.hidden)return false;const r=el.getBoundingClientRect();const headerBottom=document.querySelector('.site-header')?.getBoundingClientRect().bottom??0;return r.top>=headerBottom-2&&r.bottom<=innerHeight+1;},null,{timeout:5000});
   const feedbackRect=await page.locator('.audio-selection-feedback').evaluate(el=>{const r=el.getBoundingClientRect();const headerBottom=document.querySelector('.site-header')?.getBoundingClientRect().bottom??0;return {top:r.top,bottom:r.bottom,headerBottom};});
   const feedbackViewport=await page.evaluate(()=>window.innerHeight);
   assert.ok(feedbackRect.top>=feedbackRect.headerBottom-2&&feedbackRect.bottom<=feedbackViewport+1,`file confirmation must be visible after selection: ${JSON.stringify(feedbackRect)}`);
   await page.setViewportSize({width:375,height:812});
   await page.waitForFunction(s=>!document.querySelector(s).disabled,run,{timeout:30000});
   assert.ok((await page.locator('.audio-converter-panel').textContent()).includes(selectedFixture.name));
   await page.locator('.audio-selection-feedback').waitFor({state:'visible'});
   const feedbackText=await page.locator('.audio-selection-feedback').textContent();
   assert.ok(feedbackText.includes(selectedFixture.name));
   assert.match(feedbackText,selectedFixture.buffer.byteLength>=1024**2?/MiB/:/KiB/);
 }
 async function processAudio(run,result){
   await page.setViewportSize({width:375,height:320});
   await page.locator(run).evaluate(el=>el.scrollIntoView({block:'end',behavior:'auto'}));
   await page.locator(run).click();await page.locator(result).waitFor({state:'visible',timeout:60000});
   await page.waitForFunction(()=>{const el=document.querySelector('#audio-result-jump');if(!el||el.hidden)return false;const r=el.getBoundingClientRect();const headerBottom=document.querySelector('.site-header')?.getBoundingClientRect().bottom??0;return r.top>=headerBottom-2&&r.bottom<=innerHeight+1;},null,{timeout:5000});
   const readyAction=await page.locator('#audio-result-jump').evaluate(el=>{const r=el.getBoundingClientRect();const headerBottom=document.querySelector('.site-header')?.getBoundingClientRect().bottom??0;return {hidden:el.hidden,top:r.top,bottom:r.bottom,headerBottom};});
   assert.equal(readyAction.hidden,false,'the result action must be shown when the completed result is below the viewport');
   const viewportHeight=await page.evaluate(()=>window.innerHeight);
   assert.ok(readyAction.top>=readyAction.headerBottom-2&&readyAction.bottom<=viewportHeight+1,`result action must stay visible beside the launch controls: ${JSON.stringify(readyAction)}`);
   const readyStatus=page.locator('#audio-result-ready-status');
   assert.equal(await readyStatus.getAttribute('role'),'status');
   assert.equal(await readyStatus.getAttribute('aria-live'),'polite');
   assert.match(await page.locator('#audio-result-jump').textContent(),/готов|ready/i,'the visible action must also announce that the result is ready');
   await page.locator('#audio-result-jump').click();
   await page.setViewportSize({width:360,height:784});
   await page.locator(run).evaluate(el=>el.scrollIntoView({block:'end',behavior:'auto'}));
   await page.locator('#audio-result-jump').waitFor({state:'visible',timeout:5000});
   const ready360=await page.locator('#audio-result-jump').evaluate(el=>{const r=el.getBoundingClientRect();const headerBottom=document.querySelector('.site-header')?.getBoundingClientRect().bottom??0;return {hidden:el.hidden,top:r.top,bottom:r.bottom,headerBottom};});
   const height360=await page.evaluate(()=>window.innerHeight);
   assert.equal(ready360.hidden,false,'result action must remain available at 360px width');
   assert.ok(ready360.top>=ready360.headerBottom-2&&ready360.bottom<=height360+1,`result action must fit at 360px width: ${JSON.stringify(ready360)}`);
   await page.locator('#audio-result-jump').click();
   await page.setViewportSize({width:375,height:320});
   await page.evaluate(()=>window.scrollTo(0,0));
   await page.locator('#audio-result-jump').waitFor({state:'visible',timeout:5000});
   await page.locator('#audio-result-jump').click();
   await page.waitForFunction(selector=>{
     const panel=document.querySelector(selector);if(!panel)return false;
     const rect=panel.getBoundingClientRect();return rect.top<innerHeight&&rect.bottom>0;
   },result);
   const [panelTop,headerBottom]=await page.evaluate(selector=>{
     const panel=document.querySelector(selector);
     const header=document.querySelector('.site-header');
     return [panel?.getBoundingClientRect().top??-Infinity,header?.getBoundingClientRect().bottom??0];
   },result);
   assert.ok(panelTop>=headerBottom-2,'result heading must not be hidden under the sticky header');
   const downloadAction=page.locator(result).locator('button[id$="-download"],button[id$="-zip"]').first();
   const downloadBounds=await downloadAction.evaluate(el=>{const r=el.getBoundingClientRect();return {top:r.top,bottom:r.bottom};});
   assert.ok(Number.isFinite(downloadBounds.top),'completed result must expose a download control');
   const downloadViewportHeight=await page.evaluate(()=>innerHeight);
   const stickyHeaderBottom=await page.locator('.site-header').evaluate(el=>el.getBoundingClientRect().bottom);
   const downloadVisible=downloadBounds.top>=stickyHeaderBottom&&downloadBounds.bottom<=downloadViewportHeight;
   if(!downloadVisible)assert.equal(await page.locator('#audio-result-jump').isVisible(),true,'keep the result jump visible while the download control remains below the fold');
   await downloadAction.evaluate(el=>el.scrollIntoView({block:'start',behavior:'auto'}));
   await page.evaluate(()=>window.scrollBy(0,40));
   await page.waitForFunction(selector=>{
     const action=document.querySelector(selector);const header=document.querySelector('.site-header');
     if(!action||!header)return false;
     const actionTop=action.getBoundingClientRect().top,headerRect=header.getBoundingClientRect();
     return headerRect.bottom>0&&headerRect.top<innerHeight&&actionTop<headerRect.bottom;
   },result+' button[id$="-download"],'+result+' button[id$="-zip"]');
   await page.waitForFunction(()=>{const jump=document.querySelector('#audio-result-jump');return !!jump&&!jump.hidden;},null,{timeout:5000});
   assert.equal(await page.locator('#audio-result-jump').isVisible(),true,'keep the result jump while the sticky header covers the download control');
   await downloadAction.evaluate(el=>el.scrollIntoView({block:'center',behavior:'auto'}));
   await page.waitForFunction(()=>document.querySelector('#audio-result-jump')?.hidden===true,null,{timeout:5000});
   const preview=page.locator(result+' audio');
   if(await preview.count()){
     await preview.evaluate(audio=>{audio.preload='metadata';audio.load();});
     await page.waitForFunction(selector=>{
       const audio=document.querySelector(selector)?.querySelector('audio');
       return !!audio&&Number.isFinite(audio.duration)&&audio.duration>0;
     },result,{timeout:15000});
   }
   await page.setViewportSize({width:375,height:812});
   await checkAxe();
 }
 const oneMiBFixture={name:'one-mib.wav',mimeType:'audio/wav',buffer:wavOfBytes(1024*1024)};
 const elevenMiBFixture={name:'eleven-mib.wav',mimeType:'audio/wav',buffer:wavOfBytes(11*1024*1024,96000)};
 for(const inputFixture of [oneMiBFixture,elevenMiBFixture]){
   await prepare('convert','#audio-convert-run',inputFixture);
   await processAudio('#audio-convert-run','#audio-result');
 }
 await prepare('convert','#audio-convert-run');
 assert.equal(await page.locator('#audio-mp3-quality').isVisible(),false);
 await page.locator('#audio-output-format').selectOption('mp3');
 assert.equal(await page.locator('#audio-mp3-quality').isVisible(),true);
 assert.ok((await page.locator('#audio-mp3-bitrate').boundingBox()).height>=44);
 await processAudio('#audio-convert-run','#audio-result');
 await page.locator('#audio-mp3-bitrate').selectOption('320');assert.equal(await page.locator('#audio-result').isVisible(),false);
 await prepare('trim','#audio-trim-run');
 await page.setViewportSize({width:375,height:320});
 await page.evaluate(()=>{
   window.scrollTo(0,0);
   const start=document.querySelector('#audio-trim-start');
   const end=document.querySelector('#audio-trim-end');
   if(!start||!end)throw new Error('Trim range controls are missing');
   start.value='1.5';end.value='1';
   end.dispatchEvent(new Event('input',{bubbles:true}));
 });
 await page.waitForFunction(()=>{
   const warning=document.querySelector('#audio-trim-range-error');
   if(!warning?.textContent?.trim())return false;
   const rect=warning.getBoundingClientRect();
   const headerBottom=document.querySelector('.site-header')?.getBoundingClientRect().bottom??0;
   return rect.top>=headerBottom-2&&rect.bottom<=innerHeight+1;
 },null,{timeout:5000});
 await page.evaluate(()=>{
   const start=document.querySelector('#audio-trim-start');
   const end=document.querySelector('#audio-trim-end');
   if(!start||!end)return;
   start.value='0';end.value='2';
   end.dispatchEvent(new Event('input',{bubbles:true}));
 });
 await page.setViewportSize({width:375,height:812});
 await processAudio('#audio-trim-run','#audio-trim-result');
 await page.locator('#audio-trim-end').fill('1');assert.equal(await page.locator('#audio-trim-result').isVisible(),false);
 await prepare('ringtone','#audio-trim-run');await processAudio('#audio-trim-run','#audio-trim-result');
 await page.locator('#audio-ringtone-format').selectOption('m4r');assert.equal(await page.locator('#audio-trim-result').isVisible(),false);
 await prepare('split','#audio-split-run');await processAudio('#audio-split-run','#audio-split-result');
 const splitTempFiles=name==='webkit'?null:await page.evaluate(async()=>{
   if(typeof navigator.storage?.getDirectory!=='function')return null;
   const root=await navigator.storage.getDirectory();
   const directory=await root.getDirectoryHandle('goldlexx-audio-temp',{create:false}).catch(()=>null);
   if(!directory)return [];
   const remaining=[];
   for await(const [name,handle] of directory.entries())if(handle.kind==='file'&&name.startsWith('job-'))remaining.push(name);
   return remaining;
 });
 if(splitTempFiles!==null)assert.deepEqual(splitTempFiles,[],'completed small split results must not leave OPFS job files behind');
 const [splitDownload]=await Promise.all([page.waitForEvent('download'),page.locator('#audio-split-zip').click()]);
 assert.match(splitDownload.suggestedFilename(),/\.zip$/i);
 await page.locator('#audio-file').setInputFiles(fixture);
 await page.waitForFunction(selector=>!document.querySelector(selector).disabled,'#audio-split-run',{timeout:30000});
 await processAudio('#audio-split-run','#audio-split-result');
 const splitTempFilesRepeat=name==='webkit'?null:await page.evaluate(async()=>{
   if(typeof navigator.storage?.getDirectory!=='function')return null;
   const root=await navigator.storage.getDirectory();
   const directory=await root.getDirectoryHandle('goldlexx-audio-temp',{create:false}).catch(()=>null);
   if(!directory)return [];
   const remaining=[];
   for await(const [name,handle] of directory.entries())if(handle.kind==='file'&&name.startsWith('job-'))remaining.push(name);
   return remaining;
 });
 if(splitTempFilesRepeat!==null)assert.deepEqual(splitTempFilesRepeat,[],'repeating split must not accumulate OPFS job WAV files');
 const splitZipPath=await splitDownload.path();
 assert.ok(splitZipPath&&(await stat(splitZipPath)).size>100,'ZIP must contain the split result data after OPFS cleanup');
 await page.locator('#audio-split-value').fill('3');assert.equal(await page.locator('#audio-split-result').isVisible(),false);
 const oversizeDir=await mkdtemp(join(tmpdir(),'goldlexx-a22-split-'));
 try{
   const oversize=join(oversizeDir,'oversize.wav');const fd=await open(oversize,'w');await fd.truncate(128*1024*1024+1);await fd.close();
   await page.locator('#audio-file').setInputFiles(oversize);
   await page.locator('#audio-status[data-state="error"]').waitFor();
   assert.match(await page.locator('#audio-status').textContent(),/128\s*МиБ/);
 }finally{await rm(oversizeDir,{recursive:true,force:true});}
 await prepare('speed','#audio-speed-run');await processAudio('#audio-speed-run','#audio-speed-result');
 await page.locator('[data-speed-preset="1.5"]').click();assert.equal(await page.locator('#audio-speed-result').isVisible(),false);
 await prepare('volume','#audio-volume-run');await processAudio('#audio-volume-run','#audio-volume-result');
 await page.locator('#audio-volume-mode-normalize').check();assert.equal(await page.locator('#audio-volume-result').isVisible(),false);
 await page.goto(origin+'/merge/',{waitUntil:'domcontentloaded'});
 const bytes=[...fixture.buffer];
 await drop(page.locator('.audio-file-picker'),[{name:fixture.name,mimeType:fixture.mimeType,bytes},{name:'second.wav',mimeType:fixture.mimeType,bytes}]);
 await page.waitForFunction(()=>!document.querySelector('#audio-merge-run').disabled,null,{timeout:30000});
 const rows=page.locator('#audio-merge-list .audio-merge-item');
 assert.equal(await rows.first().locator('button').first().isDisabled(),true);
 assert.equal(await rows.last().locator('button').nth(1).isDisabled(),true);
 await processAudio('#audio-merge-run','#audio-merge-result');
 await rows.first().locator('button').nth(1).click();
 assert.equal(await page.locator('#audio-merge-result').isVisible(),false);
 assert.equal(await rows.first().locator('strong').textContent(),'second.wav');
 await mkdir('qa-results/a22',{recursive:true});
 await page.screenshot({path:'qa-results/a22/'+name+'-merge-mobile.png',fullPage:true});
 async function checkPickerCopy(lang){
   await page.goto(origin+(lang==='en'?'/en/convert/':'/convert/'),{waitUntil:'domcontentloaded'});
   await page.setViewportSize({width:360,height:320});
   const mobileHint=page.locator('.audio-drop-hint__mobile').first();
   assert.equal(await mobileHint.isVisible(),true,lang+' mobile picker hint must be visible');
   assert.match(await mobileHint.textContent(),/Нажмите|Tap/,lang+' mobile picker hint must explain touch selection');
   const sizeHint=await page.locator('.audio-file-picker small').first().textContent();
   assert.match(sizeHint,/128\s*(МиБ|MiB)/,lang+' picker hint must use explicit MiB input units');
   await page.locator('#audio-file').setInputFiles({name:'one-mib.wav',mimeType:'audio/wav',buffer:Buffer.alloc(1024*1024)});
   await page.locator('.audio-selection-feedback').waitFor({state:'visible',timeout:5000});
   const feedback=await page.locator('.audio-selection-feedback').textContent();
   assert.match(feedback,/1[.,]0 MiB/,lang+' selected-file size must use MiB');
 }
 await checkPickerCopy('ru');
 await checkPickerCopy('en');
 async function checkFooter(lang,width,theme,fontSize){
   await page.goto(origin+(lang==='en'?'/en/':'/'),{waitUntil:'domcontentloaded'});
   await page.setViewportSize({width,height:900});
   await page.evaluate(({theme,size})=>{document.documentElement.dataset.theme=theme;document.documentElement.style.fontSize=size;},{theme,size:fontSize});
   await page.locator('.site-footer').scrollIntoViewIfNeeded();
   const metrics=await page.evaluate(()=>{
     const nav=document.querySelector('.site-footer__nav');
     const support=document.querySelector('.site-footer__nav .support-btn');
     const licenses=document.querySelector('#fnav-licenses');
     if(!nav||!support||!licenses)throw new Error('Footer elements are missing');
     const n=nav.getBoundingClientRect(),s=support.getBoundingClientRect(),l=licenses.getBoundingClientRect();
     return {leftDelta:s.left-n.left,supportTop:s.top,licenseTop:l.top,supportHeight:s.height,scrollWidth:document.documentElement.scrollWidth,innerWidth};
   });
   assert.ok(Math.abs(metrics.leftDelta)<=1,`support button must align with the footer link group at ${lang}/${width}/${theme}/${fontSize}: ${JSON.stringify(metrics)}`);
   assert.ok(metrics.supportTop>metrics.licenseTop,'support button must occupy its own row below service links');
   assert.ok(metrics.supportHeight>=44,'support button must retain a 44px touch target');
   assert.ok(metrics.scrollWidth<=metrics.innerWidth+1,'footer must not cause horizontal overflow');
 }
 for(const lang of ['ru','en'])for(const width of [360,411])for(const theme of ['light','dark'])await checkFooter(lang,width,theme,'150%');
 await page.goto(origin+'/',{waitUntil:'domcontentloaded'});
 await page.waitForFunction(async()=>{
   try{
     if(typeof navigator.storage?.getDirectory!=='function')return true;
     const root=await navigator.storage.getDirectory();
     const directory=await root.getDirectoryHandle('goldlexx-audio-temp',{create:false}).catch(()=>null);
     if(!directory)return true;
     for await(const [name,handle] of directory.entries())if(handle.kind==='file'&&name.startsWith('job-'))return false;
     return true;
   }catch{return true;}
 },null,{timeout:10000});
 await page.screenshot({path:'qa-results/a22/'+name+'-catalog-mobile.png',fullPage:true});
 assert.deepEqual(external,[]);assert.deepEqual(uploads,[]);assert.deepEqual(errors,[]);
 console.log('A22 '+name+': 34 localized routes, 6 widths, immediate file feedback, visible result action, footer alignment, OPFS snapshot cleanup, theme/WCAG checks and processing regressions passed');
}finally{await browser?.close();server.kill('SIGTERM');}
