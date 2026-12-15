import {mkdir,readFile,writeFile,readdir,copyFile,cp} from 'node:fs/promises';
import {resolve,join,dirname} from 'node:path';
import {createHash} from 'node:crypto';
const exp=resolve('experiments/ocr'),modules=join(exp,'node_modules'),dest=resolve('qa-results/ocr/site'),assets=join(dest,'ocr-assets');
await mkdir(join(assets,'core'),{recursive:true});await mkdir(join(assets,'lang'),{recursive:true});
const entries=[];
async function copy(src,rel){
 const dst=join(dest,rel);await mkdir(dirname(dst),{recursive:true});await copyFile(src,dst);
 const bytes=await readFile(dst);entries.push({path:rel,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')});
}
for(const [name,version] of Object.entries(JSON.parse(await readFile(join(exp,'package.json'),'utf8')).dependencies)){
 const pkg=JSON.parse(await readFile(join(modules,name,'package.json'),'utf8'));if(pkg.version!==version)throw Error('version mismatch '+name);
}
for(const file of ['tesseract.min.js','worker.min.js'])await copy(join(modules,'tesseract.js/dist',file),'ocr-assets/'+file);
for(const file of await readdir(join(modules,'tesseract.js-core')))if(/^tesseract-core.*\.wasm(?:\.js)?$/.test(file))await copy(join(modules,'tesseract.js-core',file),'ocr-assets/core/'+file);
if(!entries.some(x=>x.path.endsWith('tesseract-core-lstm.wasm.js')))throw Error('missing LSTM core');
for(const lang of ['eng','rus'])await copy(join(modules,'@tesseract.js-data',lang,'4.0.0_best_int',lang+'.traineddata.gz'),'ocr-assets/lang/'+lang+'.traineddata.gz');
const expected=JSON.parse(await readFile(join(exp,'candidate-assets.json'),'utf8'));
const actual=entries.filter(x=>x.path.startsWith('ocr-assets/')).sort((a,b)=>a.path.localeCompare(b.path));
if(JSON.stringify(actual)!==JSON.stringify(expected))throw Error('OCR candidate asset bytes changed; review before updating the recorded baseline');
await cp(resolve('public/pdf-engines/pdfjs'),join(dest,'pdfjs'),{recursive:true});
await copy(join(exp,'ocr-browser.mjs'),'ocr-browser.mjs');await copy(join(exp,'fixture.html'),'index.html');
await writeFile(resolve('qa-results/ocr/assets.json'),JSON.stringify(entries.sort((a,b)=>a.path.localeCompare(b.path)),null,2));
await copyFile(join(exp,'package-lock.json'),resolve('qa-results/ocr/experimental-package-lock.json'));
console.log('OCR candidate assets: '+entries.length+'; '+entries.reduce((n,x)=>n+x.bytes,0)+' bytes');
