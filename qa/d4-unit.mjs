import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {validPassword,validateProtection,generateOwnerPassword,targetBytes} from '../src/documents/security-settings.ts';
import {compressionSummary} from '../src/documents/compression-copy.ts';
import {jpegMarkerGuard,stripCanvasIcc,unwrapJpeg} from '../src/documents/compression-guards.ts';
import {securityDocumentIds,activeDocumentIds,plannedDocumentTools,documentToolPath} from '../src/documents/registry.ts';
import {renderDocumentHtml} from '../src/documents/catalog.ts';
import {safeArtifactName} from '../src/documents/contracts.ts';
let n=0;const test=(name,fn)=>{fn();console.log('PASS',name);n++;};
test('long PDF download names retain their extension',()=>assert.equal(safeArtifactName('а'.repeat(170)+'.pdf'),'а'.repeat(156)+'.pdf'));
for(const s of ['a',' пароль ','Привет😀','я'.repeat(63)+'x','😀'.repeat(31)+'abc'])test('valid password '+new TextEncoder().encode(s).length+' bytes',()=>assert.equal(validPassword(s),s));
for(const s of ['', 'я'.repeat(64),'😀'.repeat(32),'\0','\ud800','\udc00','a\nb','a\rb'])test('invalid password rejected '+JSON.stringify(s).slice(0,20),()=>assert.throws(()=>validPassword(s),{code:'password-invalid'}));
test('empty opening password supported only for explicit unlock',()=>assert.equal(validPassword('',true),''));
test('same or missing owner password rejected',()=>{assert.throws(()=>validateProtection('x','x'),{code:'password-invalid'});assert.throws(()=>validateProtection('x',''),{code:'password-invalid'});});
test('owner password 192 random bits encoded as hex',()=>{const a=generateOwnerPassword(),b=generateOwnerPassword();assert.match(a,/^[0-9a-f]{48}$/);assert.notEqual(a,b);});
for(const [v,u,expected] of [['1.25','KiB',1280],['0.5','MiB',524288],['0,5','MiB',524288],['0.0009765625','KiB',1],['64','MiB',67108864],['1.0009765625','KiB',1025],['34.501953125','KiB',35330],['.5','KiB',512],['0.999999999999','KiB',1023]])test('exact target '+v+' '+u,()=>assert.equal(targetBytes(v,u),expected));
test('256 MiB target accepted',()=>assert.equal(targetBytes('256','MiB'),256*1024*1024));
for(const [v,u] of [['','KiB'],['0','KiB'],['-1','KiB'],['NaN','MiB'],['1e2','KiB'],['0.0001','KiB'],['256.000001','MiB'],['1','MB'],['1.2.3','KiB'],['1e9999','MiB']])test('invalid target '+v+' '+u,()=>assert.throws(()=>targetBytes(v,u),{code:'invalid-target'}));
test('JPEG header guards unknown and ICC APP2',()=>{assert.equal(jpegMarkerGuard(Uint8Array.from([0,0])),'JPEG_STREAM_UNKNOWN');assert.equal(jpegMarkerGuard(Uint8Array.from([255,216,255,218])),null);const icc=Uint8Array.from([255,216,255,226,0,14,...Buffer.from('ICC_PROFILE\0'),255,218]);assert.equal(jpegMarkerGuard(icc),'JPEG_EMBEDDED_ICC');});
test('JPEG wrappers decode ASCIIHex, ASCII85 partial groups and zero groups',()=>{
 const jpeg=Buffer.from([255,216,255,218]);
 assert.deepEqual(Buffer.from(unwrapJpeg(Buffer.from('ff d8 fF DA>'),'/ASCIIHexDecode')),jpeg);
 assert.deepEqual(Buffer.from(unwrapJpeg(Buffer.from('87cURD]j7BEbo80~>'),'/ASCII85Decode')).toString(),'Hello world!');
 assert.deepEqual(Buffer.from(unwrapJpeg(Buffer.from('z!!~>'),'/ASCII85Decode')),Buffer.alloc(5));
 assert.equal(unwrapJpeg(Buffer.from('!z~>'),'/ASCII85Decode'),undefined);
});
test('only Canvas-generated ICC is stripped, preserving the JPEG payload',()=>{
 const scan=Buffer.from([255,218,0,8,1,2,3,4,5,6,255,217]);
 const input=Buffer.concat([Buffer.from([255,216,255,226,0,14]),Buffer.from('ICC_PROFILE\0'),scan]);
 assert.equal(jpegMarkerGuard(input),'JPEG_EMBEDDED_ICC');
 assert.deepEqual(Buffer.from(stripCanvasIcc(input)),Buffer.concat([Buffer.from([255,216]),scan]));
});
for(const lang of ['ru','en'])test('truthful unmet summary '+lang,()=>{const summary=compressionSummary({originalBytes:1000,resultBytes:600,profile:'structural',status:'unreachable',targetBytes:500,imageGuards:['COLORSPACE'],attempts:[]},lang);assert.match(summary.status,lang==='ru'?/недостижима/:/cannot be reached/);assert(summary.details.some(x=>x.includes('600')));assert(summary.details.some(x=>x.includes('400')));assert(summary.details.some(x=>x.includes('ICC')));});
const template=await readFile('documents.html','utf8');for(const lang of ['ru','en'])for(const base of ['/','/image-tools/'])test(`private D4 SSR ${lang} ${base}`,()=>{assert.equal(activeDocumentIds.length,14);assert.equal(plannedDocumentTools.length,0);for(const id of securityDocumentIds){const html=renderDocumentHtml(template,lang,base,'https://tools.goldlexx.ru',id);assert(html.includes('Content-Security-Policy'));assert(html.includes('no-referrer'));assert(html.includes(`data-document-tool="${id}"`));assert(html.includes('https://tools.goldlexx.ru'+base.slice(0,-1)+documentToolPath(id,lang)));}});
const hashes=JSON.parse(await readFile('qa/fixtures/d4/SHA256.json','utf8'));for(const [file,hash] of Object.entries(hashes)){const actual=createHash('sha256').update(await readFile('qa/fixtures/d4/'+file)).digest('hex');test('fixture SHA256 '+file,()=>assert.equal(actual,hash));}
// The transport is synthetic only to control time. QPDF content tests run
// separately in d4-engine and the browser suite.
const {mock}=await import('node:test');
const {DocumentDispatcher}=await import('../src/documents/dispatcher.ts');
async function deadlineCase(name,operation,check){
  mock.timers.enable({apis:['setTimeout']});
  let transport;
  const dispatcher=new DocumentDispatcher(()=>transport={postMessage(){},terminate(){this.terminated=true;}});
  try{
    const pending=dispatcher.run({id:'deadline',operation,files:[],options:{}}),expired=assert.rejects(pending,{code:'timeout'});
    const progress=(completed,total=null)=>transport.onmessage?.({data:{id:'deadline',type:'progress',progress:{stage:'verify',completed,total}}});
    check(progress,ms=>mock.timers.tick(ms),dispatcher);
    assert(!dispatcher.busy&&transport.terminated);await expired;n++;console.log('PASS',name);
  }finally{dispatcher.dispose();mock.timers.reset();}
}
await deadlineCase('stalled PDF verification expires despite repeated, regressing and changed-total events','pdf-compress',(p,t,d)=>{
  t(100000);p(3);t(50000);p(3,10);p(2);t(69999);assert(d.busy);t(1);
});
await deadlineCase('real PDF progress extends the idle deadline but not the hard deadline','pdf-compress-target',(p,t,d)=>{
  for(let i=1;i<=3;i++){t(100000);p(i);assert(d.busy);}
  t(59999);assert(d.busy);t(1);
});
await deadlineCase('unrelated documents have a 120-second deadline','inspect',(p,t,d)=>{
  t(100000);p(1);t(19999);assert(d.busy);t(1);
});
console.log(`D4 unit: ${n} PASS`);
