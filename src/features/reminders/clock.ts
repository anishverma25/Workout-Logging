/** "18:30" as the phone shows times ("6:30 pm" or "18:30", by the phone's own setting). */
export function clockLabel(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number) as [number, number];
  return new Date(2026, 0, 1, h, m).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

export const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
