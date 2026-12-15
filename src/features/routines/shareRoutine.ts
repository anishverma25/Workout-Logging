import { nativeShareText } from '@/lib/nativeOut';
import { db } from '@/data/db';
import { routineToShare } from '@/data/repositories/routineShare';
import { shareLink } from '@/domain/routines/share';
import { publicOrigin } from '@/app/platform';

export type ShareOutcome = 'shared' | 'copied' | 'cancelled' | { link: string };

/**
 * Sends a routine as a link: the phone's share sheet (WhatsApp, Instagram, Messages) where
 * there is one, else the link is copied. When neither works the link comes back to show.
 */
export async function shareRoutine(routineId: string): Promise<ShareOutcome> {
  const shared = await routineToShare(db, routineId);
  const link = shareLink(publicOrigin(), shared);
  const text = `My ${shared.name} routine on Macrotrophy. Open the link to add it to yours.`;
  if (__NATIVE__) {
    try {
      await nativeShareText({ title: shared.name, text, url: link });
      return 'shared';
    } catch {
      // Falls through to copying the link.
    }
  } else if (typeof navigator.share === 'function') {
    try {
      await navigator.share({ title: shared.name, text, url: link });
      return 'shared';
    } catch (err) {
      // Closing the share sheet is not a failure.
      if (err instanceof DOMException && err.name === 'AbortError') return 'cancelled';
    }
  }
  try {
    await navigator.clipboard.writeText(link);
    return 'copied';
  } catch {
    return { link };
  }
}
