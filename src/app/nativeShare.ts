import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

/**
 * Files and links leave the store apps through the phone's share sheet (store build only; the
 * website never loads this file). The app's web view cannot download, so a card, a PDF or a CSV
 * is written to the app's cache and handed to the sheet, which offers Save Image, Save to Files,
 * WhatsApp, Instagram and the rest.
 */

const blobToBase64 = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1] ?? '');
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });

/** A safe file name: letters, digits, dot, dash and underscore. */
const safeName = (name: string) => name.replace(/[^\w.-]+/g, '-').slice(0, 80) || 'macrotrophy';

export async function shareFile(blob: Blob, name: string): Promise<void> {
  const { uri } = await Filesystem.writeFile({
    path: `share/${safeName(name)}`,
    data: await blobToBase64(blob),
    directory: Directory.Cache,
    recursive: true,
  });
  try {
    await Share.share({ files: [uri] });
  } catch (e) {
    // Closing the sheet without choosing is not a failure.
    if (!/cancel/i.test(e instanceof Error ? e.message : String(e))) throw e;
  }
}

export async function shareText(input: { title?: string; text: string; url?: string }) {
  try {
    await Share.share({ title: input.title, text: input.text, url: input.url });
  } catch (e) {
    if (!/cancel/i.test(e instanceof Error ? e.message : String(e))) throw e;
  }
}
