import { createHash } from 'node:crypto';
import { readFile, writeFile, mkdir, rm, readdir } from 'node:fs/promises';
import { base, includeAudio, outDir, siteOrigin } from './base.mjs';
import { renderAudioHtml } from '../src/audio/catalog.ts';
import { audioTools } from '../src/audio/registry.ts';

if (!includeAudio) throw new Error('Audio static build must run in audio mode');
const dist = new URL('../'+outDir+'/',import.meta.url);
const template=await readFile(new URL('audio.html',dist),'utf8');
const production=process.env.AUDIO_PRODUCTION==='true' && process.env.IMAGE_TOOLS_PREVIEW !== 'true';
const routes=['',...audioTools.flatMap(tool=>tool.route?[tool.route+'/']:[])];
const sitemapEntries=[];
for(const lang of ['ru','en']){
  const prefix=lang==='en'?'en/':'';
  for(const route of routes){
    const rel=prefix+route;
    await mkdir(new URL(rel||'./',dist),{recursive:true});
    const tool=route?route.slice(0,-1):undefined;
    await writeFile(new URL(rel+'index.html',dist),renderAudioHtml(template,lang,base,false,tool,production,siteOrigin));
    sitemapEntries.push({path:base.slice(0,-1)+'/'+rel,file:rel+'index.html'});
  }
}
import { buildFormats } from './format-landings.mjs';
sitemapEntries.push(...await buildFormats('audio',dist,base,siteOrigin,production));
await writeFile(new URL('404.html',dist),renderAudioHtml(template,'ru',base,true,undefined,false,siteOrigin));

const robots=production
  ? 'User-agent: *\nAllow: /\n\nSitemap: '+siteOrigin+base+'sitemap.xml\n'
  : 'User-agent: *\nDisallow: /\n';
await writeFile(new URL('robots.txt',dist),robots);

if(production){
  const entries=sitemapEntries.map(({path})=>{
    const route=path.slice(base.length).startsWith('en/')?path.slice(base.length+3):path.slice(base.length);
    const ruPath=base.slice(0,-1)+'/'+route;
    const enPath=base.slice(0,-1)+'/en/'+route;
    const loc=siteOrigin+path;
    return '  <url>\n'+
      '    <loc>'+loc+'</loc>\n'+
      '    <priority>'+(path==='/'||path==='/en/'?'1.0':'0.8')+'</priority>\n'+
      '    <xhtml:link rel="alternate" hreflang="ru" href="'+siteOrigin+ruPath+'"/>\n'+
      '    <xhtml:link rel="alternate" hreflang="en" href="'+siteOrigin+enPath+'"/>\n'+
      '    <xhtml:link rel="alternate" hreflang="x-default" href="'+siteOrigin+ruPath+'"/>\n'+
      '  </url>';
  }).join('\n');
  await writeFile(new URL('sitemap.xml',dist),
    '<?xml version="1.0" encoding="UTF-8"?>\n'+
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n'+
    entries+'\n</urlset>\n');
}else{
  await rm(new URL('sitemap.xml',dist),{force:true});
}

for(const name of await readdir(dist)){
  if(/^og-.*\.png$/.test(name)||['audio.html','pdf-engines','.vite'].includes(name)){
    await rm(new URL(name,dist),{recursive:true,force:true});
  }
}
const mp3Package = new URL('../node_modules/@mediabunny/mp3-encoder/',import.meta.url);
async function readLicenseTree(root, prefix='') {
  const entries = [];
  for (const entry of await readdir(root,{withFileTypes:true})) {
    if(entry.isDirectory())entries.push(...await readLicenseTree(new URL(entry.name+'/',root),prefix+entry.name+'/'));
    else if(entry.isFile())entries.push(prefix+entry.name+'\n'+await readFile(new URL(entry.name,root),'utf8'));
  }
  return entries;
}
const mp3LicenseFiles = (await readdir(mp3Package)).filter(name=>/^licen[cs]e(?:\..*)?$/i.test(name));
const mp3LicenseTexts=await Promise.all(mp3LicenseFiles.map(name=>readFile(new URL(name,mp3Package),'utf8')));
const lameLicenseTexts=await readLicenseTree(new URL('licenses/lame/',mp3Package),'lame/');
if(!mp3LicenseTexts.length||!lameLicenseTexts.length)throw new Error('MP3 encoder license materials missing');
const flacPackage=new URL('../node_modules/@mediabunny/flac-encoder/',import.meta.url);
const flacLicenseFiles=(await readdir(flacPackage)).filter(name=>/^licen[cs]e(?:\..*)?$/i.test(name));
const flacLicenseTexts=await Promise.all(flacLicenseFiles.map(name=>readFile(new URL(name,flacPackage),'utf8')));
const libflacLicenseTexts=await readLicenseTree(new URL('licenses/libflac/',flacPackage),'libflac/');
if(!flacLicenseTexts.length||!libflacLicenseTexts.length)throw new Error('FLAC encoder license materials missing');
const aacPackage=new URL('../node_modules/@mediabunny/aac-encoder/',import.meta.url);
const aacLicense=await readFile(new URL('LICENSE',aacPackage),'utf8');
const aacReadme=await readFile(new URL('README.md',aacPackage),'utf8');
const ffmpegLicenses=await readLicenseTree(new URL('licenses/ffmpeg/',aacPackage),'ffmpeg/');
if(!ffmpegLicenses.length)throw new Error('AAC license materials missing');
await writeFile(new URL('AAC-ENCODER-BUILD.txt',dist),aacReadme);
const fontLicense=await readFile(new URL('fonts/manrope-LICENSE.txt',dist),'utf8');
await writeFile(new URL('THIRD-PARTY-NOTICES.txt',dist),
  'GOLDLEXX AUDIO TOOLS\n'+
  'Mediabunny 1.66.7 — MPL-2.0. Source: https://github.com/Vanilagy/mediabunny/tree/v1.66.7\n'+
  '@mediabunny/mp3-encoder 1.66.7 — MPL-2.0; LAME 3.100 — LGPL v2 or later.\nSource and build instructions: https://github.com/Vanilagy/mediabunny/tree/v1.66.7/packages/mp3-encoder\nLAME source: https://lame.sourceforge.io/download.php\nExact LAME source (lame-3.100.tar.gz), lame-bridge.c, licenses and MP3 rebuild instructions are also in /AAC-ENCODER-SOURCES.tar.gz (SHA-256: /AAC-ENCODER-SOURCES.sha256).\nApplication source for replacing MP3 and AAC workers: /AUDIO-RELINK.tar.gz (SHA-256: /AUDIO-RELINK.sha256). See README.txt in the encoder archive. Modification for your own use and reverse engineering to debug such modifications are permitted. These notices do not limit open-source rights.\n'+mp3LicenseTexts.join('\n\n')+'\n'+lameLicenseTexts.join('\n\n')+'\n\n'+
  '@mediabunny/flac-encoder 1.66.7 — MPL-2.0; libFLAC — Xiph BSD-style license.\nSource and build: https://github.com/Vanilagy/mediabunny/tree/v1.66.7/packages/flac-encoder\n'+flacLicenseTexts.join('\n\n')+'\n'+libflacLicenseTexts.join('\n\n')+'\n\n'+
  '@mediabunny/aac-encoder 1.66.7 — MPL-2.0; FFmpeg AAC encoder LGPL v2.1 or later.\nSource: https://github.com/Vanilagy/mediabunny/tree/v1.66.7/packages/aac-encoder\nSee AAC-ENCODER-BUILD.txt for upstream build provenance and instructions.\nCorresponding source archive: /AAC-ENCODER-SOURCES.tar.gz (SHA-256: /AAC-ENCODER-SOURCES.sha256). The archive is not included in the offline cache.\n'+aacLicense+'\n'+ffmpegLicenses.join('\n\n')+'\n\n'+
  'RNNoise 0.1 (Xiph), WASM build from Jitsi.\nSource: https://github.com/jitsi/rnnoise-wasm/tree/76193e87d99f1ae45b81ba2ba351ea6aa3c56b22\nRNNoise source: https://github.com/xiph/rnnoise/tree/9acc1e5a633e0961a5895a73204df24744f199b6\n'+await readFile(new URL('../src/audio/vendor/JITSI-LICENSE.txt',import.meta.url),'utf8')+'\n'+await readFile(new URL('../src/audio/vendor/RNNOISE-LICENSE.txt',import.meta.url),'utf8')+'\n\n'+
  'Manrope font license\n'+fontLicense);

async function walk(dir){
  const found=[];
  for(const entry of await readdir(new URL(dir,dist),{withFileTypes:true})){
    if(entry.isDirectory())found.push(...await walk(dir+entry.name+'/'));
    else if(/\.(?:js|css|wasm|woff2|svg|png)$/.test(entry.name)&&!entry.name.endsWith('.map'))found.push({url:base+dir+entry.name,file:dir+entry.name});
  }
  return found;
}
const staticResources=[
  ...sitemapEntries.map(item=>({url:item.path,file:item.file})),
  {url:base+'favicon.svg',file:'favicon.svg'},
  {url:base+'THIRD-PARTY-NOTICES.txt',file:'THIRD-PARTY-NOTICES.txt'},
  {url:base+'AAC-ENCODER-BUILD.txt',file:'AAC-ENCODER-BUILD.txt'},
  ...(production?[{url:base+'robots.txt',file:'robots.txt'},{url:base+'sitemap.xml',file:'sitemap.xml'}]:[]),
  ...await walk('assets/'),
  ...await walk('fonts/'),
];
const resources=[...new Map(staticResources.map(item=>[item.url,item])).values()].sort((a,b)=>a.url.localeCompare(b.url));
const paths=resources.map(item=>item.url);
const hashes={};
const releaseHash=createHash('sha256');
for(const {url,file} of resources){
  const digest=createHash('sha256').update(await readFile(new URL(file,dist))).digest('hex');
  hashes[url]=digest;
  releaseHash.update(url).update(digest);
}
const version=releaseHash.digest('hex').slice(0,20);
const serviceWorker=[
  "const CACHE_NAME='goldlexx-audio-"+version+"';",
  "const CACHE_PREFIX='goldlexx-audio-';",
  "const PRECACHE=new Set("+JSON.stringify(paths)+");",
  "const ASSET_HASHES="+JSON.stringify(hashes)+";",
  "async function digest(response){",
  "  const bytes=await response.arrayBuffer();",
  "  const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));",
  "  return Array.from(hash,b=>b.toString(16).padStart(2,'0')).join('');",
  "}",
  "self.addEventListener('install',event=>{",
  "  event.waitUntil((async()=>{",
  "    const cache=await caches.open(CACHE_NAME);",
  "    try{",
  "      const items=[...PRECACHE];",
  "      for(let i=0;i<items.length;i+=6){",
  "        const batch=items.slice(i,i+6);",
  "        const responses=await Promise.all(batch.map(async path=>{",
  "          const response=await fetch(new Request(path,{cache:'reload'}));",
  "          if(!response.ok||response.type==='opaque')throw new Error('Could not cache '+path);",
  "          const actual=await digest(response.clone());",
  "          if(actual!==ASSET_HASHES[path])throw new Error('Release integrity check failed: '+path);",
  "          return [path,response];",
  "        }));",
  "        for(const [path,response] of responses)await cache.put(path,response);",
  "      }",
  "      await self.skipWaiting();",
  "    }catch(error){",
  "      await caches.delete(CACHE_NAME);",
  "      throw error;",
  "    }",
  "  })());",
  "});",
  "self.addEventListener('activate',event=>{",
  "  event.waitUntil((async()=>{",
  "    const names=await caches.keys();",
  "    await Promise.all(names.filter(name=>name.startsWith(CACHE_PREFIX)&&name!==CACHE_NAME).map(name=>caches.delete(name)));",
  "    await self.clients.claim();",
  "  })());",
  "});",
  "self.addEventListener('fetch',event=>{",
  "  const request=event.request;",
  "  if(request.method!=='GET')return;",
  "  const url=new URL(request.url);",
  "  if(url.origin!==self.location.origin||url.search)return;",
  "  let path=url.pathname;",
  "  if(request.mode==='navigate'&&!PRECACHE.has(path)&&PRECACHE.has(path+'/'))path+='/';",
  "  if(!PRECACHE.has(path))return;",
  "  event.respondWith((async()=>{",
  "    const cache=await caches.open(CACHE_NAME);",
  "    const cached=await cache.match(path);",
  "    if(cached)return cached;",
  "    try{",
  "      const response=await fetch(request);",
  "      if(response.ok)return response;",
  "    }catch{}",
  "    return Response.error();",
  "  })());",
  "});",
].join('\n')+'\n';
if(production)await writeFile(new URL('sw.js',dist),serviceWorker);
else await rm(new URL('sw.js',dist),{force:true});
console.log('AUDIO static release built:',production?'production':'noindex preview','—',production?paths.length:0,'offline resources');
