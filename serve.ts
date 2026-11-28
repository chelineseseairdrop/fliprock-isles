// A development web server for game/, standard library only: `node serve.ts --port 8080`. It exists so
// the entry can be played from a clean checkout without a build step or a dependency. It answers GET and
// HEAD, sends the MIME types a WebGL page needs, refuses any path that resolves outside game/, and
// otherwise stays out of the way. It is not meant for the open internet.
import { createReadStream, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('./game', import.meta.url)));

/** Read a positive numeric `--flag value`, or fall back. */
function numericFlag(name: string, fallback: number): number {
  const args = process.argv.slice(2);
  const at = args.indexOf(`--${name}`);
  if (at === -1) return fallback;
  const value = Number(args[at + 1]);
  return Number.isInteger(value) && value > 0 && value < 65536 ? value : fallback;
}

const port = numericFlag('port', 8080);
// Loopback by default; `--host` opens it to the local network for testing on a phone.
const host = process.argv.includes('--host') ? '0.0.0.0' : '127.0.0.1';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.bin': 'application/octet-stream',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.txt': 'text/plain; charset=utf-8',
};

/** The file a URL path names, or null when it would step outside game/. */
function resolveFile(pathname: string): string | null {
  let decoded: string;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  const withIndex = decoded.endsWith('/') ? `${decoded}index.html` : decoded;
  const file = resolve(join(root, normalize(withIndex)));
  // The prefix check has to include the separator, or game-something/ would slip through.
  if (file !== root && !file.startsWith(root + sep)) return null;
  return file;
}

const server = createServer((request, response) => {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.writeHead(405, { allow: 'GET, HEAD' }).end('method not allowed');
    return;
  }

  const url = new URL(request.url ?? '/', 'http://localhost');
  const file = resolveFile(url.pathname);
  if (file === null) {
    response.writeHead(403, { 'content-type': 'text/plain; charset=utf-8' }).end('forbidden');
    return;
  }

  // statSync also tells a directory apart from a file, so a folder path is a plain 404.
  let size: number;
  try {
    const stats = statSync(file);
    if (!stats.isFile()) throw new Error('not a file');
    size = stats.size;
  } catch {
    response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('not found');
    return;
  }

  response.writeHead(200, {
    'content-type': TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream',
    'content-length': size,
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
  });

  if (request.method === 'HEAD') {
    response.end();
    return;
  }

  const stream = createReadStream(file);
  stream.on('error', () => response.destroy());
  stream.pipe(response);
});

server.listen(port, host, () => {
  console.log(`Fliprock Isles is on http://${host}:${port}`);
});

// Ctrl-C with a browser holding a keep-alive socket should still exit cleanly.
process.on('SIGINT', () => {
  server.close(() => process.exit(0));
});

// Authored in this session.
