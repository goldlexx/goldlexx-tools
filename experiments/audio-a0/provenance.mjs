import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import { parseAst } from 'rollup/parseAst';

const expected = {
  'mp3-encoder': '8cdb32adfc0fbf02bf530e1510c26d8f461d00ab763b76aa04e9df8db8563f6f',
  'flac-encoder': '0f1275da2fa046d33d4e3cabeea7054b418c4f7faa699404e8a3658158f87357',
};

function* strings(node) {
  if (!node || typeof node !== 'object') return;
  if (node.type === 'Literal' && typeof node.value === 'string') yield node.value;
  if (node.type === 'TemplateElement' && node.value.cooked !== null) yield node.value.cooked;
  for (const value of Object.values(node)) {
    if (value && typeof value === 'object') yield* strings(value);
  }
}

function extract(source) {
  for (const candidate of strings(parseAst(source))) {
    if (candidate.startsWith('\0asm')) return candidate;
    if (candidate.length > 10000 && /\\(?:0|x00|u0000)asm/.test(candidate)) {
      const binary = extract(candidate);
      if (binary) return binary;
    }
  }
}

const outputs = {};
for (const [module, digest] of Object.entries(expected)) {
  const name = (await readdir('dist/assets')).find(name => name.startsWith('mediabunny-' + module + '-'));
  assert.ok(name, module);
  const binary = extract(await readFile('dist/assets/' + name, 'utf8'));
  assert.ok(binary, 'WASM string not found: ' + name);
  const bytes = Buffer.from(binary.split('').map(char => {
    const code = char.charCodeAt(0);
    return (~code >> 8) & code;
  }));
  assert.ok(WebAssembly.validate(bytes), 'invalid WASM: ' + name);
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  assert.equal(sha256, digest);
  outputs[module] = { sha256, wasmBytes: bytes.length, wasmGzipBytes: gzipSync(bytes).length, embeddedIn: name };
}
const names = await readdir('dist/assets');
const wavName = names.find(name => name.startsWith('wav-'));
function* kernels(node) {
  if (!node || typeof node !== 'object') return;
  if (node.type === 'NewExpression' && node.callee.name === 'Uint8Array') {
    const values = node.arguments[0]?.elements?.map(element => element?.value);
    if (values?.slice(0, 4).join() === '0,97,115,109') yield Buffer.from(values);
  }
  for (const value of Object.values(node)) {
    if (value && typeof value === 'object') yield* kernels(value);
  }
}
outputs.audiojs = [...kernels(parseAst(await readFile('dist/assets/' + wavName, 'utf8')))].map(bytes => {
  assert.ok(WebAssembly.validate(bytes), 'invalid audiojs kernel');
  return {
    sha256: createHash('sha256').update(bytes).digest('hex'),
    wasmBytes: bytes.length, wasmGzipBytes: gzipSync(bytes).length, embeddedIn: wavName,
  };
});
console.log(JSON.stringify(outputs, null, 2));
