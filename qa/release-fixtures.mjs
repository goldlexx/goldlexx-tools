// Run from the repository root against freshly built release directories.
import { spawn } from 'node:child_process';
import { access, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { preview } from 'vite';

const python = process.env.PYTHON || 'python3';
const chrome = chromium.executablePath();
await access(chrome);
await access('qa/fixtures/d2-p1/signed.pdf');
const scratch = await mkdtemp(join(tmpdir(), 'gx-pixels-'));

async function run(command, args, extra = {}) {
  const proc = spawn(command, args, {
    env: { ...process.env, ...extra, GX_EVIDENCE: scratch },
    stdio: 'inherit',
  });
  await new Promise((resolve, reject) => {
    proc.once('error', reject);
    proc.once('exit', (code, signal) => {
      if (code === 0) resolve();
      else reject(new Error(args[0] + ' failed: ' + (signal || code)));
    });
  });
}

async function serve(outDir, check) {
  await access(outDir + '/index.html');
  const server = await preview({
    configFile: false, appType: 'mpa', build: { outDir },
    preview: { host: '127.0.0.1', port: 0 },
  });
  try {
    const url = server.resolvedUrls.local[0];
    console.log(outDir, url);
    await check(url);
  } finally { await server.close(); }
}

try {
  await serve('dist-documents', url => run(python, ['qa/d14.py'], {
    CHROME: chrome, D14_ORIGIN: new URL(url).origin,
  }));
  await run(process.execPath, ['qa/document-stale-status.mjs']);
  await serve('dist-photo', async url => {
    await run(python, ['qa/photo-pixels.py']);
    await run(process.execPath, ['qa/photo-cancel.mjs']);
    // First pass extracts the ICO for actual browser decoding on the second pass.
    for (const flags of [[], ['ico']]) {
      await run(process.execPath, ['qa/photo-pixels.mjs', url, ...flags]);
      await run(python, ['qa/photo-pixels.py', 'verify']);
    }
  });
} finally { await rm(scratch, { recursive: true, force: true }); }
