import { createStore } from './store';

/**
 * Microphone + speech-to-text.
 *
 *  - The microphone track is shared with the room over WebRTC (voice chat), see rtc.ts.
 *  - Words are recognised with the browser's built-in speech recogniser (Chrome, Edge, Safari,
 *    Samsung Internet). On Chrome that is Google's server speech model, which is far more accurate
 *    for single words than anything small enough to download to a phone.
 *  - Where the recogniser is missing (Firefox) the game falls back to typing the word.
 */
export interface MicState {
  state: 'off' | 'starting' | 'on' | 'denied' | 'unsupported' | 'error';
  muted: boolean;
}
export const micStore = createStore<MicState>({ state: 'off', muted: false });

/**
 * Turn-taking for voice. While someone says their word, everybody else's microphone is closed
 * (so the speaker's phone can't pick up other voices and type the wrong word), and the speaker's
 * own phone goes quiet (so other players coming out of its speaker can't be heard either).
 * In the lobby, the discussion and the vote everyone can talk freely.
 */
export const voiceGate = createStore<{ send: boolean; hear: boolean; speaker: string | null }>({ send: true, hear: true, speaker: null });

type Rec = {
  lang: string; continuous: boolean; interimResults: boolean; maxAlternatives: number;
  onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null; onend: (() => void) | null;
  start: () => void; stop: () => void; abort: () => void;
};
const RecCtor = (): (new () => Rec) | undefined => {
  const w = window as unknown as { SpeechRecognition?: new () => Rec; webkitSpeechRecognition?: new () => Rec };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
};
export const speechSupported = () => !!RecCtor();

const FILLER = new Set(['um', 'umm', 'uh', 'uhh', 'er', 'hmm', 'like', 'the', 'a', 'an', 'my', 'word', 'is', 'its', "it's", 'okay', 'ok', 'so']);
/** Boil whatever was heard down to the one word the player meant. */
export function oneWord(heard: string): string {
  const words = heard.toLowerCase().replace(/[^\p{L}\p{N}'\- ]/gu, ' ').split(/\s+/).filter(Boolean);
  const real = words.filter((w) => !FILLER.has(w));
  return (real[0] ?? words[0] ?? '').slice(0, 24);
}

class Mic {
  private stream: MediaStream | null = null;
  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private buf: Uint8Array<ArrayBuffer> | null = null;

  /** bumped by stop(): a permission prompt that resolves after stop() must not turn the mic back on */
  private gen = 0;
  /** every speech recognition currently running, so leaving a room can stop them all */
  private listening = new Set<() => void>();

  get on() { return micStore.get().state === 'on'; }
  /** the live track for voice chat (null while off) */
  track(): MediaStreamTrack | null { return this.stream?.getAudioTracks()[0] ?? null; }

  async start(): Promise<boolean> {
    if (this.on) return true;
    if (!navigator.mediaDevices?.getUserMedia) { micStore.set({ state: 'unsupported', muted: false }); return false; }
    micStore.set({ state: 'starting', muted: false });
    const gen = this.gen;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video: false });
      if (gen !== this.gen) { stream.getTracks().forEach((t) => t.stop()); return false; } // the player left while the prompt was open
      this.stream = stream;
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AC();
      void this.ctx.resume().catch(() => {});
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 512;
      this.buf = new Uint8Array(this.analyser.fftSize);
      this.ctx.createMediaStreamSource(this.stream).connect(this.analyser);
      micStore.set({ state: 'on', muted: false });
      this.applyGate();
      return true;
    } catch (e) {
      if (gen !== this.gen) return false;
      const name = (e as { name?: string }).name;
      micStore.set({ state: name === 'NotAllowedError' || name === 'SecurityError' ? 'denied' : 'error', muted: false });
      return false;
    }
  }

  stop() {
    this.gen++;
    this.stopListening();
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    void this.ctx?.close().catch(() => {});
    this.ctx = this.analyser = this.buf = null;
    micStore.set({ state: 'off', muted: false });
  }

  /** Stops every speech recognition that is running. */
  stopListening() {
    for (const stop of [...this.listening]) stop();
    this.listening.clear();
  }

  setMuted(muted: boolean) {
    micStore.set({ ...micStore.get(), muted });
    this.applyGate();
  }

  private cluePaused = false;
  pauseClue(paused: boolean) {
    this.cluePaused = paused;
    this.applyGate();
  }

  /** the sent voice is live only when the player hasn't muted AND it isn't someone else's turn */
  applyGate() {
    const t = this.track();
    if (t) t.enabled = !this.cluePaused && !micStore.get().muted && voiceGate.get().send;
  }

  /** loudness right now, 0..1 */
  level(): number {
    if (!this.analyser || !this.buf) return 0;
    this.analyser.getByteTimeDomainData(this.buf);
    let sum = 0;
    for (let i = 0; i < this.buf.length; i++) { const v = (this.buf[i] - 128) / 128; sum += v * v; }
    return Math.min(1, Math.sqrt(sum / this.buf.length) * 4);
  }

  // Some browsers emit interim words without a final result.
  listen(cb: { onInterim?: (text: string) => void; onFinal: (text: string) => void; onError?: (code: string) => void }): () => void {
    const Ctor = RecCtor();
    if (!Ctor) { cb.onError?.('unsupported'); return () => {}; }
    const rec = new Ctor();
    let active = true;
    let draft = '';
    let settle: number | undefined;
    let timeout: number | undefined;
    const stop = () => {
      if (!active) return;
      active = false;
      clearTimeout(settle);
      clearTimeout(timeout);
      this.listening.delete(stop);
      try { rec.abort(); } catch { /* already stopped */ }
    };
    const finish = (error = 'no-speech') => {
      if (!active) return;
      stop();
      if (oneWord(draft)) cb.onFinal(draft);
      else cb.onError?.(error);
    };
    rec.lang = navigator.language || 'en-US';
    rec.continuous = false;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    rec.onresult = (event) => {
      if (!active) return;
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        const text = result[0]?.transcript?.trim();
        if (text && text !== draft) {
          draft = text;
          clearTimeout(settle);
          cb.onInterim?.(draft);
          settle = window.setTimeout(finish, FILLER.has(draft.toLowerCase()) ? 1400 : 650);
        }
        if (result.isFinal && draft) { finish(); return; }
      }
    };
    rec.onerror = e => finish(e.error);
    rec.onend = () => finish();
    this.listening.add(stop);
    timeout = window.setTimeout(finish, 8000);
    try { rec.start(); } catch { finish('start'); }
    return stop;
  }
}

export const mic = new Mic();
voiceGate.subscribe(() => mic.applyGate());
