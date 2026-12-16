import { readFile, readdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';

// Fail closed if a dependency update switches us back to upstream's old WASM.
export async function verifyAvifAssets(dist) {
  const vendor = new URL('../vendor/avif/', import.meta.url);
  const hashes = await readFile(new URL('outputs.sha256', vendor), 'utf8');
  const pins = new Map(hashes.trim().split('\n').map(line => line.split('  ').reverse()));
  const assets = new URL('assets/', dist);
  const files = (await readdir(assets)).filter(name => /^avif_.*\.wasm$/.test(name));
  if (files.length !== 2) throw Error('Expected exactly two AVIF WASM assets');
  for (const kind of ['enc', 'dec']) {
    const stem = 'avif_' + kind;
    const wasm = files.find(name => name.startsWith(stem + '-'));
    if (!wasm) throw Error('Missing built codec: ' + stem);
    for (const [url, pin] of [
      [new URL(stem + '.js', vendor), stem + '.js'],
      [new URL(stem + '.wasm', vendor), stem + '.wasm'],
      [new URL(wasm, assets), stem + '.wasm'],
    ]) {
      const digest = createHash('sha256').update(await readFile(url)).digest('hex');
      if (digest !== pins.get(pin)) throw Error('AVIF integrity mismatch: ' + pin);
    }
  }
}
