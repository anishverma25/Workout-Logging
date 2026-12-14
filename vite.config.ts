/// <reference types="vitest/config" />
import { fileURLToPath, URL } from 'node:url';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig, loadEnv } from 'vite';
import { FILE_NAMES, pwa, securityHeaders } from './build/pwa.ts';
import { landingContent, seo } from './build/seo.ts';
import { nativeShell, STORE_MODE, STORE_OUT_DIR } from './build/native.ts';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  // The App Store and Play Store apps (`pnpm build:store`, docs/store-apps.md): their own copy of
  // the files, so no service worker, no public home page and no public pages.
  const native = mode === STORE_MODE;
  return {
    plugins: native
      ? [react(), tailwindcss(), nativeShell()]
      : [react(), tailwindcss(), pwa(env), landingContent(), seo()],
    define: {
      __NATIVE__: JSON.stringify(native),
      // Which build sent a piece of feedback: the commit on Cloudflare Pages, else "local".
      __APP_VERSION__: JSON.stringify(process.env.CF_PAGES_COMMIT_SHA?.slice(0, 7) ?? 'local'),
    },
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url)),
      },
    },
    // Libraries only the report PDF loads, bundled up front in development so the first
    // download does not trigger a dependency reload (production builds are unaffected).
    optimizeDeps: {
      include: ['pdf-lib', '@pdf-lib/fontkit', 'react-dom/server'],
    },
    server: {
      port: 5173,
      host: true,
    },
    // `vite preview` serves the production build with the same headers as hosting, so tests
    // catch anything the Content Security Policy would block.
    preview: {
      headers: securityHeaders(env.VITE_SUPABASE_URL),
    },
    build: {
      target: 'es2022',
      ...(native ? { outDir: STORE_OUT_DIR } : {}),
      // Hidden: maps are made for reading error reports, but the files never ship (verify-build
      // moves them out of dist) and no bundle points to them.
      sourcemap: 'hidden',
      rolldownOptions: { output: FILE_NAMES },
      // Fonts stay files: the Content Security Policy allows fonts from this site only, so a
      // small KaTeX font inlined as a data: address would be refused on the science page.
      assetsInlineLimit: (file: string) => (/\.(woff2?|ttf|otf)$/.test(file) ? false : undefined),
    },
    test: {
      globals: true,
      environment: 'node',
      include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
      setupFiles: ['src/test/setup.ts'],
    },
  };
});
