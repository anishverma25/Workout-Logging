import { describe, expect, it, vi } from 'vitest';
import {
  moderationEmail,
  parsePending,
  runModeration,
  type ModerationDeps,
} from '../../supabase/functions/_shared/moderation.ts';

const pending = {
  reports: [
    { id: 7, kind: 'post', reason: 'explicit', priority: 'urgent', at: '2026-12-13T00:00:00Z' },
  ],
  photos: [{ id: 'a1', post: 'p1', at: '2026-12-13T00:00:00Z' }],
};

function deps(over: Partial<ModerationDeps> = {}) {
  const calls: { fn: string; args?: Record<string, unknown> }[] = [];
  const d: ModerationDeps = {
    apiKey: 'key',
    to: 'team@macrotrophy.in',
    from: 'team@macrotrophy.in',
    rpc: vi.fn(async (fn: string, args?: Record<string, unknown>) => {
      calls.push({ fn, args });
      return fn === 'moderation_unnotified' ? pending : null;
    }),
    send: vi.fn(async () => true),
    ...over,
  };
  return { d, calls };
}

describe('moderation email', () => {
  it('lists reports and photos with the owner SQL', () => {
    const e = moderationEmail(parsePending(pending))!;
    expect(e.subject).toBe('Macrotrophy Community: 1 report and 1 photo to review');
    expect(e.text).toContain('Sexual or violent content (post), urgent');
    expect(e.text).toContain('community_owner_pending_photos');
    expect(e.text).not.toMatch(/—/);
    expect(moderationEmail({ reports: [], photos: [] })).toBeNull();
  });

  it('marks items emailed only after the email went', async () => {
    const ok = deps();
    expect(await runModeration(ok.d)).toEqual({ sent: true, count: 2 });
    expect(ok.calls.map((c) => c.fn)).toEqual([
      'moderation_unnotified',
      'moderation_mark_notified',
    ]);
    expect(ok.calls[1]!.args).toEqual({ p_reports: [7], p_photos: ['a1'] });

    const failed = deps({ send: vi.fn(async () => false) });
    expect(await runModeration(failed.d)).toEqual({ sent: false, count: 0 });
    expect(failed.calls.map((c) => c.fn)).toEqual(['moderation_unnotified']);
  });

  it('does nothing without an email key', async () => {
    const none = deps({ apiKey: '' });
    expect(await runModeration(none.d)).toEqual({ sent: false, count: 0 });
    expect(none.calls).toEqual([]);
  });
});
