import { readFile, writeFile, mkdir, rm, readdir } from 'node:fs/promises';
import { base, includeAudio, outDir } from './base.mjs';
import { renderAudioHtml } from '../src/audio/catalog.ts';
if (!includeAudio) throw new Error('Audio static build must run in audio mode');
const dist = new URL('../'+outDir+'/',import.meta.url);
const template=await readFile(new URL('audio.html',dist),'utf8');
for(const lang of ['ru','en']){
  const dir=lang==='en'?'en/':'';
  await mkdir(new URL(dir,dist),{recursive:true});
  await writeFile(new URL(dir+'index.html',dist),renderAudioHtml(template,lang,base));
}
await writeFile(new URL('404.html',dist),renderAudioHtml(template,'ru',base,true));
// The preview is never indexed and never stages photo/document codecs or assets.
await writeFile(new URL('robots.txt',dist),'User-agent: *\nDisallow: /\n');
for(const name of await readdir(dist)){
  if(/^og-.*\.png$/.test(name)||['audio.html','pdf-engines','sitemap.xml','sw.js','.vite'].includes(name)){
    await rm(new URL(name,dist),{recursive:true,force:true});
  }
}
const fontLicense=await readFile(new URL('fonts/manrope-LICENSE.txt',dist),'utf8');
await writeFile(new URL('THIRD-PARTY-NOTICES.txt',dist),'AUDIO TOOLS — internal A1 preview\nNo audio codecs are distributed by this preview.\n\nManrope font license\n'+fontLicense);
