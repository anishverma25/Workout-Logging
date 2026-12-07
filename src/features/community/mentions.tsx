import { Link } from 'react-router';
import type { MentionSuggestion } from '@/app/forum';
import { splitMentions } from '@/domain/community/mentions';
import { cn } from '@/lib/cn';
import { VerifiedBadge } from './VerifiedBadge';

/** The names to choose from, as a row of chips that keeps the keyboard open. */
export function MentionList({
  list,
  pick,
  className,
}: {
  list: MentionSuggestion[];
  pick: (username: string) => void;
  className?: string;
}) {
  return (
    <div
      role="listbox"
      aria-label="People to tag"
      className={cn('flex gap-2 overflow-x-auto pb-0.5', className)}
      data-scroll-x
      data-mention-list
    >
      {list.map((m) => (
        <button
          key={m.username}
          type="button"
          role="option"
          aria-selected={false}
          data-keep-keyboard
          // Keeps the text box focused, so the keyboard stays up on phones.
          onPointerDown={(e) => e.preventDefault()}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => pick(m.username)}
          className="pressable type-subhead inline-flex h-9 shrink-0 items-center gap-1 rounded-full bg-surface-2 px-3.5 font-semibold text-text-1 ring-1 ring-border"
          data-mention-option={m.username}
        >
          @{m.username}
          {m.verified ? <VerifiedBadge size={14} interactive={false} /> : null}
        </button>
      ))}
    </div>
  );
}

/** Text with each @username linked to that member's profile. */
export function MentionText({ text }: { text: string }) {
  return (
    <>
      {splitMentions(text).map((s, i) =>
        'mention' in s ? (
          <Link
            key={i}
            to={`/community/u/${s.mention}`}
            className="font-semibold text-lime"
            data-mention-link={s.mention}
          >
            @{s.mention}
          </Link>
        ) : (
          <span key={i}>{s.text}</span>
        ),
      )}
    </>
  );
}
