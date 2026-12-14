import { readFileSync } from 'node:fs';
import { nativeHtml } from '../../build/native';

/** The store apps' index.html (build/native.ts) against the real page. */
const page = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
const html = nativeHtml(page);

describe('store app page', () => {
  it('leaves out the public home page and the script that shows it', () => {
    expect(page).toContain('id="landing"');
    expect(html).not.toContain('id="landing"');
    expect(html).not.toContain('<!-- landing:start -->');
    expect(html).not.toMatch(/setAttribute\("data-landing"/);
    expect(html).not.toContain('overload.seenTour');
  });

  it('keeps the start-up check, the boot mark and the app root', () => {
    expect(html).toContain('w.__overload');
    expect(html).toContain('id="boot"');
    expect(html).toContain('id="root"');
    expect(html).toContain('/src/main.tsx');
  });

  it('drops the web manifest and preloads the app font instead', () => {
    expect(html).not.toContain('rel="manifest"');
    expect(html).toContain('href="/fonts/inter-400.woff2"');
  });

  it('keeps every other inline script', () => {
    const scripts = (s: string) => s.match(/<script>[\s\S]*?<\/script>/g) ?? [];
    const landingOnly = scripts(page).filter(
      (s) =>
        s.includes('data-landing') && (s.includes('overload.seenTour') || s.includes('#landing')),
    );
    expect(scripts(html).length).toBe(scripts(page).length - landingOnly.length);
  });

  it('never zooms in the app, while the website keeps zoom', () => {
    const viewport = (s: string) => /name="viewport"\s+content="([^"]*)"/.exec(s)?.[1] ?? '';
    expect(viewport(html)).toContain('maximum-scale=1.0');
    expect(viewport(html)).toContain('user-scalable=no');
    expect(viewport(html)).toContain('viewport-fit=cover');
    expect(viewport(page)).not.toContain('maximum-scale');
  });
});
