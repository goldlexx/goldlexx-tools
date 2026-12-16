// Four standalone production builds at /, all directions ready. No live sites.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { preview } from 'vite';
import { formats } from '../src/format-links.ts';

const widths = [320, 360, 390, 430, 1440];
const captures = process.env.FORMAT_SCREENSHOTS;
const owners = Object.keys(formats);
const slugs = Object.values(formats).flatMap(routes => Object.values(routes).flat());
assert.equal(slugs.length, 17);
for (const root of [...owners.map(d => 'dist-' + d), 'dist-portal', 'dist']) {
  if (!existsSync(root)) continue;
  const allowed = Object.values(formats[root.slice(5)] ?? {}).flat();
  const map = readFileSync(root + '/sitemap.xml', 'utf8');
  for (const slug of [...slugs, 'mkv-to-mp4', 'webm-to-mp4']) {
    for (const prefix of ['', 'en/']) {
      const path = '/' + prefix + slug + '/';
      assert.equal(existsSync(root + path + 'index.html'), allowed.includes(slug), root + path);
      assert.equal(map.includes('.goldlexx.ru' + path + '</loc>'), allowed.includes(slug), root + path);
    }
  }
  console.log(root, 'format routes:', allowed.length * 2);
}

const browser = await chromium.launch();
const seen = new Set();
const descriptions = new Set();
try {
  for (const [site, routes] of Object.entries(formats)) {
    const outDir = 'dist-' + site;
    const host = 'https://' + (site === 'documents' ? 'docs' : site) + '.goldlexx.ru';
    const server = await preview({configFile:false, appType:'mpa', build:{outDir}, preview:{host:'127.0.0.1', port:0}});
    const ctx = await browser.newContext({colorScheme:'light'});
    const plain = await browser.newPage({javaScriptEnabled:false, serviceWorkers:'block', viewport:{width:320,height:844}});
    try {
      const url = server.resolvedUrls.local[0];
      const p = await ctx.newPage();
      p.setDefaultTimeout(15000);
      const issues = [];
      p.on('pageerror', e => issues.push(e.message));
      p.on('console', m => { if (m.type() === 'error') issues.push(m.text()); });
      ctx.on('request', r => { if (/^https?:/.test(r.url()) && !r.url().startsWith(url)) issues.push(r.url()); });
      const first = Object.values(routes)[0][0];
      const map = readFileSync(outDir + '/sitemap.xml', 'utf8');
      for (const [route, pairs] of Object.entries(routes)) {
        for (const slug of pairs) {
          for (const lang of ['ru', 'en']) {
            const prefix = lang === 'ru' ? '' : 'en/';
            const path = prefix + slug + '/';
            const canon = host + '/' + path;
            const target = slug.split('-to-')[1];
            const action = url + prefix + route + '/' + (target === 'pdf' ? '' : '#output-' + target);
            const html = readFileSync(outDir + '/' + path + 'index.html', 'utf8');
            assert(html.includes('<header class="site-header ecosystem-header">') && html.includes('<footer class="site-footer"'));
            assert(html.includes('href="../' + route + '/' + new URL(action).hash + '"'));
            assert(html.includes('http-equiv="Content-Security-Policy"') && html.includes('name="referrer" content="no-referrer"'));
            assert(html.includes('name="robots" content="index,follow"'));
            assert(html.includes('rel="canonical" href="' + canon + '"'));
            assert.equal(map.split('<loc>' + canon + '</loc>').length, 2);
            for (const alt of ['ru','en','x-default']) {
              const attr = 'hreflang="' + alt + '" href="' + host + '/' + (alt === 'en' ? 'en/' : '') + slug + '/"';
              assert(html.includes(attr) && map.split('<loc>' + canon + '</loc>')[1].split('</url>')[0].includes(attr), canon + ' ' + alt);
            }
            // Separate network check: the interactive page can already be SW-controlled.
            const raw = await plain.goto(url + path);
            assert.equal(raw.status(), 200);
            assert.equal(raw.fromServiceWorker(), false);
            assert.equal(plain.url(), url + path);
            assert(await plain.locator('main a').isVisible());
            assert(await plain.locator('footer .footer-directions a').first().isVisible());
            const alternate = plain.locator('#lang-switch a:not([aria-current])');
            assert(await alternate.isVisible());
            assert.equal(await alternate.getAttribute('href'), (prefix ? '/' : '/en/') + slug + '/');
            assert(await plain.evaluate(() => document.documentElement.scrollWidth <= innerWidth), path);
            const response = await p.goto(url + path);
            assert.equal(response.status(), 200);
            assert.equal(p.url(), url + path);
            const title = slug.toUpperCase().replace('WEBP', 'WebP').replace('WEBM', 'WebM').replace('-TO-', lang === 'ru' ? ' в ' : ' to ');
            assert.equal(await p.locator('h1').innerText(), title);
            assert.equal(await p.title(), title + ' | GOLDLEXX');
            const desc = await p.locator('meta[name=description]').getAttribute('content');
            assert(desc && !descriptions.has(desc));
            descriptions.add(desc);
            assert.equal(await p.locator('main a').evaluate(a => a.href), action);
            assert.equal(await p.locator('header a[data-lang-switch]').count(), 4);
            assert.equal(await p.locator('footer .footer-directions a').count(), 4);
            assert.equal(await p.locator('#brand-link').getAttribute('href'), 'https://tools.goldlexx.ru/' + prefix);
            await p.evaluate(() => document.fonts.ready);
            for (const theme of ['light','dark']) {
              for (const width of widths) {
                await p.setViewportSize({width,height:width < 768 ? 844 : 900});
                const [actual, fit] = await p.evaluate(() => [document.documentElement.dataset.theme, document.documentElement.scrollWidth <= innerWidth]);
                assert.equal(actual, theme);
                assert(fit, [path, width, theme].join(' '));
                if (captures && slug === first) {
                  await p.screenshot({path:captures + site + '-' + lang + '-' + width + '-' + theme + '.png',fullPage:true,animations:'disabled'});
                }
                if (width === 1440 && theme === 'light') await p.click('#theme-toggle');
              }
            }
            await p.click('#tool-search-toggle');
            await p.locator('#tool-search-dialog input').fill('mp3');
            await p.locator('#tool-search-dialog .search-result').first().waitFor();
            await p.keyboard.press('Escape');
            await p.click('#site-privacy-trigger');
            await p.locator('dialog[open] form button').click();
            await p.setViewportSize({width:320,height:844});
            await p.click('#mobile-menu-toggle');
            await p.click('[data-mobile-theme]');
            assert.equal(await p.locator('html').getAttribute('data-theme'), 'light');
            const other = lang === 'ru' ? 'en' : 'ru';
            await p.click('#mobile-drawer [data-lang-switch=' + other + ']');
            await p.waitForURL(url + (other === 'en' ? 'en/' : '') + slug + '/');
            assert.equal(await p.locator('html').getAttribute('lang'), other);
            assert.equal(await p.locator('html').getAttribute('data-theme'), 'light');
            await p.waitForFunction(() => navigator.serviceWorker.controller !== null);
            await ctx.setOffline(true);
            try {
              const offline = await p.goto(url + path);
              assert(offline.fromServiceWorker() && offline.status() === 200, path);
              assert.equal(await p.locator('h1').innerText(), title);
              await p.click('#mobile-menu-toggle');
              await p.locator('#mobile-drawer:visible').waitFor();
            } finally { await ctx.setOffline(false); }
            assert.deepEqual(issues, [], canon + ': ' + JSON.stringify(issues));
            seen.add(canon);
            console.log('200', canon, 'SSR, CTA, theme, search, dialog, switch, offline SW OK');
          }
        }
      }
    } finally { await plain.close(); await ctx.close(); await server.close(); }
  }
  assert.equal(seen.size, 34);
  console.log('PASS', seen.size, 'pages;', seen.size * widths.length * 2, 'viewport/theme checks');
} finally { await browser.close(); }
