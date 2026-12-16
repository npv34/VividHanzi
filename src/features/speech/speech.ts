export const SLOW_RATE = 0.6;

const LANG = 'zh-CN';
const VIETNAMESE = 'vi-VN';

export function pickChineseVoice(
  voices: readonly SpeechSynthesisVoice[],
): SpeechSynthesisVoice | undefined {
  const lang = (v: SpeechSynthesisVoice) => v.lang.toLowerCase().replace('_', '-');
  const tiers: ((l: string) => boolean)[] = [
    (l) => l === 'zh-cn',
    (l) => l === 'zh-tw' || l.startsWith('cmn'),
    (l) => l.startsWith('zh') && l !== 'zh-hk',
    (l) => l.startsWith('zh') || l.startsWith('yue'),
  ];
  for (const tier of tiers) {
    const found = voices.find((v) => tier(lang(v)));
    if (found) return found;
  }
  return undefined;
}

// Voices can arrive late: cache per synth object and refresh on `voiceschanged`.
let synth: SpeechSynthesis | undefined;
let voices: readonly SpeechSynthesisVoice[] = [];

function current(): SpeechSynthesis | undefined {
  const s = (globalThis as { speechSynthesis?: SpeechSynthesis }).speechSynthesis;
  if (s && s !== synth) {
    synth = s;
    s.addEventListener('voiceschanged', () => {
      voices = s.getVoices();
    });
    // Leaving or reloading the page: stop, so Chrome keeps no half-read utterance stuck
    globalThis.addEventListener?.('pagehide', () => s.cancel());
  }
  if (s) voices = s.getVoices();
  return s;
}

export function canSpeak(): boolean {
  return current() !== undefined && pickChineseVoice(voices) !== undefined;
}

const vietnameseVoice = () => voices.find((v) => /^vi([-_]|$)/i.test(v.lang));

export function canSpeakVietnamese(): boolean {
  return current() !== undefined && vietnameseVoice() !== undefined;
}

/** Every Chinese voice of the device, the best one first. */
function chineseVoices(): SpeechSynthesisVoice[] {
  const best = pickChineseVoice(voices);
  if (!best) return [];
  const others = voices.filter((v) => v !== best && /^(zh|cmn)/i.test(v.lang) && !/hk/i.test(v.lang));
  return [best, ...others];
}

// Chrome drops an utterance queued right after cancel(), can be left paused, and goes quiet
// when a playing utterance is garbage collected: keep them referenced, cancel only when busy,
// and queue a moment after a cancel.
let playing: SpeechSynthesisUtterance[] = [];
const AFTER_CANCEL_MS = 60;
/** When stopSpeaking() last cut something. */
let stoppedAt = -Infinity;

// Chrome can also stay "speaking" forever after a cut-off utterance: nothing queued ever starts
const STALL_MS = 1200;

function queue(s: SpeechSynthesis, utterances: SpeechSynthesisUtterance[], retry = true): void {
  playing = utterances;
  const busy = s.speaking || s.pending;
  if (busy) s.cancel();
  let started = false;
  const first = utterances[0]!;
  const onstart = first.onstart;
  first.onstart = function (event) {
    started = true;
    onstart?.call(this, event);
  };
  const start = () => {
    if (playing !== utterances) return; // something newer was asked meanwhile
    s.resume();
    utterances.forEach((u) => s.speak(u));
    // Not started after a while: unstick once (cancel, then queue again)
    if (retry) setTimeout(() => !started && playing === utterances && (s.cancel(), queue(s, utterances, false)), STALL_MS);
  };
  if (busy || Date.now() - stoppedAt < AFTER_CANCEL_MS) setTimeout(start, AFTER_CANCEL_MS);
  else start();
}

function utterance(text: string, voice: SpeechSynthesisVoice | undefined, rate = 1, lang = LANG): SpeechSynthesisUtterance {
  const u = new SpeechSynthesisUtterance(text);
  u.lang = lang;
  if (voice) u.voice = voice;
  u.rate = rate;
  return u;
}

/**
 * Reads the lines one after another, each speaker in their own voice while the
 * device has enough Chinese voices; `onEnd` runs once when all are read or reading stops.
 */
/** `onEnd(true)` once the last line was read; `onEnd(false)` when cut short (stopped, another voice, an error) or nothing could be read. */
export function speakLines(
  lines: readonly { text: string; speaker: string }[],
  onEnd: (completed: boolean) => void,
  options: { rate?: number; onLine?: (index: number) => void; onBoundary?: (index: number, charIndex: number) => void } = {},
): void {
  const s = current();
  const pool = chineseVoices();
  if (!s || pool.length === 0 || lines.length === 0) return onEnd(false);
  const bySpeaker = new Map<string, SpeechSynthesisVoice>();
  let ended = false;
  const end = (completed: boolean) => {
    if (ended) return;
    ended = true;
    onEnd(completed);
  };
  const utterances = lines.map((line, i) => {
    if (!bySpeaker.has(line.speaker)) bySpeaker.set(line.speaker, pool[bySpeaker.size % pool.length]!);
    const u = utterance(line.text, bySpeaker.get(line.speaker), options.rate);
    // Set before queue(): it wraps the first line's onstart to notice a stalled start
    u.onstart = () => options.onLine?.(i);
    u.onboundary = (event) => options.onBoundary?.(i, event.charIndex);
    if (i === lines.length - 1) u.onend = () => end(true);
    // A cancel to unstick Chrome interrupts the lines too, but they are queued again
    u.onerror = (event) => {
      if ((event.error === 'interrupted' || event.error === 'canceled') && playing === utterances) return;
      end(false);
    };
    return u;
  });
  queue(s, utterances);
}

export function stopSpeaking(): void {
  playing = [];
  const s = current();
  if (s?.speaking || s?.pending) stoppedAt = Date.now();
  s?.cancel();
}

export function speak(text: string, options: { rate?: number } = {}): void {
  const s = current();
  const voice = pickChineseVoice(voices);
  if (s && voice) speakWith(s, voice, text, options.rate);
}

/** Reads Vietnamese; nothing without a Vietnamese voice. Same queue as speak(): each cuts the other. */
export function speakVietnamese(text: string): void {
  const s = current();
  const voice = vietnameseVoice();
  if (s && voice) speakWith(s, voice, text, 1, VIETNAMESE);
}

function speakWith(s: SpeechSynthesis, voice: SpeechSynthesisVoice, text: string, rate?: number, lang?: string): void {
  const utterances = [utterance(text, voice, rate, lang)];
  // A voice that fails (an online one offline, say): once more with the browser's own voice for the language
  utterances[0]!.onerror = (event) => {
    if (event.error === 'interrupted' || event.error === 'canceled') return;
    if (playing !== utterances) return; // stopped or replaced meanwhile: the learner may be recording
    queue(s, [utterance(text, undefined, rate, lang)]);
  };
  queue(s, utterances);
}
