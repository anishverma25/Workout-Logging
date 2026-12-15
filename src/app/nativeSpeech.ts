import { SpeechRecognition } from '@capacitor-community/speech-recognition';
import type { SpeechRecognitionLike, SpeechResultLike } from '@/features/food/speech';

/**
 * The phone's own speech recognition in the store apps (store build only; the website never
 * loads this file). iOS's web view has no Web Speech, so this stands in for it with the same
 * shape: `listenPatiently` and every voice screen work on top of it unchanged. Partial results
 * arrive as the person speaks; when listening stops, the last one is the final result.
 */
export class NativeSpeech implements SpeechRecognitionLike {
  lang = 'en-IN';
  interimResults = true;
  continuous = false;
  maxAlternatives = 3;
  onresult: SpeechRecognitionLike['onresult'] = null;
  onend: (() => void) | null = null;
  onerror: ((e: { error?: string }) => void) | null = null;

  private last: string[] = [];
  private aborted = false;
  private ended = false;
  private handles: { remove: () => Promise<void> }[] = [];

  start() {
    void this.run();
  }

  stop() {
    void SpeechRecognition.stop().catch(() => this.end());
  }

  abort() {
    this.aborted = true;
    void SpeechRecognition.stop().catch(() => undefined);
    this.end();
  }

  private emit(final: boolean) {
    if (!this.last.length || this.aborted) return;
    const result = Object.assign(
      this.last.map((transcript) => ({ transcript })),
      { isFinal: final },
    ) as unknown as SpeechResultLike;
    this.onresult?.({ resultIndex: 0, results: [result] });
  }

  private end() {
    if (this.ended) return;
    this.ended = true;
    for (const h of this.handles) void h.remove().catch(() => undefined);
    this.handles = [];
    if (!this.aborted) this.emit(true);
    this.onend?.();
  }

  private async run() {
    try {
      if (!(await SpeechRecognition.available()).available) {
        this.onerror?.({ error: 'service-not-allowed' });
        this.end();
        return;
      }
      let state = (await SpeechRecognition.checkPermissions()).speechRecognition;
      if (state !== 'granted') state = (await SpeechRecognition.requestPermissions()).speechRecognition;
      if (state !== 'granted') {
        this.onerror?.({ error: 'not-allowed' });
        this.end();
        return;
      }
      this.handles.push(
        await SpeechRecognition.addListener('partialResults', (data) => {
          this.last = (data.matches ?? []).filter(Boolean).slice(0, this.maxAlternatives);
          this.emit(false);
        }),
        await SpeechRecognition.addListener('listeningState', (data) => {
          if (data.status === 'stopped') this.end();
        }),
      );
      await SpeechRecognition.start({
        language: this.lang,
        maxResults: this.maxAlternatives,
        partialResults: true,
        popup: false,
      });
    } catch {
      this.onerror?.({ error: 'network' });
      this.end();
    }
  }
}
