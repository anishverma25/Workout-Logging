// The store apps' web files for the end-to-end tests (`store` project, tests/e2e/store.spec.ts):
// builds them against the fake Supabase into dist-store-e2e/ and serves them the way Capacitor
// does on the phone: a path with no file extension gets index.html, a missing file is a 404,
// and there are no website headers (no CSP, no service worker file, no redirects).
import { execFileSync } from 'node:child_process';
import { createReadStream, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';

const OUT = 'dist-store-e2e';
const PORT = Number(process.env.STORE_PORT ?? 4185);

const env = { ...process.env, STORE_OUT_DIR: OUT, STORE_ALLOW_LOCAL_SERVER: '1' };
for (const line of readFileSync('.env.e2e', 'utf8').split('\n')) {
  const m = /^(VITE_[A-Z_]+)=(.*)$/.exec(line.trim());
  if (m) env[m[1]] = m[2];
}
execFileSync(process.execPath, ['scripts/build-store.mjs'], { stdio: 'inherit', env });

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.wasm': 'application/wasm',
};

createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname);
  const file = normalize(join(OUT, path));
  if (!file.startsWith(OUT)) {
    res.writeHead(403).end();
    return;
  }
  let target = file;
  try {
    if (statSync(file).isDirectory()) target = join(OUT, 'index.html');
  } catch {
    if (extname(path)) {
      res.writeHead(404).end('Not found');
      return;
    }
    target = join(OUT, 'index.html');
  }
  res.writeHead(200, { 'content-type': TYPES[extname(target)] ?? 'application/octet-stream' });
  createReadStream(target).pipe(res);
}).listen(PORT, () => console.log(`Store build served on http://localhost:${PORT}`));
