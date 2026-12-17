import { createHash } from 'node:crypto';
import { readFile, writeFile, mkdir, rm, readdir } from 'node:fs/promises';
import { base, includeVideo, outDir, siteOrigin } from './base.mjs';
import { renderVideoHtml } from '../src/video/catalog.ts';
import { videoTools } from '../src/video/registry.ts';

if (!includeVideo) throw new Error('VIDEO static build must run in video mode');

const dist = new URL('../' + outDir + '/', import.meta.url);
const template = await readFile(new URL('video.html', dist), 'utf8');
const production = process.env.VIDEO_PRODUCTION === 'true' && process.env.IMAGE_TOOLS_PREVIEW !== 'true';
const routes = ['', ...videoTools.map(tool => tool.route + '/')];
const sitemapEntries = [];

for (const lang of ['ru', 'en']) {
  const prefix = lang === 'en' ? 'en/' : '';
  for (const route of routes) {
    const relative = prefix + route;
    await mkdir(new URL(relative || './', dist), { recursive: true });
    const tool = route ? route.slice(0, -1) : undefined;
    await writeFile(
      new URL(relative + 'index.html', dist),
      renderVideoHtml(template, lang, base, false, tool, production, siteOrigin),
    );
    sitemapEntries.push({ path: base.slice(0, -1) + '/' + relative, file: relative + 'index.html' });
  }
}

import { buildFormats } from './format-landings.mjs';
sitemapEntries.push(...await buildFormats('video',dist,base,siteOrigin,production));
await writeFile(new URL('404.html', dist), renderVideoHtml(template, 'ru', base, true, undefined, production, siteOrigin));

const robots = production
  ? 'User-agent: *\nAllow: /\n\nSitemap: ' + siteOrigin + base + 'sitemap.xml\n'
  : 'User-agent: *\nDisallow: /\n';
await writeFile(new URL('robots.txt', dist), robots);

if (production) {
  const entries = sitemapEntries.map(({ path }) => {
    const route = path.slice(base.length).startsWith('en/') ? path.slice(base.length+3) : path.slice(base.length);
    const ruPath = base.slice(0, -1) + '/' + route;
    const enPath = base.slice(0, -1) + '/en/' + route;
    return '  <url>\n' +
      '    <loc>' + siteOrigin + path + '</loc>\n' +
      '    <priority>' + (path === '/' || path === '/en/' ? '1.0' : '0.8') + '</priority>\n' +
      '    <xhtml:link rel="alternate" hreflang="ru" href="' + siteOrigin + ruPath + '"/>\n' +
      '    <xhtml:link rel="alternate" hreflang="en" href="' + siteOrigin + enPath + '"/>\n' +
      '    <xhtml:link rel="alternate" hreflang="x-default" href="' + siteOrigin + ruPath + '"/>\n' +
      '  </url>';
  }).join('\n');
  await writeFile(new URL('sitemap.xml', dist),
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n' +
    entries + '\n</urlset>\n');
} else {
  await rm(new URL('sitemap.xml', dist), { force: true });
}

for (const name of await readdir(dist)) {
  if (name === 'video.html' || name === 'pdf-engines' || name === '.vite' || /^og-.*\.png$/.test(name)) {
    await rm(new URL(name, dist), { recursive: true, force: true });
  }
}

const fontLicense = await readFile(new URL('fonts/manrope-LICENSE.txt', dist), 'utf8');
const gifLicense = await readFile(new URL('../src/video/vendor/gifenc/LICENSE.md', import.meta.url), 'utf8');
await writeFile(new URL('THIRD-PARTY-NOTICES.txt', dist),
  'GOLDLEXX VIDEO TOOLS\n\n' +
  'Mediabunny 1.66.7 — Mozilla Public License 2.0 (MPL-2.0).\n' +
  'Source: https://github.com/Vanilagy/mediabunny/tree/v1.66.7\n' +
  'License: https://github.com/Vanilagy/mediabunny/blob/v1.66.7/LICENSE\n' +
  'Mediabunny is used for local media container and track inspection. No server-side media processing is used.\n\n' +
  'gifenc v1.0.3 — MIT\nSource: https://github.com/mattdesl/gifenc/tree/v1.0.3\n' + gifLicense + '\nManrope font license\n' + fontLicense);

const buildInfo = {
  direction: 'video',
  sourceSha: process.env.GITHUB_SHA || process.env.SOURCE_SHA || 'local',
  production,
  mediabunny: '1.66.7',
};
await writeFile(new URL('build-info.json', dist), JSON.stringify(buildInfo, null, 2) + '\n');

async function walk(directory) {
  const found = [];
  for (const entry of await readdir(new URL(directory, dist), { withFileTypes: true })) {
    if (entry.isDirectory()) found.push(...await walk(directory + entry.name + '/'));
    else if (/\.(?:js|css|wasm|woff2|svg|png)$/.test(entry.name) && !entry.name.endsWith('.map')) {
      found.push({ url: base + directory + entry.name, file: directory + entry.name });
    }
  }
  return found;
}

const resources = [
  ...sitemapEntries.map(item => ({ url: item.path, file: item.file })),
  { url: base + 'favicon.svg', file: 'favicon.svg' },
  { url: base + 'THIRD-PARTY-NOTICES.txt', file: 'THIRD-PARTY-NOTICES.txt' },
  { url: base + 'build-info.json', file: 'build-info.json' },
  ...(production ? [
    { url: base + 'robots.txt', file: 'robots.txt' },
    { url: base + 'sitemap.xml', file: 'sitemap.xml' },
  ] : []),
  ...await walk('assets/'),
  ...await walk('fonts/'),
];
const uniqueResources = [...new Map(resources.map(item => [item.url, item])).values()]
  .sort((a, b) => a.url.localeCompare(b.url));
const hashes = {};
const releaseHash = createHash('sha256');

for (const item of uniqueResources) {
  const digest = createHash('sha256').update(await readFile(new URL(item.file, dist))).digest('hex');
  hashes[item.url] = digest;
  releaseHash.update(item.url).update(digest);
}
const version = releaseHash.digest('hex').slice(0, 20);
const paths = uniqueResources.map(item => item.url);

const serviceWorker = [
  "const CACHE_NAME = 'goldlexx-video-" + version + "';",
  "const CACHE_PREFIX = 'goldlexx-video-';",
  'const PRECACHE = new Set(' + JSON.stringify(paths) + ');',
  'const ASSET_HASHES = ' + JSON.stringify(hashes) + ';',
  'async function digest(response) {',
  '  const bytes = await response.arrayBuffer();',
  '  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));',
  '  return Array.from(hash, byte => byte.toString(16).padStart(2, "0")).join("");',
  '}',
  'self.addEventListener("install", event => {',
  '  event.waitUntil((async () => {',
  '    const cache = await caches.open(CACHE_NAME);',
  '    try {',
  '      const items = [...PRECACHE];',
  '      for (let offset = 0; offset < items.length; offset += 6) {',
  '        const batch = items.slice(offset, offset + 6);',
  '        const responses = await Promise.all(batch.map(async path => {',
  '          const response = await fetch(new Request(path, { cache: "reload" }));',
  '          if (!response.ok || response.type === "opaque") throw new Error("Could not cache " + path);',
  '          if (await digest(response.clone()) !== ASSET_HASHES[path]) throw new Error("Release integrity check failed: " + path);',
  '          return [path, response];',
  '        }));',
  '        for (const [path, response] of responses) await cache.put(path, response);',
  '      }',
  '      await self.skipWaiting();',
  '    } catch (error) {',
  '      await caches.delete(CACHE_NAME);',
  '      throw error;',
  '    }',
  '  })());',
  '});',
  'self.addEventListener("activate", event => {',
  '  event.waitUntil((async () => {',
  '    const names = await caches.keys();',
  '    await Promise.all(names.filter(name => name.startsWith(CACHE_PREFIX) && name !== CACHE_NAME).map(name => caches.delete(name)));',
  '    await self.clients.claim();',
  '  })());',
  '});',
  'self.addEventListener("fetch", event => {',
  '  const request = event.request;',
  '  if (request.method !== "GET") return;',
  '  const url = new URL(request.url);',
  '  if (url.origin !== self.location.origin || url.search) return;',
  '  let path = url.pathname;',
  '  if (request.mode === "navigate" && !PRECACHE.has(path) && PRECACHE.has(path + "/")) path += "/";',
  '  if (!PRECACHE.has(path)) return;',
  '  event.respondWith((async () => {',
  '    const cache = await caches.open(CACHE_NAME);',
  '    const cached = await cache.match(path);',
  '    if (cached) return cached;',
  '    try {',
  '      const response = await fetch(request);',
  '      if (response.ok) return response;',
  '    } catch {}',
  '    return Response.error();',
  '  })());',
  '});',
].join('\n') + '\n';

if (production) await writeFile(new URL('sw.js', dist), serviceWorker);
else await rm(new URL('sw.js', dist), { force: true });

console.log('VIDEO static release built:', production ? 'production' : 'noindex preview', '—', production ? paths.length : 0, 'offline resources');
