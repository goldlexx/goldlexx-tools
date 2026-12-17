// Warm the production PHOTO service worker, then exercise both bundled AVIF codecs offline.
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { preview } from "vite";
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { verifyAvifAssets } from "../scripts/verify-avif.mjs";
await verifyAvifAssets(new URL("../dist-photo/", import.meta.url));
const browser = await chromium.launch();
let server;
try {
  server = await preview({
    configFile: false,
    appType: "mpa",
    build: { outDir: "dist-photo" },
    preview: { host: "127.0.0.1", port: 0 },
  });
  const origin = server.resolvedUrls.local[0];
  const c = await browser.newContext({ acceptDownloads: true });
  const p = await c.newPage();
  const wasm = [];
  p.on("response", r => { if (r.url().endsWith(".wasm"))
    wasm.push([r.url().split("/").pop(), r.fromServiceWorker()]); });
  await p.goto(origin + "convert/");
  await p.waitForFunction(() => navigator.serviceWorker.controller);
  await c.setOffline(true);
  wasm.length = 0;
  await p.reload();
  await p.locator("#tool-file-input").setInputFiles("qa/fixtures/alpha.png");
  await p.locator("[data-convert-format=\"image/avif\"]").click();
  await p.locator("#compress-start").click();
  const [item] = await Promise.all([p.waitForEvent("download"), p.locator("#compress-download").click()]);
  const file = await item.path();
  const path = "dist-photo/assets";
  let js;
  for (const f of await readdir(path)) {
    if (/^avif-.*\.js$/.test(f) && (await readFile(join(path, f), "utf8")).includes(" as decodeAvifToBitmap"))
      js = f;
  }
  assert(js);
  const results = await p.evaluate(async ({ js, data }) => {
    const { decodeAvifToBitmap, encodeAvifBlob } = await import("/assets/" + js);
    const blob = new Blob([Uint8Array.from(data)], { type: "image/avif" });
    const a = await decodeAvifToBitmap(blob);
    const dims = [a.bitmap.width, a.bitmap.height];
    a.bitmap.close();
    const cancel = new AbortController();
    cancel.abort();
    for (const cb of [() => decodeAvifToBitmap(blob, 1, cancel.signal), () => encodeAvifBlob(new ImageData(2, 2), 80, cancel.signal), () => decodeAvifToBitmap(blob.slice(0, 32))]) {
      try {
        await cb();
        dims.push("unexpected success");
      }
      catch (e) {
        dims.push(e.code === "decode-failed" ? e.code : e.name);
      }
    }
    return dims;
  }, { js, data: [...await readFile(file)] });
  console.log(browser.version(), results, wasm);
  assert.deepEqual(results, [72, 48, "AbortError", "AbortError", "decode-failed"]);
  for (const codec of ["avif_enc-", "avif_dec-"]) {
    assert(wasm.some(([name, cached]) => name.startsWith(codec) && cached), "Not served by SW: " + codec);
  }
}
finally {
  await browser.close();
  await server?.close();
}
