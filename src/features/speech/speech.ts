import type { ClipRole } from '../../../supabase/functions/tts/clipKey.ts';
import { isIos } from '../install/install.ts';
import { HANGUL } from '../../languages/script.ts';
import { clipsOn, clipsOnFor, playLines, stopClips } from './clipPlayer.ts';

export const SLOW_RATE = 0.6;

const LANG = 'zh-CN';
const VIETNAMESE = 'vi-VN';
const KOREAN = 'ko-KR';

/** A Korean voice of the device. Korean is read only by the device until it has files of its own. */
export function pickKoreanVoice(voices: readonly SpeechSynthesisVoice[]): SpeechSynthesisVoice | undefined {
  return voices.find((v) => /^ko([-_]|$)/i.test(v.lang));
}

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
    onTakeOver = undefined;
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

/** Chinese: a Chinese voice on the device, or the pre-generated files. Korean: a Korean voice (it has no files yet). */
export function canSpeak(language: 'zh' | 'ko' = 'zh'): boolean {
  if (language === 'ko') return clipsOnFor('ko') || (current() !== undefined && pickKoreanVoice(voices) !== undefined);
  return clipsOn() || (current() !== undefined && pickChineseVoice(voices) !== undefined);
}

const vietnameseVoice = () => voices.find((v) => /^vi([-_]|$)/i.test(v.lang));

export function canSpeakVietnamese(): boolean {
  return clipsOn() || (current() !== undefined && vietnameseVoice() !== undefined);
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

/** What to tell whoever asked last when something newer, or a stop, takes over the sound. */
let onTakeOver: (() => void) | undefined;
function takeOver(onDrop?: () => void): void {
  const dropped = onTakeOver;
  onTakeOver = onDrop;
  if (dropped !== onDrop) dropped?.();
}

/** `onDrop`: it was taken over, or nothing of it was heard. Browsers do not always send an event for that. */
function queue(s: SpeechSynthesis, utterances: SpeechSynthesisUtterance[], onDrop?: () => void, retry = true): void {
  playing = utterances;
  takeOver(onDrop);
  if (retry) {
    utterances.forEach((u, i) => {
      const { onstart, onend, onerror } = u;
      // The next line is on its way, and as fragile
      const passOn = () => {
        const next = utterances[i + 1];
        if (next && playing === utterances) awaitStart(next, onDrop);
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
    // iOS drops, without any event, what is said outside a tap before the first time; what it takes is
    // `speaking` at once. Reported like Chrome's refusal, or the next taps would wait for it in vain
    if (isIos(navigator) && !s.speaking) {
      utterances.forEach((u) => u.onerror?.({ error: 'not-allowed' } as SpeechSynthesisErrorEvent));
    }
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

/** iOS: the first tap, whatever it is on, lets the app speak by itself from then on. Returns how to stop listening. */
export function unlockSpeechOnTap(): () => void {
  const stop = () => document.removeEventListener('click', unlock);
  const unlock = () => {
    const s = current();
    if (!s) return;
    if (!s.speaking) {
      const silent = new SpeechSynthesisUtterance(' ');
      silent.volume = 0;
      s.speak(silent);
      if (!s.speaking) return; // not accepted: the next tap tries again
      stoppedAt = Date.now();
      s.cancel();
    }
    stop();
  };
  // Only iOS: elsewhere it is not needed, and a cancel before the start silences Chrome
  if (isIos(navigator)) document.addEventListener('click', unlock);
  return stop;
}

function utterance(text: string, voice: SpeechSynthesisVoice | undefined, rate = 1, lang = LANG): SpeechSynthesisUtterance {
  const u = new SpeechSynthesisUtterance(text);
  u.lang = lang;
  if (voice) u.voice = voice;
  u.rate = rate;
  return u;
}

// Many phone voices never say which word they read: it is then guessed from the time, one unit per syllable
const GUESS_AFTER_MS = 250;
const UNIT_MS = 230;
/** ms per unit of each language and rate, learned from the lines read without word events. */
const pace = new Map<string, number>();

/** Where each word (or hanzi) starts, and how many units are read before it; a mark is a pause. */
function wordStarts(text: string): { words: { at: number; before: number }[]; units: number } {
  const words: { at: number; before: number }[] = [];
  let units = 0;
  let end = 0;
  for (const { 0: token, index } of text.matchAll(/\p{Script=Han}|[^\s\p{Script=Han}]+/gu)) {
    const first = token.search(/[\p{L}\p{N}]/u);
    if (first >= 0) {
      words.push({ at: index + first, before: units });
      units += Math.max(1, token.match(/\p{N}/gu)?.length ?? 0);
      end = units;
    }
    if (/[.!?…。！？]/.test(token)) units += 2;
    else if (/[,;:，、；：–]/.test(token)) units += 1;
  }
  return { words, units: end };
}

type ReadingEvents = {
  onLine?: (index: number) => void;
  /** `charLength`: the length of the word, where the browser gives it. Guessed for a voice that does not tell. */
  onBoundary?: (index: number, charIndex: number, charLength?: number) => void;
};
type Line = { text: string; voice: SpeechSynthesisVoice | undefined; rate?: number | undefined; lang?: string };

/**
 * Reads the lines one after another. `onEnd(true)` once the last line was read; `onEnd(false)` when cut
 * short (stopped, another voice, an error) or nothing could be read. `passOver`: a line that fails is skipped.
 */
function readLines(s: SpeechSynthesis, lines: readonly Line[], onEnd: (completed: boolean) => void, events: ReadingEvents, passOver: boolean): void {
  let ended = false;
  let heard = false;
  const end = (completed: boolean) => {
    if (ended) return;
    ended = true;
    onEnd(completed);
  };
  const utterances = lines.map((line, i) => {
    const u = utterance(line.text, line.voice, line.rate, line.lang);
    const live = () => playing === utterances;
    const last = i === lines.length - 1;
    const { words, units } = wordStarts(line.text);
    const paceKey = `${u.lang} ${u.rate}`;
    let startedAt = 0;
    let told = false;
    let guess: ReturnType<typeof setTimeout> | undefined;
    const follow = () => {
      if (!live() || told) return;
      const unitMs = pace.get(paceKey) ?? UNIT_MS / u.rate;
      const elapsed = Date.now() - startedAt;
      const word = words.findLast(({ before }) => before * unitMs <= elapsed);
      if (!word) return;
      events.onBoundary?.(i, word.at);
      const next = words[words.indexOf(word) + 1];
      if (next) guess = setTimeout(follow, Math.ceil(next.before * unitMs - elapsed));
    };
    // Set before queue(): it wraps the first line's onstart to notice a stalled start
    u.onstart = () => {
      if (!live()) return;
      heard = true;
      ended = false; // a slow voice that was given up is heard after all
      events.onLine?.(i);
      startedAt = Date.now();
      clearTimeout(guess);
      if (events.onBoundary) guess = setTimeout(follow, GUESS_AFTER_MS);
    };
    u.onboundary = (event) => {
      if (!live() || event.name === 'sentence') return;
      if (words.length > 1 && event.charIndex <= words[0]!.at && event.charIndex + event.charLength > words.at(-1)!.at) return; // all of it at once: no word
      told = true;
      if (event.charLength) events.onBoundary?.(i, event.charIndex, event.charLength);
      else events.onBoundary?.(i, event.charIndex);
    };
    u.onend = () => {
      clearTimeout(guess);
      // Short lines are mostly the silence around them
      if (startedAt && !told && units >= 4) pace.set(paceKey, Math.min(800, Math.max(80, (Date.now() - startedAt) / units)));
      if (last) end(true);
    };
    // A cancel to unstick Chrome interrupts the lines too, but they are queued again
    u.onerror = (event) => {
      clearTimeout(guess);
      if ((event.error === 'interrupted' || event.error === 'canceled') && live()) return;
      if (passOver && live() && event.error !== 'not-allowed') {
        if (!last) return;
        if (heard || !line.voice) return end(heard);
        // Every voice failed (online ones offline, say): once more with the browser's own
        ended = true;
        return readLines(s, lines.map((l) => ({ ...l, voice: undefined })), onEnd, events, passOver);
      }
      end(false);
      if (!live()) return;
      if (event.error === 'not-allowed') afterTap(() => live() && readLines(s, lines, onEnd, events, passOver));
      else stopSpeaking(); // the browser would go on with the next line
    };
    return u;
  });
  queue(s, utterances, () => end(false));
}

/** Slower than normal: the slow file speed. Other speeds have no file. */
const clipSpeed = (rate: number | undefined): boolean | null => (rate === undefined || rate === 1 ? false : rate === SLOW_RATE ? true : null);

/**
 * Reads a dialogue, each speaker in their own voice: from the pre-generated files (`role`: the
 * speaker's voice), else the device's while it has enough Chinese voices. `onEnd`: see readLines.
 */
export function speakLines(
  lines: readonly { text: string; speaker: string; role?: ClipRole }[],
  onEnd: (completed: boolean) => void,
  options: { rate?: number } & ReadingEvents = {},
): void {
  const slow = clipSpeed(options.rate);
  const lang = lines.some((line) => HANGUL.test(line.text)) ? 'ko' : 'zh';
  if (clipsOnFor(lang) && slow !== null && lines.length > 0) {
    const shift = (i: number): ReadingEvents => ({
      onLine: (j) => options.onLine?.(i + j),
      onBoundary: (j, at, length) => options.onBoundary?.(i + j, at, length),
    });
    return playLines(lines.map(({ text, role }) => ({ clip: { lang, text, role: role ?? 'zh' }, slow })), onEnd, options, (i, done) =>
      deviceSpeakLines([lines[i]!], done, { ...options, ...shift(i) }),
    );
  }
  stopClips();
  deviceSpeakLines(lines, onEnd, options);
}

function deviceSpeakLines(
  lines: readonly { text: string; speaker: string }[],
  onEnd: (completed: boolean) => void,
  options: { rate?: number } & ReadingEvents = {},
): void {
  const s = current();
  const korean = pickKoreanVoice(voices);
  const pool = lines.some((line) => HANGUL.test(line.text)) ? (korean ? [korean] : []) : chineseVoices();
  if (!s || pool.length === 0 || lines.length === 0) return onEnd(false);
  const bySpeaker = new Map<string, SpeechSynthesisVoice>();
  const voiced = lines.map(({ text, speaker }) => {
    if (!bySpeaker.has(speaker)) bySpeaker.set(speaker, pool[bySpeaker.size % pool.length]!);
    return { text, voice: bySpeaker.get(speaker), rate: options.rate };
  });
  readLines(s, voiced, onEnd, options, false);
}

/** Reads Vietnamese and Chinese lines in turn, from the files where there are, else with the device voices. `onEnd`: see readLines. */
export function speakMixed(
  lines: readonly { text: string; lang: 'vi' | 'zh' | 'ko'; rate?: number }[],
  onEnd: (completed: boolean) => void,
  events: ReadingEvents = {},
): void {
  if (clipsOn() && lines.length > 0 && lines.every((line) => clipsOnFor(line.lang) && clipSpeed(line.rate) !== null)) {
    return playLines(lines.map(({ text, lang, rate }) => ({ clip: { lang, text, role: lang === 'vi' ? 'vi' : 'zh' }, slow: clipSpeed(rate)! })), onEnd, events, (i, done) =>
      deviceSpeakMixed([lines[i]!], done, { onLine: () => events.onLine?.(i), onBoundary: (_, at, length) => events.onBoundary?.(i, at, length) }),
    );
  }
  stopClips();
  deviceSpeakMixed(lines, onEnd, events);
}

function deviceSpeakMixed(
  lines: readonly { text: string; lang: 'vi' | 'zh' | 'ko'; rate?: number }[],
  onEnd: (completed: boolean) => void,
  events: ReadingEvents = {},
): void {
  const s = current();
  if (!s || lines.length === 0) return onEnd(false);
  const byLang = { vi: { voice: vietnameseVoice(), lang: VIETNAMESE }, zh: { voice: pickChineseVoice(voices), lang: LANG }, ko: { voice: pickKoreanVoice(voices), lang: KOREAN } };
  readLines(s, lines.map(({ text, lang, rate }) => ({ text, rate, ...byLang[lang] })), onEnd, events, true);
}

export function stopSpeaking(): void {
  stopClips();
  playing = [];
  takeOver();
  const s = current();
  if (!s) return;
  if (starting || s.speaking || s.pending) cut(s);
  else s.cancel();
}

export function speak(text: string, options: { rate?: number } = {}): void {
  // Korean: its files when a Korean voice is set, else the device's Korean voice or nothing (another voice would garble it)
  if (HANGUL.test(text)) {
    current();
    if (clipsOnFor('ko') || pickKoreanVoice(voices)) speakMixed([{ lang: 'ko', text, ...(options.rate !== undefined && { rate: options.rate }) }], () => {});
    return;
  }
  if (clipsOn() && clipSpeed(options.rate) !== null) return speakMixed([{ lang: 'zh', text, ...(options.rate !== undefined && { rate: options.rate }) }], () => {});
  stopClips();
  const s = current();
  const voice = pickChineseVoice(voices);
  if (s && voice) speakWith(s, voice, text, options.rate);
}

/** Reads Vietnamese; nothing without a Vietnamese voice. Same queue as speak(): each cuts the other. */
export function speakVietnamese(text: string): void {
  if (clipsOn()) return speakMixed([{ lang: 'vi', text }], () => {});
  stopClips();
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
