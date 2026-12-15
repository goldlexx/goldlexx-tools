import { renderPortal } from './src/portal-content.ts';
import { resolve } from 'node:path';
import { readFile } from 'node:fs/promises';
import { defineConfig } from 'vite';
import { base, includeDocuments, includePhotos, includePortal, includeAudio, includeVideo, outDir, direction, readyDirections, siteOrigin } from './scripts/base.mjs';
import { activeDocumentTools, documentToolPath, isActiveDocumentId } from './src/documents/registry.ts';
import { renderDocumentHtml } from './src/documents/catalog.ts';
import { renderAudioHtml } from './src/audio/catalog.ts';
import { renderVideoHtml } from './src/video/catalog.ts';
import { directionPath } from './src/directions.ts';

export default defineConfig({
  base,
  define: {
    __GOLDLEXX_BUILD__: JSON.stringify(direction),
    __GOLDLEXX_READY_DIRECTIONS__: JSON.stringify(readyDirections),
    __GOLDLEXX_SITE_ORIGIN__: JSON.stringify(siteOrigin),
  },
  build: { outDir, manifest: true, rollupOptions: { input: {
    ...(includePortal ? { portal: resolve(import.meta.dirname, 'portal.html') } : {}),
    ...(includePhotos ? { index: resolve(import.meta.dirname, 'index.html') } : {}),
    ...(includeDocuments ? { documents: resolve(import.meta.dirname, 'documents.html') } : {}),
    ...(includeAudio ? { audio: resolve(import.meta.dirname, 'audio.html') } : {}),
    ...(includeVideo ? { video: resolve(import.meta.dirname, 'video.html') } : {}),
  } } },
  worker: { format: 'es' },
  optimizeDeps: { exclude: ['@jsquash/avif'] },
  css: { postcss: { plugins: [] } },
  plugins: [{
    name: 'documents-catalog-dev',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const path = (req.url ?? '').split('?')[0];
        const lang=path.startsWith(base+'en/')?'en':'ru';
        const prefix=base.slice(0,-1);
        if(includePortal && (path===base || path===base+'en/')) {
          try {
            const template=await readFile(resolve(import.meta.dirname,'portal.html'),'utf8');
            const html=renderPortal(template,lang,base,'http://'+(req.headers.host??'localhost'));
            res.setHeader('Content-Type','text/html; charset=utf-8');
            res.end(await server.transformIndexHtml(path,html));
          } catch(error) { next(error); }
          return;
        }
        if(includeAudio && [base,base+'en/',base+'convert/',base+'en/convert/',base+'compress/',base+'en/compress/',base+'extract/',base+'en/extract/',base+'trim/',base+'en/trim/',base+'ringtone/',base+'en/ringtone/',base+'split/',base+'en/split/',base+'silence/',base+'en/silence/',base+'denoise/',base+'en/denoise/',base+'equalizer/',base+'en/equalizer/',base+'pitch/',base+'en/pitch/',base+'reverse/',base+'en/reverse/',base+'record/',base+'en/record/',base+'metadata/',base+'en/metadata/',base+'merge/',base+'en/merge/',base+'volume/',base+'en/volume/',base+'speed/',base+'en/speed/'].includes(path)) {
          try {
            const template=await readFile(resolve(import.meta.dirname,'audio.html'),'utf8');
            const tool=path.endsWith('/convert/')?'convert':path.endsWith('/compress/')?'compress':path.endsWith('/extract/')?'extract':path.endsWith('/trim/')?'trim':path.endsWith('/ringtone/')?'ringtone':path.endsWith('/split/')?'split':path.endsWith('/silence/')?'silence':path.endsWith('/denoise/')?'denoise':path.endsWith('/equalizer/')?'equalizer':path.endsWith('/pitch/')?'pitch':path.endsWith('/reverse/')?'reverse':path.endsWith('/record/')?'record':path.endsWith('/metadata/')?'metadata':path.endsWith('/merge/')?'merge':path.endsWith('/volume/')?'volume':path.endsWith('/speed/')?'speed':undefined;
            res.setHeader('Content-Type','text/html; charset=utf-8');
            res.end(await server.transformIndexHtml(path,renderAudioHtml(template,lang,base,false,tool)));
          } catch(error) { next(error); }
          return;
        }
        if(includeVideo && [base,base+'en/',base+'inspector/',base+'en/inspector/',base+'converter/',base+'en/converter/',base+'compressor/',base+'en/compressor/',base+'trimmer/',base+'en/trimmer/',base+'cropper/',base+'en/cropper/',base+'resizer/',base+'en/resizer/'].includes(path)) {
          try {
            const template=await readFile(resolve(import.meta.dirname,'video.html'),'utf8');
            const tool=path.endsWith('/inspector/')?'inspector':path.endsWith('/converter/')?'converter':path.endsWith('/compressor/')?'compressor':path.endsWith('/trimmer/')?'trimmer':path.endsWith('/cropper/')?'cropper':path.endsWith('/resizer/')?'resizer':undefined;
            const html=renderVideoHtml(template,lang,base,false,tool,false,'http://'+(req.headers.host??'localhost'));
            res.setHeader('Content-Type','text/html; charset=utf-8');
            res.end(await server.transformIndexHtml(path,html));
          } catch(error) { next(error); }
          return;
        }
        if(!includeDocuments)return next();
        const tool=activeDocumentTools.find(t=>path===prefix+documentToolPath(t.id,lang))?.id;
        if(path!==prefix+directionPath('documents',lang)&&(!tool||!isActiveDocumentId(tool)))return next();
        try {
          const template = await readFile(resolve(import.meta.dirname, 'documents.html'), 'utf8');
          const html = renderDocumentHtml(template, lang, base, 'http://' + (req.headers.host ?? 'localhost'),tool&&isActiveDocumentId(tool)?tool:undefined);
          res.setHeader('Content-Type', 'text/html; charset=utf-8');
          res.end(await server.transformIndexHtml(path, html));
        } catch (error) { next(error); }
      });
    },
  }],
});
