import { execFileSync } from 'node:child_process';

const env = {
  ...process.env,
  IMAGE_TOOLS_DIRECTION: 'video',
  IMAGE_TOOLS_READY_DIRECTIONS: 'photo,documents,audio',
  IMAGE_TOOLS_BASE: '/',
  VIDEO_PRODUCTION: 'true',
  SITE_ORIGIN: 'https://video.goldlexx.ru',
};

const commands = [
  ['scripts/stage-release-pdf-engines.mjs'],
  ['node_modules/typescript/bin/tsc', '--noEmit'],
  ['node_modules/vite/bin/vite.js', 'build'],
  ['scripts/static.mjs'],
];

for (const args of commands) {
  execFileSync(process.execPath, args, { env, stdio: 'inherit' });
}
