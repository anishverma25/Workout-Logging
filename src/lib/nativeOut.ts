/**
 * Hands a file or a message to the store apps' share sheet. Returns false on the website (and
 * loads nothing there: `__NATIVE__` is a build constant), so callers keep their web behaviour.
 */
export async function nativeShareFile(blob: Blob, name: string): Promise<boolean> {
  if (!__NATIVE__) return false;
  const m = await import('@/app/nativeShare');
  await m.shareFile(blob, name);
  return true;
}

export async function nativeShareText(input: {
  title?: string;
  text: string;
  url?: string;
}): Promise<boolean> {
  if (!__NATIVE__) return false;
  const m = await import('@/app/nativeShare');
  await m.shareText(input);
  return true;
}
