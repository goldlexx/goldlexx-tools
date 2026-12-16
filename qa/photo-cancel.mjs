// Abort at the last native canvas encode, not at an earlier progress callback.
import {chromium} from 'playwright';
import {build} from 'esbuild';
import assert from 'node:assert/strict';

const bundle = await build({
  stdin: {contents: `
    export {compress, compressTarget} from './src/core/compress.ts';
    export {buildCollageArtifact} from './src/core/collage.ts';
  `, resolveDir: process.cwd()},
  bundle: true, format: 'iife', globalName: 'photos', write: false,
  external: ['fs','path','crypto'], loader: {'.wasm':'dataurl'},
});
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  await page.addScriptTag({content: bundle.outputFiles[0].text});
  const rows = await page.evaluate(async () => {
    const source = new OffscreenCanvas(256,192);
    const ctx = source.getContext('2d');
    const pixels = ctx.createImageData(256,192);
    let seed = 134;
    for (let i=0; i<pixels.data.length; i++) {
      seed = (Math.imul(seed,1664525) + 1013904223) >>> 0;
      pixels.data[i] = i%4===3 ? 255 : seed >>> 24;
    }
    ctx.putImageData(pixels,0,0);
    const results = [];
    for (const [op,type] of [
      ['compress','image/jpeg'], ['compressTarget','image/png'],
      ['compressTarget','image/jpeg'], ['buildCollageArtifact','image/png'],
    ]) {
      const file = new File([await source.convertToBlob({type})], 'photo.'+type.slice(6), {type});
      const photo = {original:file};
      const collage = op==='buildCollageArtifact';
      const options = collage
        ? {layout:'hero-left',gap:12,background:'#ffffff',fit:'cover',targetFormat:type,quality:90,aspectRatio:1}
        : {targetBytes:type==='image/png'?100000:16384,allowResize:true,quality:75,maxWidth:0};
      for (const fallback of [false,true]) {
        let finalCall = 0;
        for (const cancel of [false,true]) {
          const canvas = fallback ? document.createElement('canvas') : new OffscreenCanvas(1,1);
          const controller = new AbortController();
          const reason = new Error('test-cancel');
          const method = fallback ? 'toBlob' : 'convertToBlob';
          const native = canvas[method].bind(canvas);
          let calls = 0;
          canvas[method] = (...args) => {
            const result = native(...args);
            if (++calls === finalCall && cancel) controller.abort(reason);
            return result;
          };
          let exported = false, aborted = false;
          const progress = phase => { if (phase==='export') exported = true; };
          try {
            await photos[op](collage?[photo,photo]:photo, options, canvas, progress, fallback, controller.signal);
          } catch (error) {
            if (error!==reason) throw error;
            aborted = true;
          }
          if (!cancel) finalCall = calls;
          results.push({op,type,fallback,cancel,calls,exported,aborted,released:!canvas.width&&!canvas.height});
        }
      }
    }
    return results;
  });
  console.table(rows);
  for (const r of rows) {
    assert(r.calls>0 && r.released && r.aborted===r.cancel && r.exported!==r.cancel, JSON.stringify(r));
  }
} finally {
  await browser.close();
}
