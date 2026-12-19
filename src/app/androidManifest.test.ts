import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// The Play Store app asks only for what it uses (docs/store-apps.md). Plugins declare more
// (the Health plugin asks for every type); the app's manifest removes the rest. If a plugin
// update adds a permission, this fails until it is removed or deliberately kept.
const root = new URL('../../', import.meta.url).pathname;
const app = readFileSync(join(root, 'android/app/src/main/AndroidManifest.xml'), 'utf8');

const pluginManifests = (() => {
  const pnpm = join(root, 'node_modules/.pnpm');
  const out: string[] = [];
  for (const dir of readdirSync(pnpm)) {
    if (!/^@(capacitor|capgo|capacitor-community)\+/.test(dir)) continue;
    const scope = dir.split('+')[0]!;
    const name = dir.slice(scope.length + 1).split('@')[0]!;
    const file = join(pnpm, dir, 'node_modules', scope, name, 'android/src/main/AndroidManifest.xml');
    try {
      out.push(readFileSync(file, 'utf8'));
    } catch {
      // No Android part.
    }
  }
  return out;
})();

const perms = (xml: string) =>
  [...xml.matchAll(/<uses-permission[^>]*android:name="([^"]+)"([^>]*)\/?>/g)].map((m) => ({
    name: m[1]!,
    removed: /tools:node="remove"/.test(m[2] ?? '') || /tools:node="remove"/.test(m[0]),
  }));

const removed = new Set(perms(app).filter((p) => p.removed).map((p) => p.name));
const kept = new Set(
  [...pluginManifests.flatMap(perms), ...perms(app)]
    .filter((p) => !p.removed && !removed.has(p.name))
    .map((p) => p.name),
);

describe('Android permissions', () => {
  it('reads only steps, active calories, exercise and weight from Health Connect', () => {
    const health = [...kept].filter((p) => p.startsWith('android.permission.health.')).sort();
    expect(health).toEqual([
      'android.permission.health.READ_ACTIVE_CALORIES_BURNED',
      'android.permission.health.READ_EXERCISE',
      'android.permission.health.READ_STEPS',
      'android.permission.health.READ_WEIGHT',
    ]);
  });

  it('never asks for exact alarms (Play restricts them; reminders are inexact)', () => {
    expect(kept.has('android.permission.SCHEDULE_EXACT_ALARM')).toBe(false);
    expect(kept.has('android.permission.USE_EXACT_ALARM')).toBe(false);
  });

  it('keeps notifications, camera and the microphone for voice logging', () => {
    for (const p of ['POST_NOTIFICATIONS', 'CAMERA', 'RECORD_AUDIO', 'INTERNET'])
      expect(kept.has(`android.permission.${p}`)).toBe(true);
  });

  it('points Health Connect’s “why” page at the privacy policy', () => {
    const strings = readFileSync(join(root, 'android/app/src/main/res/values/strings.xml'), 'utf8');
    expect(strings).toContain(
      '<string name="health_connect_privacy_policy_url" translatable="false">https://macrotrophy.in/privacy</string>',
    );
  });

  it('never commits the upload key or its passwords', () => {
    const ignore = readFileSync(join(root, 'android/.gitignore'), 'utf8');
    expect(ignore).toMatch(/^keystore\.properties$/m);
    expect(ignore).toMatch(/^\*\.jks$/m);
  });
});
