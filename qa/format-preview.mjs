// Run on the four standalone builds made with IMAGE_TOOLS_PREVIEW=true.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { formats } from '../src/format-links.ts';

let count = 0;
for (const [site, routes] of Object.entries(formats)) {
  const dist = 'dist-' + site + '/';
  assert.match(readFileSync(dist + 'robots.txt', 'utf8'), /^Disallow: \/$/m);
  assert(!existsSync(dist + 'sitemap.xml'), dist + 'preview sitemap exposed');
  for (const prefix of ['', 'en/']) {
    for (const slug of ['', ...Object.keys(routes), ...Object.values(routes).flat()]) {
      const file = dist + prefix + (slug && slug + '/') + 'index.html';
      const page = readFileSync(file, 'utf8');
      assert.deepEqual([...page.matchAll(/<meta name="robots" content="([^"]+)"/g)].map(m => m[1]),
        ['noindex,nofollow'], file);
      if (slug && !Object.hasOwn(routes, slug)) count++;
    }
  }
}
assert.equal(count, 34);
console.log(count, 'preview format routes noindex, no sitemap; checked parent and home pages too');
