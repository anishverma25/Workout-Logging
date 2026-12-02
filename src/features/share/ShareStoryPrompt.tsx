import { ImageUp } from 'lucide-react';
import { cn } from '@/lib/cn';

/**
 * Owner, 2 Dec 2026: right after a workout is finished, ask to share it as a story, so nobody
 * has to find Share in a menu. One tap opens the story editor with this workout.
 */
export function ShareStoryPrompt({
  onShare,
  records,
  className,
}: {
  onShare: () => void;
  /** Records were set: the card leads with them. */
  records: number;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onShare}
      className={cn(
        'pressable chrome flex w-full items-center gap-3 rounded-card bg-surface p-4 text-left',
        className,
      )}
      data-share-prompt
    >
      <span
        className="flex size-11 shrink-0 items-center justify-center rounded-tile bg-lime text-on-lime"
        aria-hidden
      >
        <ImageUp className="size-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="type-headline block text-text-1">
          {records > 0 ? 'Share your new record' : 'Share it to your story'}
        </span>
        <span className="type-meta block text-text-2">
          A story card of this workout, ready for Instagram or WhatsApp
        </span>
      </span>
      <span className="type-subhead shrink-0 font-semibold text-lime">Share</span>
    </button>
  );
}
