// Builds the store apps' icons and launch screens from the Macrotrophy mark
// (`public/landing/mark.svg`), drawn the same way as the website's icons
// (scripts/generate-icons.mjs), rendered with Chromium (Playwright). Run after changing the mark:
// `node scripts/generate-store-assets.mjs`.
//
// iPhone: the 1024 px App Store icon (square and opaque: iOS rounds it) and the launch screen,
// which matches the web page's first paint (#boot in index.html: the icon at 48 points, 60%
// opacity, on black), so opening the app shows one continuous picture.
// Android: launcher icons (legacy square and round, and the adaptive foreground on a dark
// background) and the launch picture for older Android versions.
import { readFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

const mark = readFileSync('public/landing/mark.svg', 'utf8')
  .replace(/^<svg[^>]*>/, '')
  .replace(/<\/svg>\s*$/, '');

const BG = '#050505';

/** The website's icon: the mark on a near-black square with a faint champagne glow. */
function icon({ width, rx, clip = 'rect' }) {
  const glow = (id, at, o) =>
    `<radialGradient id="${id}" cx="${at}" cy="${at}" r="0.7"><stop offset="0" stop-color="#D8BE8A" stop-opacity="${o}"/><stop offset="1" stop-color="#D8BE8A" stop-opacity="0"/></radialGradient>`;
  const shape = (fill) =>
    clip === 'circle'
      ? `<circle cx="256" cy="256" r="256" fill="${fill}"/>`
      : `<rect width="512" height="512" rx="${rx}" fill="${fill}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><defs>${glow('a', 0, 0.18)}${glow('b', 1, 0.14)}</defs>
${shape(BG)}${shape('url(#a)')}${shape('url(#b)')}
<g transform="translate(256 262) scale(${(width / 100).toFixed(3)})">${mark}</g>
</svg>`;
}

/** The mark alone on transparent, for Android's adaptive icon (108 dp with a 66 dp safe zone). */
const foreground = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
<g transform="translate(256 262) scale(${(190 / 100).toFixed(3)})">${mark}</g></svg>`;

/** A launch picture: black, with the rounded web icon at `iconPx`, 60% opaque, in the centre. */
function splash(w, h, iconPx) {
  const inner = icon({ width: 370, rx: 112 })
    .replace(/^<svg[^>]*>/, '')
    .replace(/<\/svg>$/, '');
  const s = iconPx / 512;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}"><rect width="${w}" height="${h}" fill="#000"/>
<g opacity="0.6" transform="translate(${(w - iconPx) / 2} ${(h - iconPx) / 2}) scale(${s})">${inner}</g></svg>`;
}

const IOS = 'ios/App/App/Assets.xcassets';
const RES = 'android/app/src/main/res';
const DENSITIES = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };

const jobs = [
  // iOS applies its own corner mask and refuses transparency in the App Store icon.
  {
    path: `${IOS}/AppIcon.appiconset/AppIcon-512@2x.png`,
    w: 1024,
    h: 1024,
    svg: icon({ width: 340, rx: 0 }),
    opaque: true,
  },
];
// The launch screen scales this square to fill the phone's height (about 0.31 on an iPhone 15),
// so 154 px here is the 48 points of the web page's boot mark.
for (const name of ['splash-2732x2732.png', 'splash-2732x2732-1.png', 'splash-2732x2732-2.png'])
  jobs.push({
    path: `${IOS}/Splash.imageset/${name}`,
    w: 2732,
    h: 2732,
    svg: splash(2732, 2732, 154),
    opaque: true,
  });

for (const [d, k] of Object.entries(DENSITIES)) {
  const launcher = Math.round(48 * k);
  jobs.push({
    path: `${RES}/mipmap-${d}/ic_launcher.png`,
    w: launcher,
    h: launcher,
    svg: icon({ width: 340, rx: 96 }),
  });
  jobs.push({
    path: `${RES}/mipmap-${d}/ic_launcher_round.png`,
    w: launcher,
    h: launcher,
    svg: icon({ width: 300, rx: 0, clip: 'circle' }),
  });
  const fg = Math.round(108 * k);
  jobs.push({
    path: `${RES}/mipmap-${d}/ic_launcher_foreground.png`,
    w: fg,
    h: fg,
    svg: foreground,
  });
  // Older Android shows this picture before the app draws (Android 12 and later use the icon).
  const [pw, ph] = [Math.round(320 * k), Math.round(480 * k)];
  const mark = Math.round(48 * k);
  jobs.push({
    path: `${RES}/drawable-port-${d}/splash.png`,
    w: pw,
    h: ph,
    svg: splash(pw, ph, mark),
    opaque: true,
  });
  jobs.push({
    path: `${RES}/drawable-land-${d}/splash.png`,
    w: ph,
    h: pw,
    svg: splash(ph, pw, mark),
    opaque: true,
  });
}
jobs.push({
  path: `${RES}/drawable/splash.png`,
  w: 480,
  h: 800,
  svg: splash(480, 800, 72),
  opaque: true,
});

const browser = await chromium.launch(
  process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {},
);
const page = await browser.newPage();
for (const j of jobs) {
  await page.setViewportSize({ width: j.w, height: j.h });
  const svg = j.svg.replace('<svg ', `<svg width="${j.w}" height="${j.h}" `);
  await page.setContent(
    `<html><body style="margin:0;background:${j.opaque ? '#000' : 'transparent'}">${svg}</body></html>`,
  );
  await page.locator('svg').screenshot({ path: j.path, omitBackground: !j.opaque });
  console.log(`${j.path} (${j.w}x${j.h})`);
}
await browser.close();
