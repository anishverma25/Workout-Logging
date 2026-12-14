// Builds the web files the App Store and Play Store apps carry (docs/store-apps.md):
// `vite build --mode store` into dist-store/, then leaves out what only the website needs and
// checks the result. Capacitor copies dist-store/ into the iPhone and Android projects
// (`pnpm cap:sync`). The website's build (`pnpm build`, dist/) is untouched by this.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';

const OUT = process.env.STORE_OUT_DIR || 'dist-store';
const MAPS = `sourcemaps-${OUT.replace(/^dist-/, '')}`;

/** Website-only files that come in from public/: the home page's pictures and the share images. */
const WEBSITE_ONLY = [
  'landing/v4/v',
  'landing/v4/p',
  'landing/v4/s',
  'landing/v4/c',
  'landing/404.html',
  'og-image.png',
  'og-image.jpg',
  'robots.txt',
  'llms.txt',
  'manifest.webmanifest',
];

const FORBIDDEN = [
  { pattern: /overload\.dev\.entitlement/, why: 'development access override' },
  { pattern: /sb_secret_[A-Za-z0-9]/, why: 'Supabase secret key' },
  { pattern: /"role"\s*:\s*"service_role"/, why: 'service role key payload' },
  { pattern: /SUPABASE_SERVICE_ROLE/, why: 'service role key variable' },
];

function files(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : [path];
  });
}

const exists = (path) => {
  try {
    statSync(path);
    return true;
  } catch {
    return false;
  }
};

const vite = join('node_modules', 'vite', 'bin', 'vite.js');
execFileSync(process.execPath, [vite, 'build', '--mode', 'store'], { stdio: 'inherit' });

for (const path of WEBSITE_ONLY) rmSync(join(OUT, path), { recursive: true, force: true });

// Source maps stay on this computer for reading error reports; they never go into the app.
rmSync(MAPS, { recursive: true, force: true });
for (const file of files(OUT).filter((f) => f.endsWith('.map'))) {
  const to = join(MAPS, relative(OUT, file));
  mkdirSync(dirname(to), { recursive: true });
  renameSync(file, to);
}

const problems = [];
for (const file of files(OUT).filter((f) => /\.(js|html|css|json)$/.test(f))) {
  const text = readFileSync(file, 'utf8');
  for (const token of text.match(/eyJ[\w-]+\.eyJ[\w-]+\.[\w-]+/g) ?? []) {
    try {
      const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString());
      if (payload.role === 'service_role') problems.push(`${file}: service role JWT`);
    } catch {
      // Not a JWT.
    }
  }
  if (/\/\/# sourceMappingURL=/.test(text) && file.endsWith('.js'))
    problems.push(`${file}: points to a source map`);
  for (const { pattern, why } of FORBIDDEN)
    if (pattern.test(text)) problems.push(`${file}: ${why}`);
}

const html = readFileSync(join(OUT, 'index.html'), 'utf8');
if (html.includes('id="landing"')) problems.push('index.html still carries the home page');
if (html.includes('rel="manifest"')) problems.push('index.html still links the web manifest');
if (!html.includes('window.__overload') && !html.includes('w.__overload'))
  problems.push('index.html lost the start-up check');
for (const file of ['sw.js', '_headers', '_routes.json', 'sitemap.xml'])
  if (exists(join(OUT, file))) problems.push(`${file} is a website file and must not ship`);
for (const file of ['icon.svg', 'fonts/inter-400.woff2', 'landing/mark.svg'])
  if (!exists(join(OUT, file))) problems.push(`${file} is missing`);
for (const m of html.matchAll(/(?:src|href)="(\/[^"]+)"/g))
  if (!exists(join(OUT, m[1]))) problems.push(`index.html links ${m[1]}, which is missing`);

// Accounts are required everywhere in the app, so a store build without the server is useless.
const code = files(join(OUT, 'assets'))
  .filter((f) => f.endsWith('.js'))
  .map((f) => readFileSync(f, 'utf8'))
  .join('\n');
if (!/https:\/\/[a-z0-9]+\.supabase\.co/.test(code) && !process.env.STORE_ALLOW_LOCAL_SERVER)
  problems.push(
    'no Supabase address in the build: put VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in .env.store.local',
  );
if (/serviceWorker\.register/.test(code))
  problems.push('the build still registers a service worker');

if (problems.length) {
  console.error('Store build check failed:\n' + problems.map((p) => `  - ${p}`).join('\n'));
  process.exit(1);
}
const size = files(OUT).reduce((n, f) => n + statSync(f).size, 0);
console.log(
  `Store build check passed: ${OUT}/ (${(size / 1e6).toFixed(1)} MB), no website files or secret keys.`,
);
