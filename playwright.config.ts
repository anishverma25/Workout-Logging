import { defineConfig, devices } from '@playwright/test';
import { RELEASE_ID } from './src/app/layout/whatsNewStore';

/**
 * Optional override for sandboxes that cannot download Playwright's browser build.
 * Point PW_CHROMIUM_PATH at a local Chromium; leave it unset everywhere else.
 */
const executablePath = process.env.PW_CHROMIUM_PATH;

/**
 * The release announcement is marked seen, so it never covers what a test is doing. Read from
 * the app, so a new release never needs this file changed.
 */
const seenAnnouncement = (origin: string) => ({
  cookies: [],
  origins: [{ origin, localStorage: [{ name: 'overload.whatsNew', value: RELEASE_ID }] }],
});

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  // Every test creates an account first, and many load the demo athlete into it.
  timeout: 60_000,
  retries: process.env.CI ? 1 : 0,
  use: {
    baseURL: 'http://localhost:5175',
    storageState: seenAnnouncement('http://localhost:5175'),
    timezoneId: 'Asia/Kolkata',
    trace: 'retain-on-failure',
    ...(executablePath ? { launchOptions: { executablePath } } : {}),
  },
  projects: [
    { name: 'mobile', use: { ...devices['Pixel 7'] }, testIgnore: /(pwa|store)\.spec\.ts/ },
    {
      name: 'desktop',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } },
      testIgnore: /(pwa|store)\.spec\.ts/,
    },
    {
      // The production build (service worker, security headers), served by `vite preview`.
      name: 'pwa',
      testMatch: /pwa\.spec\.ts/,
      use: {
        ...devices['Pixel 7'],
        baseURL: 'http://localhost:4175',
        storageState: seenAnnouncement('http://localhost:4175'),
      },
    },
    {
      // The App Store and Play Store apps' files (pnpm build:store), served as Capacitor does.
      name: 'store',
      testMatch: /store\.spec\.ts/,
      use: {
        ...devices['Pixel 7'],
        baseURL: 'http://localhost:4185',
        storageState: seenAnnouncement('http://localhost:4185'),
      },
    },
  ],
  webServer: [
    {
      // Local stand-in for Supabase: real migrations and row level security on PGlite.
      command: 'node tests/fake-supabase/server.ts',
      url: 'http://localhost:54329/health',
      reuseExistingServer: !process.env.CI,
    },
    {
      // Its own port and mode, so a normal `pnpm dev` (no accounts) is never reused here.
      command: 'pnpm exec vite --mode e2e --port 5175 --strictPort',
      url: 'http://localhost:5175',
      reuseExistingServer: !process.env.CI,
    },
    {
      command:
        'pnpm exec vite build --mode e2e --outDir dist-e2e --emptyOutDir && pnpm exec vite preview --mode e2e --outDir dist-e2e --port 4175 --strictPort',
      url: 'http://localhost:4175',
      reuseExistingServer: !process.env.CI,
      timeout: 180_000,
    },
    {
      command: 'node tests/store/serve.mjs',
      url: 'http://localhost:4185',
      reuseExistingServer: !process.env.CI,
      timeout: 180_000,
    },
  ],
});
