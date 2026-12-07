import { describe, expect, it } from 'vitest';
import { activeMention, insertMention, splitMentions } from './mentions';

describe('mentions', () => {
  it('finds names the way the server does', () => {
    expect(splitMentions('Thanks @Rishi.K, and @om_99!')).toEqual([
      { text: 'Thanks ' },
      { mention: 'rishi.k' },
      { text: ', and ' },
      { mention: 'om_99' },
      { text: '!' },
    ]);
    // Emails, too-short names, doubled dots and a trailing dot are not mentions.
    expect(splitMentions('mail a@b.com or @ab or @a..b')).toEqual([
      { text: 'mail a@b.com or @ab or @a..b' },
    ]);
    expect(splitMentions('see @jay.')).toEqual([
      { text: 'see ' },
      { mention: 'jay' },
      { text: '.' },
    ]);
    expect(splitMentions('@start here')).toEqual([{ mention: 'start' }, { text: ' here' }]);
  });

  it('knows the name being typed', () => {
    expect(activeMention('hi @ri', 6)).toEqual({ start: 3, query: 'ri' });
    expect(activeMention('@', 1)).toEqual({ start: 0, query: '' });
    expect(activeMention('hi @ri now', 10)).toBeNull();
    expect(activeMention('me@ri', 5)).toBeNull();
  });

  it('puts the chosen name in, with one space after it', () => {
    expect(insertMention('hi @ri', { start: 3 }, 6, 'rishi.k')).toEqual({
      text: 'hi @rishi.k ',
      caret: 12,
    });
    expect(insertMention('hi @ri there', { start: 3 }, 6, 'rishi.k')).toEqual({
      text: 'hi @rishi.k there',
      caret: 11,
    });
  });
});
