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
    starting = undefined;
    onceStarted = undefined;
    dropWaiting = undefined;
    stoppedAt = -Infinity;
    s.addEventListener('voiceschanged', () => {
      voices = s.getVoices();
    });
    // Leaving or reloading the page: stop, so Chrome keeps no half-read utterance stuck
    globalThis.addEventListener?.('pagehide', () => {
      if (!starting) s.cancel();
    });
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

// Chrome goes silent in every tab, until it is restarted, when an utterance is cancelled before it
// starts: a cut then waits for the start. `starting` was handed over and has not been heard yet.
let starting: SpeechSynthesisUtterance | undefined;
let onceStarted: (() => void) | undefined;

// Already silent (another site did it, say), nothing queued ever starts. An online voice may just be slow
const STALL_MS = 2000;
const ONLINE_STALL_MS = 6000;

let stuck = false;
const stuckListeners = new Set<() => void>();
function setStuck(value: boolean): void {
  if (stuck === value) return;
  stuck = value;
  stuckListeners.forEach((fn) => fn());
}
/** Nothing could be started: only restarting the browser brings the sound back. */
export const isSpeechStuck = (): boolean => stuck;
export function subscribeSpeechStuck(fn: () => void): () => void {
  stuckListeners.add(fn);
  return () => stuckListeners.delete(fn);
}

/** Cancels what plays, then runs `next` a moment later. */
function cut(s: SpeechSynthesis, next?: () => void): void {
  const cancel = () => {
    stoppedAt = Date.now();
    s.cancel();
    if (next) setTimeout(next, AFTER_CANCEL_MS);
  };
  if (starting) onceStarted = cancel;
  else cancel();
}

/** `u` was heard, failed or gave up: a cut that waited for it goes ahead. */
function settle(u: SpeechSynthesisUtterance): boolean {
  if (starting !== u) return false;
  starting = undefined;
  const waiting = onceStarted;
  onceStarted = undefined;
  waiting?.();
  return waiting !== undefined;
}

/** `u` was handed over: a cut waits until it is heard, but not for ever. */
function awaitStart(u: SpeechSynthesisUtterance, onStall?: () => void): void {
  starting = u;
  setTimeout(() => starting === u && !settle(u) && onStall?.(), u.voice?.localService === false ? ONLINE_STALL_MS : STALL_MS);
}

/** What to tell whoever asked last, while their text still waits for its turn. */
let dropWaiting: (() => void) | undefined;
function replaceWaiting(onDrop?: () => void): void {
  const dropped = dropWaiting;
  dropWaiting = onDrop;
  dropped?.();
}

/** `onDrop`: nothing of it was heard, and no event will say so. */
function queue(s: SpeechSynthesis, utterances: SpeechSynthesisUtterance[], onDrop?: () => void, retry = true): void {
  playing = utterances;
  replaceWaiting(onDrop);
  if (retry) {
    utterances.forEach((u, i) => {
      const { onstart, onend, onerror } = u;
      // The next line is on its way, and as fragile
      const passOn = () => {
        const next = utterances[i + 1];
        if (next && playing === utterances) awaitStart(next);
      };
      u.onstart = function (event) {
        setStuck(false);
        onstart?.call(this, event);
        settle(u);
      };
      u.onend = function (event) {
        onend?.call(this, event);
        settle(u);
        passOn();
      };
      u.onerror = function (event) {
        settle(u);
        if (event.error !== 'interrupted' && event.error !== 'canceled') passOn();
        onerror?.call(this, event);
      };
    });
  }
  const start = () => {
    if (playing !== utterances) return; // something newer was asked meanwhile
    dropWaiting = undefined;
    awaitStart(utterances[0]!, () => {
      // Not started after a while: unstick once (cancel, then queue again)
      if (retry) {
        s.cancel();
        return queue(s, utterances, onDrop, false);
      }
      // No second cancel: a slow voice may still come. Before the first tap, silence is normal
      if (navigator.userActivation?.hasBeenActive !== false) setStuck(true);
      onDrop?.();
    });
    s.resume();
    utterances.forEach((u) => s.speak(u));
  };
  if (starting || s.speaking || s.pending) cut(s, start);
  else if (Date.now() - stoppedAt < AFTER_CANCEL_MS) setTimeout(start, AFTER_CANCEL_MS);
  else start();
}

// A page opened or reloaded may not speak before the first tap: what was refused is read then
let refused: (() => void) | undefined;
function afterTap(read: () => void): void {
  if (!refused) {
    const tapped = (event: Event) => {
      document.removeEventListener('click', tapped);
      document.removeEventListener('keydown', tapped);
      const again = refused;
      refused = undefined;
      // A key, a button or a link leads to something else: the old text would be read over it
      if (event.type === 'keydown' || (event.target instanceof Element && event.target.closest('button, a'))) return;
      setTimeout(() => again?.());
    };
    document.addEventListener('click', tapped);
    document.addEventListener('keydown', tapped);
  }
  refused = read;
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
      if (playing === utterances) stopSpeaking(); // the browser would go on with the next line
    };
    return u;
  });
  queue(s, utterances, () => end(false));
}

export function stopSpeaking(): void {
  playing = [];
  replaceWaiting();
  const s = current();
  if (!s) return;
  if (starting || s.speaking || s.pending) cut(s);
  else s.cancel();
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
    if (event.error === 'not-allowed') return afterTap(() => playing === utterances && speakWith(s, voice, text, rate, lang));
    queue(s, [utterance(text, undefined, rate, lang)]);
  };
  queue(s, utterances);
}
