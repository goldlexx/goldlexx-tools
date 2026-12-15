import assert from 'node:assert/strict';
import {countText,compareText,MAX_TEXT_LENGTH,MAX_DIFF_LINES} from '../src/documents/text-core.ts';
import {documentCatalogItems,renderDocumentHtml} from '../src/documents/catalog.ts';
import {readFile} from 'node:fs/promises';
import {cropBox} from '../src/documents/crop-core.ts';
const box={x:10,y:20,width:200,height:300},m={left:10,right:0,top:0,bottom:0};
assert.deepEqual(cropBox(box,0,m),{x:30,y:20,width:180,height:300});
assert.deepEqual(cropBox(box,90,m),{x:10,y:50,width:200,height:270});
assert.deepEqual(cropBox(box,180,m),{x:10,y:20,width:180,height:300});
assert.deepEqual(cropBox(box,270,m),{x:10,y:20,width:200,height:270});
assert.throws(()=>cropBox(box,0,{...m,left:0}),RangeError);
assert.throws(()=>cropBox(box,0,{...m,left:45,right:45}),RangeError);
import {printBlocks,inlineParts,MAX_PRINT_LENGTH,MAX_PRINT_LINES} from '../src/documents/print-core.ts';
assert.deepEqual(printBlocks('Привет\r\nWorld',false),[{kind:'plain',text:'Привет\nWorld'}]);
assert.deepEqual(printBlocks('# Title\n\n- A\n- B\n\n> quote',true),[{kind:'heading',text:'Title',level:1},{kind:'ul',text:'',items:['A','B']},{kind:'quote',text:'quote'}]);
assert.deepEqual(inlineParts('**bold** and *italic*'),[{kind:'strong',text:'bold'},{kind:'text',text:' and '},{kind:'em',text:'italic'}]);
assert.deepEqual(printBlocks('<img src="https://invalid.example/a">',true),[{kind:'paragraph',text:'<img src="https://invalid.example/a">'}]);
assert.throws(()=>printBlocks('x'.repeat(MAX_PRINT_LENGTH+1),true),RangeError);
assert.throws(()=>printBlocks('x\n'.repeat(MAX_PRINT_LINES),true),RangeError);
assert.deepEqual(countText('','ru'),{words:0,characters:0,withoutSpaces:0,lines:0});
assert.deepEqual(countText('Привет мир!\r\n😀','ru'),{words:2,characters:13,withoutSpaces:11,lines:2});
assert.deepEqual(countText('one two','en'),{words:2,characters:7,withoutSpaces:6,lines:1});
assert.deepEqual(compareText('a\r\nb','a\nc'),[{kind:'same',text:'a'},{kind:'remove',text:'b'},{kind:'add',text:'c'}]);
assert.deepEqual(compareText('','<script>'),[{kind:'add',text:'<script>'}]);
assert.deepEqual(compareText('x\nx','x'),[{kind:'same',text:'x'},{kind:'remove',text:'x'}]);
assert.throws(()=>compareText('a\n'.repeat(MAX_DIFF_LINES),''),RangeError);
assert.throws(()=>countText('x'.repeat(MAX_TEXT_LENGTH+1),'en'),RangeError);
const large=Array.from({length:MAX_DIFF_LINES},(_,i)=>'line '+i).join('\n');
assert.equal(compareText(large,large).length,MAX_DIFF_LINES);
const template=await readFile(new URL('../documents.html',import.meta.url),'utf8');
for(const lang of ['ru','en']){
 const docs=documentCatalogItems(lang,'/');assert.equal(docs[0].id,'word-counter');assert.equal(docs[5].id,'text-compare');
 for(const id of ['word-counter','text-compare','markdown-to-pdf','txt-to-pdf']){
  const html=renderDocumentHtml(template,lang,'/','https://docs.goldlexx.ru',id);
  assert.ok(html.includes('data-document-tool="'+id+'"'));
  assert.ok(html.includes('rel="canonical" href="https://docs.goldlexx.ru/'+(lang==='en'?'en/':'')+'documents/'+id+'/"'));
  assert.ok(html.includes('hreflang="en" href="https://docs.goldlexx.ru/en/documents/'+id+'/"'));
  assert.ok(html.includes('id="text-before"'));
  assert.ok(html.includes('Content-Security-Policy'));
  assert.doesNotMatch(html,/mc\.yandex|metrika/);
 }
}
console.log('Text tools: Unicode, line diff, limits, catalog and static routes passed');
