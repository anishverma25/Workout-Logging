const key = (userId: string) => `overload.health.card.dismissed.${userId}`;

/** The Apple Health card on Home was closed (or Health connected) for this account here. */
export function healthCardDismissed(userId: string): boolean {
  try {
    return localStorage.getItem(key(userId)) === '1';
  } catch {
    return false;
  }
}

export function dismissHealthCard(userId: string) {
  try {
    localStorage.setItem(key(userId), '1');
  } catch {
    // Hidden for this visit only.
  }
}
