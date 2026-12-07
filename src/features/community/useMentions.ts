import { useEffect, useState, type RefObject } from 'react';
import { suggestMentions, type MentionSuggestion } from '@/app/forum';
import { activeMention, insertMention } from '@/domain/community/mentions';

/** Waits this long after the last key before asking the server for names. */
const SUGGEST_WAIT_MS = 180;

/**
 * Tagging people with @ while writing (owner request, December 2026): follows the caret in a
 * text box, asks the server for usernames that start with what was typed, and puts the chosen
 * one in. The server tells the people named once the post or reply is visible.
 */
export function useMentions(
  ref: RefObject<HTMLTextAreaElement | null>,
  value: string,
  setValue: (v: string) => void,
) {
  const [at, setAt] = useState<{ start: number; query: string } | null>(null);
  // Answers are kept with the query they answer, so a stale one is never shown.
  const [found, setFound] = useState<{ query: string; list: MentionSuggestion[] }>({
    query: '',
    list: [],
  });
  const query = at?.query ?? '';
  const list = query && found.query === query ? found.list : [];
  useEffect(() => {
    if (!query) return;
    let off = false;
    const t = window.setTimeout(() => {
      suggestMentions(query)
        .then((r) => !off && setFound({ query, list: r }))
        .catch(() => !off && setFound({ query, list: [] }));
    }, SUGGEST_WAIT_MS);
    return () => {
      off = true;
      window.clearTimeout(t);
    };
  }, [query]);

  const update = () => {
    const el = ref.current;
    if (!el) return;
    setAt(activeMention(el.value, el.selectionStart ?? el.value.length));
  };
  const pick = (username: string) => {
    const el = ref.current;
    if (!at) return;
    const r = insertMention(value, at, el?.selectionStart ?? value.length, username);
    setValue(r.text);
    setAt(null);
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(r.caret, r.caret);
    });
  };
  return {
    /** Spread on the textarea. */
    bind: { onSelect: update, onKeyUp: update, onClick: update, onBlur: () => setAt(null) },
    open: !!at && list.length > 0,
    list,
    pick,
  };
}
