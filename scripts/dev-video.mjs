process.env.IMAGE_TOOLS_DIRECTION = 'video';
process.env.IMAGE_TOOLS_READY_DIRECTIONS = 'photo,documents,audio';
process.env.IMAGE_TOOLS_BASE ||= '/';

const { createServer } = await import('vite');
const server = await createServer({ server: { host: '127.0.0.1' } });
await server.listen();
server.printUrls();

let closing = false;
async function close() {
  if (closing) return;
  closing = true;
  await server.close();
}
process.once('SIGINT', () => { void close(); });
process.once('SIGTERM', () => { void close(); });
