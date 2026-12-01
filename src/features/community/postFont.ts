import { useEffect, useState, type CSSProperties } from 'react';
import type { PostFont } from '@/app/forum';
import { css, loadFamilies, type Family } from '@/features/share/story/fonts';

/**
 * The five post fonts (December 2026). They reuse the story card faces, self-hosted and loaded
 * only when a post that uses one is on screen (never precached: LAZY_FONTS in build/pwa.ts).
 * Until a face arrives, or offline, the app font shows, so text never disappears.
 */
export const POST_FONTS: { id: PostFont; label: string }[] = [
  { id: 'default', label: 'Default' },
  { id: 'serif', label: 'Editorial' },
  { id: 'bold', label: 'Bold' },
  { id: 'mono', label: 'Mono' },
  { id: 'marker', label: 'Marker' },
];

const FAMILY_OF: Record<Exclude<PostFont, 'default'>, Family> = {
  serif: 'serif',
  bold: 'bric',
  mono: 'mono',
  marker: 'marker',
};

/** How each font sits next to the app's type: sizes are evened out so every one reads well. */
const LOOK: Record<Exclude<PostFont, 'default'>, { title: CSSProperties; body: CSSProperties }> = {
  serif: {
    title: { fontWeight: 400, fontSize: '1.18em', letterSpacing: '-0.01em', lineHeight: 1.12 },
    body: { fontSize: '1.12em', lineHeight: 1.45 },
  },
  bold: {
    title: { fontWeight: 800, letterSpacing: '-0.025em' },
    body: { fontWeight: 400 },
  },
  mono: {
    title: { fontWeight: 700, fontSize: '0.92em', letterSpacing: '-0.02em' },
    body: { fontSize: '0.9em', lineHeight: 1.6 },
  },
  marker: {
    title: { fontWeight: 400, letterSpacing: '0.01em', lineHeight: 1.15 },
    body: { lineHeight: 1.5, letterSpacing: '0.01em' },
  },
};

export function fontFamilyCss(font: PostFont): string | undefined {
  return font === 'default' ? undefined : css(FAMILY_OF[font]);
}

/** Starts loading a post font (once per session) and returns the title and body styles. */
export function usePostFont(font: PostFont): { title?: CSSProperties; body?: CSSProperties } {
  const [, setReady] = useState(0);
  useEffect(() => {
    if (font === 'default') return;
    let live = true;
    void loadFamilies([FAMILY_OF[font]]).then(() => {
      if (live) setReady((n) => n + 1);
    });
    return () => {
      live = false;
    };
  }, [font]);
  if (font === 'default') return {};
  const family = fontFamilyCss(font);
  return {
    title: { ...LOOK[font].title, fontFamily: family },
    body: { ...LOOK[font].body, fontFamily: family },
  };
}

/** Loads every post font, for the picker in the composer. */
export const loadAllPostFonts = () => loadFamilies(Object.values(FAMILY_OF));
