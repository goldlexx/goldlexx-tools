// Run with one or more production build directories, e.g. node qa/platform-sw-privacy.mjs dist-photo
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';

const directories = process.argv.slice(2);
assert.ok(directories.length, 'Pass at least one production build directory');
for (const directory of directories) {
  const origin = 'https://local.invalid';
  const listeners = {};
  const self = {
    registration: { scope: origin + '/' },
    location: new URL(origin),
    addEventListener(type, handler) { listeners[type] = handler; },
  };
  runInNewContext(await readFile(join(directory, 'sw.js'), 'utf8'), { self, URL, TextEncoder });
  assert.equal(typeof listeners.fetch, 'function');
  for (const [url, method] of [
    ['blob:' + origin + '/synthetic-user-file', 'GET'],
    ['data:text/plain,synthetic-user-file', 'GET'],
    [origin + '/synthetic-user-file.png', 'GET'],
    [origin + '/', 'POST'],
    ['https://unrelated.invalid/', 'GET'],
  ]) {
    listeners.fetch({
      request: { url, method, mode: 'cors' },
      respondWith() { assert.fail(directory + ': intercepted ' + method + ' ' + url); },
    });
  }
  console.log(directory, 'SW: 5 non-static requests ignored');
}
