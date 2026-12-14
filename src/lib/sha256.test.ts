import { createHash } from 'node:crypto';
import { randomNonce, sha256Hex } from './sha256';

const node = (s: string) => createHash('sha256').update(s, 'utf8').digest('hex');

describe('sha256Hex', () => {
  it('matches the standard for every length around the block edges and non-ASCII text', () => {
    const cases = ['', 'abc', 'à¤¨à¤®à¤¸à¥à¤¤à¥‡ नमस्ते', 'x'.repeat(1000)];
    for (let n = 50; n <= 130; n++) cases.push('a'.repeat(n));
    for (const s of cases) expect(sha256Hex(s)).toBe(node(s));
  });

  it('hashes random nonces the same way Supabase will check them', () => {
    for (let i = 0; i < 20; i++) {
      const raw = randomNonce();
      expect(raw).toMatch(/^[0-9a-f]{64}$/);
      expect(sha256Hex(raw)).toBe(node(raw));
    }
  });
});
