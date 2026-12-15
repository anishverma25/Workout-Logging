import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// The iPhone app's privacy manifest must match the App Store privacy answers
// (docs/store-review-notes.md, section 3) and be bundled with the app.
const manifest = readFileSync(new URL('../../ios/App/App/PrivacyInfo.xcprivacy', import.meta.url), 'utf8');
const project = readFileSync(new URL('../../ios/App/App.xcodeproj/project.pbxproj', import.meta.url), 'utf8');

const TYPES = [
  'Name', 'EmailAddress', 'Health', 'Fitness', 'SensitiveInfo', 'PhotosorVideos', 'CustomerSupport',
  'OtherUserContent', 'UserID', 'DeviceID', 'PurchaseHistory', 'ProductInteraction', 'CrashData',
  'OtherDiagnosticData',
];

describe('iOS privacy manifest', () => {
  it('declares no tracking', () => {
    expect(manifest).toMatch(/<key>NSPrivacyTracking<\/key>\s*<false\/>/);
    expect(manifest).not.toMatch(/NSPrivacyCollectedDataTypeTracking<\/key>\s*<true\/>/);
  });

  it('lists exactly the 14 data types from the App Store answers', () => {
    const found = [...manifest.matchAll(/<string>NSPrivacyCollectedDataType(?!Purpose)(\w+)<\/string>/g)].map((m) => m[1]);
    expect(found.sort()).toEqual([...TYPES].sort());
  });

  it('is copied into the app by the Xcode project', () => {
    expect(project).toMatch(/\/\* PrivacyInfo\.xcprivacy in Resources \*\/,/);
    expect(project).toMatch(/path = PrivacyInfo\.xcprivacy;/);
  });
});
