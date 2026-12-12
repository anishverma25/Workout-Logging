// The moderation email (December 2026, for the app stores): open Community reports and photos
// from new accounts waiting for review, sent to the team so each is looked at within 24 hours.
// Shared by the `moderation` Edge Function and the fake Supabase used in tests.

export interface PendingReport {
  id: number;
  kind: string;
  reason: string;
  priority: string | null;
  at: string;
}

export interface PendingPhoto {
  id: string;
  post: string;
  at: string;
}

export interface Pending {
  reports: PendingReport[];
  photos: PendingPhoto[];
}

export interface ModerationDeps {
  /** The Brevo API key; without one nothing is read, marked or sent. */
  apiKey: string;
  to: string;
  from: string;
  rpc(fn: string, args?: Record<string, unknown>): Promise<unknown>;
  send(email: { subject: string; text: string; to: string; from: string }): Promise<boolean>;
}

const REASON: Record<string, string> = {
  harassment: 'Harassment or hate',
  explicit: 'Sexual or violent content',
  spam: 'Spam or scam',
  health_risk: 'Dangerous health advice',
  self_harm: 'Self-harm',
  privacy: 'Private details or photos',
  other: 'Something else',
};

const asArray = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);

export function parsePending(v: unknown): Pending {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  return {
    reports: asArray<PendingReport>(o.reports).filter((r) => typeof r?.id === 'number'),
    photos: asArray<PendingPhoto>(o.photos).filter((p) => typeof p?.id === 'string'),
  };
}

/** The email for what is waiting, or null when nothing is. */
export function moderationEmail(p: Pending): { subject: string; text: string } | null {
  if (!p.reports.length && !p.photos.length) return null;
  const parts: string[] = [];
  if (p.reports.length)
    parts.push(`${p.reports.length} report${p.reports.length === 1 ? '' : 's'}`);
  if (p.photos.length)
    parts.push(`${p.photos.length} photo${p.photos.length === 1 ? '' : 's'} to review`);
  const lines: string[] = ['Community needs a look. Please review within 24 hours.', ''];
  if (p.reports.length) {
    lines.push('Reports:');
    for (const r of p.reports)
      lines.push(
        `- #${r.id}: ${REASON[r.reason] ?? r.reason} (${r.kind})${r.priority === 'urgent' ? ', urgent' : ''}`,
      );
    lines.push('', 'See them with: select * from public.community_owner_pending_reports;', '');
  }
  if (p.photos.length) {
    lines.push('Photos from new accounts:');
    for (const ph of p.photos) lines.push(`- photo ${ph.id} in post ${ph.post}`);
    lines.push(
      '',
      'See them with: select * from public.community_owner_pending_photos;',
      "Approve: select public.community_owner_restore_content('media', '<photo_id>', 'approved');",
      "Hide: select public.community_owner_hide_content('media', '<photo_id>', '<reason>');",
      '',
    );
  }
  lines.push('Full steps: docs/community-owner-sql.md');
  return { subject: `Macrotrophy Community: ${parts.join(' and ')}`, text: lines.join('\n') };
}

/** Reads what is waiting, emails it, and marks it emailed only when the email went. */
export async function runModeration(
  deps: ModerationDeps,
): Promise<{ sent: boolean; count: number }> {
  if (!deps.apiKey || !deps.to) return { sent: false, count: 0 };
  const pending = parsePending(await deps.rpc('moderation_unnotified'));
  const email = moderationEmail(pending);
  if (!email) return { sent: false, count: 0 };
  const ok = await deps.send({ ...email, to: deps.to, from: deps.from });
  if (!ok) return { sent: false, count: 0 };
  await deps.rpc('moderation_mark_notified', {
    p_reports: pending.reports.map((r) => r.id),
    p_photos: pending.photos.map((p) => p.id),
  });
  return { sent: true, count: pending.reports.length + pending.photos.length };
}
