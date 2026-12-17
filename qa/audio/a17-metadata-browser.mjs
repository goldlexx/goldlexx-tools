import assert from 'node:assert/strict';
import {spawn,execFileSync} from 'node:child_process';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServer} from 'node:net';
import {once} from 'node:events';
import {setTimeout as sleep} from 'node:timers/promises';
import {chromium} from 'playwright';
import {readMp3Metadata,writeMp3Metadata} from '../../src/audio/id3.ts';
const socket=createServer();socket.listen(0,'127.0.0.1');await once(socket,'listening');
const port=String(socket.address().port);await new Promise((resolve,reject)=>socket.close(e=>e?reject(e):resolve()));
const origin='http://127.0.0.1:'+port,dir=await mkdtemp(join(tmpdir(),'goldlexx-id3-'));
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--host','127.0.0.1','--port',port,'--strictPort'],{stdio:['ignore','pipe','pipe'],env:process.env});
let serverLog='';server.stdout.on('data',d=>serverLog+=d);server.stderr.on('data',d=>serverLog+=d);
let browser;
try{
  const path=join(dir,'fixture.mp3');
  execFileSync('ffmpeg',['-hide_banner','-loglevel','error','-y','-f','lavfi','-i','sine=frequency=440:sample_rate=48000:duration=1.2','-ac','2','-c:a','libmp3lame','-b:a','128k','-id3v2_version','3','-metadata','title=Old title','-metadata','artist=Old artist','-metadata','comment=Keep this comment',path],{stdio:'pipe'});
  const input=await readFile(path),source=new Blob([input],{type:'audio/mpeg'});
  const before=await readMp3Metadata(source);
  assert.equal(before.fields.title,'Old title');assert.equal(before.fields.artist,'Old artist');
  // No changes preserve the whole original, including padding and tag encodings.
  assert.deepEqual(Buffer.from(await writeMp3Metadata(source,before,before.fields,undefined).arrayBuffer()),input);
  // Construct an ID3v2.4 multi-value artist frame plus a duplicate. Editing title
  // must not normalize or collapse either unchanged artist frame.
  const textFrame=(id,payload)=>{const h=Buffer.alloc(10);h.write(id);h[7]=payload.length;return Buffer.concat([h,payload]);};
  const artist1=textFrame('TPE1',Buffer.from([3,65,0,66]));
  const artist2=textFrame('TPE1',Buffer.from([3,67]));
  const title=textFrame('TIT2',Buffer.from([3,79,108,100]));
  const tag=Buffer.concat([artist1,artist2,title,Buffer.alloc(16)]);
  const header=Buffer.from([73,68,51,4,0,0,0,0,0,tag.length]);
  const multiBytes=Buffer.concat([header,tag,input.subarray(before.audioOffset)]);
  const multiBlob=new Blob([multiBytes]),multi=await readMp3Metadata(multiBlob);
  assert.equal(multi.fields.artist,'A / B');
  const edited=writeMp3Metadata(multiBlob,multi,{...multi.fields,title:'Changed'},undefined);
  const parsed=await readMp3Metadata(edited);
  assert.equal(parsed.fields.title,'Changed');
  assert.deepEqual(parsed.frames.filter(f=>f.id==='TPE1').map(f=>Buffer.from(f.raw)),[artist1,artist2]);
  assert.deepEqual(Buffer.from(await edited.slice(parsed.audioOffset).arrayBuffer()),input.subarray(before.audioOffset));
  let ready=false,lastError='';
  for(let i=0;i<120;i++){try{const response=await fetch(origin+'/metadata/');if(response.ok){ready=true;break;}lastError='HTTP '+response.status;}catch(e){lastError=String(e);}if(server.exitCode!==null)break;await sleep(250);}
  assert.ok(ready,'Metadata preview unavailable: '+lastError+'\\n'+serverLog);
  browser=await chromium.launch({headless:true,args:['--no-sandbox']});
  const page=await browser.newPage({acceptDownloads:true}),external=[],uploads=[];
  page.on('request',r=>{if(new URL(r.url()).origin!==origin)external.push(r.url());if(!['GET','HEAD'].includes(r.method()))uploads.push(r.method());});
  await page.goto(origin+'/metadata/',{waitUntil:'networkidle'});
  await page.locator('#audio-file').setInputFiles({name:'fixture.mp3',mimeType:'audio/mpeg',buffer:input});
  await page.waitForFunction(()=>!document.querySelector('#audio-metadata-run').disabled);
  assert.equal(await page.locator('#audio-metadata-source').textContent(),'fixture.mp3');
  assert.doesNotMatch(await page.locator('#audio-status').textContent(),/fixture\.mp3/);
  assert.equal(await page.locator('#audio-meta-title').inputValue(),'Old title');
  assert.equal(await page.locator('#audio-meta-artist').inputValue(),'Old artist');
  const fields={title:'Новая песня',artist:'Исполнитель',album:'Альбом',year:'2026',track:'2/10',genre:'Rock'};
  for(const [key,value] of Object.entries(fields))await page.locator('#audio-meta-'+key).fill(value);
  const png=Buffer.from(await page.evaluate(()=>{const canvas=document.createElement('canvas');canvas.width=16;canvas.height=16;const ctx=canvas.getContext('2d');ctx.fillStyle='#336699';ctx.fillRect(0,0,16,16);return Array.from(Uint8Array.from(atob(canvas.toDataURL('image/png').split(',')[1]),c=>c.charCodeAt(0)));}));
  await page.locator('#audio-cover-file').setInputFiles({name:'cover.png',mimeType:'image/png',buffer:png});
  await page.locator('#audio-cover-preview').waitFor({state:'visible'});
  await page.evaluate(()=>document.querySelector('[data-audio-tool="metadata"]').addEventListener('audio:metadata-result',e=>{window.__metadata=e.detail;}));
  await page.locator('#audio-metadata-run').click();
  await page.locator('#audio-metadata-result').waitFor({state:'visible'});
  const result=Buffer.from(await page.evaluate(async()=>Array.from(new Uint8Array(await window.__metadata.blob.arrayBuffer()))));
  const resultBlob=new Blob([result],{type:'audio/mpeg'}),after=await readMp3Metadata(resultBlob);
  assert.deepEqual(after.fields,fields);assert.equal(after.cover.mime,'image/png');assert.deepEqual(Buffer.from(after.cover.bytes),png);
  assert.deepEqual(result.subarray(after.audioOffset),input.subarray(before.audioOffset),'MPEG audio must be byte-identical');
  for(const f of before.frames.filter(f=>!['TIT2','TPE1','TALB','TYER','TRCK','TCON','APIC'].includes(f.id)))assert.ok(after.frames.some(g=>g.id===f.id&&Buffer.from(g.raw).equals(Buffer.from(f.raw))),'untouched frame preserved: '+f.id);
  const dl=page.waitForEvent('download');await page.locator('#audio-metadata-download').click();assert.equal((await dl).suggestedFilename(),'fixture-tags.mp3');
  for (const edit of [()=>page.locator('#audio-meta-title').fill('Revised title'),()=>page.locator('#audio-cover-remove').click()]) {
    await edit();
    assert.equal(await page.locator('#audio-metadata-result').isVisible(),false);
    assert.match(await page.locator('#audio-status').textContent(),/Изменения не сохранены/);
    await page.locator('#audio-metadata-run').click();
    assert.match(await page.locator('#audio-status').textContent(),/Теги сохранены/);
  }
  const removed=new Blob([Buffer.from(await page.evaluate(async()=>Array.from(new Uint8Array(await window.__metadata.blob.arrayBuffer()))))]);
  assert.equal((await readMp3Metadata(removed)).cover,null);
  await page.locator('#audio-file').setInputFiles({name:'bad.mp3',mimeType:'audio/mpeg',buffer:Buffer.from('not an audio file')});
  await page.waitForFunction(()=>document.querySelector('#audio-status').dataset.state==='error');
  assert.equal(await page.locator('#audio-metadata-run').isDisabled(),true);
  // Additional roundtrip: ID3v2.4 UTF-8, no re-encoding.
  const untagged=new Blob([input.subarray(before.audioOffset)]);
  const bare=await readMp3Metadata(untagged);
  const v4=writeMp3Metadata(untagged,{...bare,version:4},fields,{mime:'image/png',bytes:png});
  const v4read=await readMp3Metadata(v4);assert.equal(v4read.version,4);assert.deepEqual(v4read.fields,fields);
  assert.deepEqual(Buffer.from(await v4.slice(v4read.audioOffset).arrayBuffer()),input.subarray(before.audioOffset));
  assert.deepEqual(external,[]);assert.deepEqual(uploads,[]);
  console.log('AUDIO A17 MP3 tags: ID3v2.3/v2.4, Unicode, cover, byte-identical audio, untouched frames, download and privacy passed');
}finally{await browser?.close();server.kill('SIGTERM');await rm(dir,{recursive:true,force:true});}
