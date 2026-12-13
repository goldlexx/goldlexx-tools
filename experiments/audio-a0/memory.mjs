import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { promisify } from 'node:util';

const exec = promisify(execFile);

export async function workingSet(browser) {
  const session = await browser.newBrowserCDPSession();
  const samples = [];
  let stopped = false;
  async function sample() {
    const { processInfo } = await session.send('SystemInfo.getProcessInfo');
    const pids = [...new Set(processInfo.map(({ id }) => id))];
    let bytes, processes;
    if (process.platform === 'win32') {
      const { stdout } = await exec('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
        'Get-Process -Id ' + pids.join(',') + ' -ErrorAction SilentlyContinue | ForEach-Object { $_.WorkingSet64 }'],
      { windowsHide: true });
      const values = stdout.trim().split(/\s+/).filter(Boolean).map(Number);
      bytes = values.reduce((sum, n) => sum + n, 0);
      processes = values.length;
    } else if (process.platform === 'linux') {
      const values = await Promise.all(pids.map(async pid => {
        const status = await readFile('/proc/' + pid + '/status', 'utf8').catch(() => '');
        const match = /^VmRSS:\s+(\d+)/m.exec(status);
        return match ? Number(match[1]) * 1024 : undefined;
      }));
      bytes = values.reduce((sum, value) => sum + (value ?? 0), 0);
      processes = values.filter(Boolean).length;
    } else {
      throw new Error('working set measurement is available on Windows and Linux');
    }
    samples.push({ bytes, processes });
  }
  await sample();
  const task = (async () => {
    while (!stopped) {
      await new Promise(resolve => setTimeout(resolve, 750));
      if (!stopped) await sample();
    }
  })();
  return async () => {
    stopped = true;
    try {
      await task;
      return { samples, baselineBytes: samples[0].bytes, peakSampleBytes: Math.max(...samples.map(s => s.bytes)) };
    } finally {
      await session.detach();
    }
  };
}
