import { afterEach, describe, expect, it, vi } from 'vitest';
import { SLOW_RATE, canSpeak, isSpeechStuck, canSpeakVietnamese, pickChineseVoice, speak, speakLines, speakMixed, speakVietnamese, stopSpeaking, unlockSpeechOnTap } from './speech';

const voice = (lang: string, name = lang) => ({ lang, name }) as SpeechSynthesisVoice;

class FakeUtterance {
  lang = '';
  rate = 1;
  voice: unknown = null;
  text: string;
  constructor(text: string) {
    this.text = text;
  }
}

function install(voices: SpeechSynthesisVoice[]) {
  const listeners: Record<string, () => void> = {};
  const fake = {
    getVoices: vi.fn(() => voices),
    speak: vi.fn(),
    cancel: vi.fn(),
    resume: vi.fn(),
    speaking: false,
    pending: false,
    addEventListener: vi.fn((type: string, cb: () => void) => {
      listeners[type] = cb;
    }),
  };
  Object.assign(globalThis, { speechSynthesis: fake, SpeechSynthesisUtterance: FakeUtterance });
  return { fake, listeners, voices };
}

/** The newest utterance is heard. */
function started(fake: ReturnType<typeof install>['fake']) {
  fake.speaking = true;
  (fake.speak.mock.calls.at(-1)![0] as { onstart: (e: unknown) => void }).onstart({});
}

afterEach(() => {
  vi.useRealTimers();
  Reflect.deleteProperty(globalThis, 'speechSynthesis');
  Reflect.deleteProperty(globalThis, 'SpeechSynthesisUtterance');
});

describe('speakLines', () => {
  it('reports the line being read and where, at the asked rate', () => {
    const { fake } = install([voice('zh-CN')]);
    const onLine = vi.fn();
    const onBoundary = vi.fn();
    speakLines(
      [
        { text: '你好', speaker: 'A' },
        { text: '再见', speaker: 'B' },
      ],
      () => {},
      { rate: 0.6, onLine, onBoundary },
    );
    const spoken = fake.speak.mock.calls.map(([u]) => u as FakeUtterance & { onstart?: (e: unknown) => void; onboundary?: (e: { charIndex: number }) => void });
    expect(spoken.map((u) => u.rate)).toEqual([0.6, 0.6]);
    spoken[1]!.onstart!({});
    expect(onLine).toHaveBeenCalledWith(1);
    spoken[0]!.onboundary!({ charIndex: 3 });
    expect(onBoundary).toHaveBeenCalledWith(0, 3);
  });

  it('queues every line, one voice per speaker while there are voices, and ends once', () => {
    const cn = voice('zh-CN', 'a');
    const tw = voice('zh-TW', 'b');
    const { fake } = install([voice('en-US'), cn, tw]);
    const onEnd = vi.fn();
    speakLines(
      [
        { text: '你好', speaker: 'A' },
        { text: '你好！', speaker: 'B' },
        { text: '再见', speaker: 'A' },
      ],
      onEnd,
    );
    const spoken = fake.speak.mock.calls.map(([u]) => u as FakeUtterance & { onend?: () => void; onerror?: (e: { error: string }) => void });
    expect(spoken.map((u) => u.text)).toEqual(['你好', '你好！', '再见']);
    expect(spoken.map((u) => u.voice)).toEqual([cn, tw, cn]);
    expect(onEnd).not.toHaveBeenCalled();
    spoken[0]!.onerror!({ error: 'interrupted' }); // a cancel to unstick: the lines go on
    expect(onEnd).not.toHaveBeenCalled();
    spoken[2]!.onend!();
    spoken[0]!.onerror!({ error: 'synthesis-failed' });
    expect(onEnd).toHaveBeenCalledTimes(1);
    (spoken[1] as unknown as { onstart: (e: unknown) => void }).onstart({}); // the browser goes on after an error
    stopSpeaking();
    expect(fake.cancel).toHaveBeenCalled();
  });

  it('tells onEnd whether the lines were read to the end or cut short', () => {
    const { fake } = install([voice('zh-CN')]);
    const done = vi.fn();
    speakLines([{ text: '你好', speaker: '' }], done);
    const [read] = fake.speak.mock.calls.map(([u]) => u as FakeUtterance & { onend?: () => void });
    read!.onend!();
    expect(done).toHaveBeenCalledWith(true);

    const cut = vi.fn();
    speakLines([{ text: '再见', speaker: '' }], cut);
    const [, again] = fake.speak.mock.calls.map(([u]) => u as FakeUtterance & { onerror?: (e: { error: string }) => void });
    stopSpeaking();
    again!.onerror!({ error: 'canceled' });
    expect(cut).toHaveBeenCalledWith(false);
  });

  it('ends at once without a Chinese voice', () => {
    const { fake } = install([voice('en-US')]);
    const onEnd = vi.fn();
    speakLines([{ text: '你好', speaker: '' }], onEnd);
    expect(onEnd).toHaveBeenCalledExactlyOnceWith(false);
    expect(fake.speak).not.toHaveBeenCalled();
  });
});

describe('speakMixed', () => {
  type Spoken = FakeUtterance & Record<'onstart' | 'onend' | 'onboundary' | 'onerror', (e: unknown) => void>;
  const lines = [
    { lang: 'vi', text: 'Con ngựa' },
    { lang: 'zh', text: '马' },
    { lang: 'zh', text: '马', rate: SLOW_RATE },
  ] as const;
  const read = () => {
    const vn = voice('vi-VN');
    const cn = voice('zh-CN');
    const { fake } = install([cn, vn]);
    const on = { onEnd: vi.fn(), onLine: vi.fn(), onBoundary: vi.fn() };
    speakMixed(lines, on.onEnd, on);
    return { fake, cn, vn, ...on, spoken: () => fake.speak.mock.calls.map(([u]) => u as Spoken) };
  };

  it('reads each line in the voice of its language, at its rate, through one queue', () => {
    const { cn, vn, spoken, onEnd } = read();
    expect(spoken()).toMatchObject([
      { text: 'Con ngựa', lang: 'vi-VN', voice: vn, rate: 1 },
      { text: '马', lang: 'zh-CN', voice: cn, rate: 1 },
      { text: '马', lang: 'zh-CN', voice: cn, rate: SLOW_RATE },
    ]);
    spoken()[2]!.onend({});
    expect(onEnd).toHaveBeenCalledExactlyOnceWith(true);
  });

  it('reports the line and the word, with its length when the browser gives it', () => {
    const { spoken, onLine, onBoundary } = read();
    spoken()[0]!.onstart({});
    expect(onLine).toHaveBeenCalledExactlyOnceWith(0);
    spoken()[0]!.onboundary({ name: 'sentence', charIndex: 0, charLength: 8 });
    expect(onBoundary).not.toHaveBeenCalled();
    spoken()[0]!.onboundary({ name: 'word', charIndex: 4, charLength: 4 });
    expect(onBoundary).toHaveBeenCalledExactlyOnceWith(0, 4, 4);
  });

  it.each([
    ['a stop', () => stopSpeaking()],
    ['another voice', () => speak('你好')],
  ])('%s ends it at once, and its late events are ignored', (_name, takeOver) => {
    const { spoken, onEnd, onLine, onBoundary } = read();
    const [one, two, three] = spoken();
    one!.onstart({});
    takeOver();
    expect(onEnd).toHaveBeenCalledExactlyOnceWith(false);
    onLine.mockClear();
    two!.onstart({});
    two!.onboundary({ charIndex: 0 });
    two!.onerror({ error: 'interrupted' });
    three!.onend({});
    expect(onLine).not.toHaveBeenCalled();
    expect(onBoundary).not.toHaveBeenCalled();
    expect(onEnd).toHaveBeenCalledOnce();
  });

  it('passes over a line whose voice fails (an online one offline, say)', () => {
    const { fake, spoken, onEnd } = read();
    const [one, two, three] = spoken();
    one!.onstart({});
    one!.onend({});
    two!.onerror({ error: 'network' });
    expect(onEnd).not.toHaveBeenCalled();
    expect(fake.cancel).not.toHaveBeenCalled();
    three!.onerror({ error: 'network' });
    expect(onEnd).toHaveBeenCalledExactlyOnceWith(true);
  });

  it('when every voice fails, tries once with the browser voices, and never says it was read', () => {
    vi.useFakeTimers();
    const { fake, spoken, onEnd } = read();
    for (const u of spoken()) u.onerror({ error: 'network' });
    vi.advanceTimersByTime(100);
    expect(spoken().slice(3)).toMatchObject([{ voice: null, lang: 'vi-VN' }, { voice: null, lang: 'zh-CN' }, { voice: null, lang: 'zh-CN' }]);
    expect(onEnd).not.toHaveBeenCalled();
    for (const u of spoken().slice(3)) u.onerror({ error: 'network' });
    vi.advanceTimersByTime(100);
    expect(fake.speak).toHaveBeenCalledTimes(6);
    expect(onEnd).toHaveBeenCalledExactlyOnceWith(false);
  });

  it('says so when a line in the middle never starts, and goes on if it does after all', () => {
    vi.useFakeTimers();
    const { spoken, onEnd, onLine } = read();
    spoken()[0]!.onstart({});
    spoken()[0]!.onend({});
    vi.advanceTimersByTime(2100);
    expect(onEnd).toHaveBeenCalledExactlyOnceWith(false);
    spoken()[1]!.onstart({});
    expect(onLine).toHaveBeenLastCalledWith(1);
  });

  it('is still followed when a slow voice starts after it was given up', () => {
    vi.useFakeTimers();
    const { spoken, onEnd, onLine } = read();
    vi.advanceTimersByTime(5000);
    expect(onEnd).toHaveBeenCalledExactlyOnceWith(false);
    spoken()[0]!.onstart({});
    expect(onLine).toHaveBeenCalledWith(0);
    spoken()[2]!.onend({});
    expect(onEnd).toHaveBeenLastCalledWith(true);
  });

  it('refused before the first tap, it is read from its first line at that tap', () => {
    vi.useFakeTimers();
    const { fake, spoken, onEnd, onLine } = read();
    for (const u of spoken()) u.onerror({ error: 'not-allowed' });
    expect(onEnd).toHaveBeenCalledExactlyOnceWith(false);
    document.body.click();
    vi.advanceTimersByTime(100);
    expect(spoken().slice(3).map((u) => u.text)).toEqual(lines.map((line) => line.text));
    spoken()[3]!.onstart({});
    expect(onLine).toHaveBeenCalledExactlyOnceWith(0);
    expect(fake.cancel).not.toHaveBeenCalled();
    spoken()[5]!.onend({});
    expect(onEnd).toHaveBeenLastCalledWith(true);
  });

  it('refused, then stopped or replaced, it is not read at the tap', () => {
    vi.useFakeTimers();
    const { fake, spoken } = read();
    spoken()[0]!.onerror({ error: 'not-allowed' });
    stopSpeaking();
    document.body.click();
    vi.advanceTimersByTime(100);
    expect(fake.speak).toHaveBeenCalledTimes(3);
  });

  it('ends at once with nothing to read', () => {
    const { fake } = install([voice('zh-CN')]);
    const onEnd = vi.fn();
    speakMixed([], onEnd);
    expect(onEnd).toHaveBeenCalledExactlyOnceWith(false);
    expect(fake.speak).not.toHaveBeenCalled();
  });
});

describe('pickChineseVoice', () => {
  it('prefers zh-CN, then other zh-*, else undefined', () => {
    const tw = voice('zh-TW');
    const cn = voice('zh-CN');
    expect(pickChineseVoice([voice('en-US'), tw, cn])).toBe(cn);
    expect(pickChineseVoice([voice('en-US'), tw])).toBe(tw);
    expect(pickChineseVoice([voice('en-US')])).toBeUndefined();
  });
  it('normalises lang case and underscores', () => {
    const cn = voice('zh_CN');
    expect(pickChineseVoice([voice('zh-TW'), cn])).toBe(cn);
    const upper = voice('ZH-cn');
    expect(pickChineseVoice([voice('zh-TW'), upper])).toBe(upper);
  });
  it('ranks zh-TW and cmn above other zh, and zh-HK / yue last', () => {
    const hk = voice('zh-HK');
    const tw = voice('zh-TW');
    expect(pickChineseVoice([hk, tw])).toBe(tw);
    const cmn = voice('cmn-Hans-CN');
    expect(pickChineseVoice([hk, cmn])).toBe(cmn);
    const other = voice('zh-SG');
    expect(pickChineseVoice([hk, other])).toBe(other);
    expect(pickChineseVoice([voice('en-US'), hk])).toBe(hk);
  });
});

describe('canSpeak / speak', () => {
  it('is false without speechSynthesis and speak does nothing', () => {
    const m = { canSpeak, speak };
    expect(m.canSpeak()).toBe(false);
    expect(() => m.speak('你好')).not.toThrow();
  });

  it('is false with no Chinese voice', () => {
    const { fake } = install([voice('en-US')]);
    const m = { canSpeak, speak };
    expect(m.canSpeak()).toBe(false);
    m.speak('你好');
    expect(fake.speak).not.toHaveBeenCalled();
  });

  it('speaks at once with the zh-CN voice and rate when nothing is playing (no cancel: Chrome would drop it)', () => {
    const cn = voice('zh-CN');
    const { fake } = install([voice('en-US'), cn]);
    const m = { canSpeak, speak };
    expect(m.canSpeak()).toBe(true);
    m.speak('你好', { rate: SLOW_RATE });
    expect(fake.cancel).not.toHaveBeenCalled();
    expect(fake.resume).toHaveBeenCalled();
    const u = fake.speak.mock.calls[0]?.[0] as FakeUtterance;
    expect(u).toMatchObject({ text: '你好', lang: 'zh-CN', rate: 0.6, voice: cn });
  });

  it('while something plays, cancels it and speaks a moment later, only the newest', () => {
    vi.useFakeTimers();
    const { fake } = install([voice('zh-CN')]);
    fake.speaking = true;
    speak('一');
    speak('二');
    expect(fake.cancel).toHaveBeenCalled();
    expect(fake.speak).not.toHaveBeenCalled();
    vi.advanceTimersByTime(100);
    expect(fake.speak.mock.calls.map(([u]) => (u as FakeUtterance).text)).toEqual(['二']);
    vi.useRealTimers();
  });

  it('unsticks Chrome once when nothing starts: cancel, then queue again', () => {
    vi.useFakeTimers();
    const { fake } = install([voice('zh-CN')]);
    speak('你好');
    expect(fake.speak).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(2100);
    expect(fake.cancel).toHaveBeenCalledTimes(1);
    expect(fake.speak).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(5000);
    expect(fake.speak).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });

  it('leaves a started utterance alone', () => {
    vi.useFakeTimers();
    const { fake } = install([voice('zh-CN')]);
    speak('你好');
    const u = fake.speak.mock.calls[0]?.[0] as FakeUtterance & { onstart: (e: unknown) => void };
    u.onstart({});
    vi.advanceTimersByTime(2000);
    expect(fake.cancel).not.toHaveBeenCalled();
    expect(fake.speak).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });

  it('tries once more with the browser voice when the chosen voice fails', () => {
    const { fake } = install([voice('zh-CN')]);
    speak('你好');
    const first = fake.speak.mock.calls[0]?.[0] as FakeUtterance & { onerror: (e: { error: string }) => void };
    first.onerror({ error: 'synthesis-failed' });
    const second = fake.speak.mock.calls[1]?.[0] as FakeUtterance;
    expect(second).toMatchObject({ text: '你好', lang: 'zh-CN', voice: null });
    first.onerror({ error: 'interrupted' });
    expect(fake.speak).toHaveBeenCalledTimes(2);
  });

  it('refreshes voices on voiceschanged', () => {
    const list: SpeechSynthesisVoice[] = [];
    const { listeners } = install(list);
    const m = { canSpeak, speak };
    expect(m.canSpeak()).toBe(false);
    list.push(voice('zh-CN'));
    listeners.voiceschanged?.();
    expect(m.canSpeak()).toBe(true);
  });
});

describe('speakVietnamese', () => {
  it('reads with a Vietnamese voice, and does nothing without one', () => {
    const none = install([voice('zh-CN'), voice('en-US')]).fake;
    expect(canSpeakVietnamese()).toBe(false);
    speakVietnamese('Xin chào');
    expect(none.speak).not.toHaveBeenCalled();

    const vn = voice('vi_VN');
    const { fake } = install([voice('zh-CN'), vn]);
    expect(canSpeakVietnamese()).toBe(true);
    speakVietnamese('Xin chào');
    expect(fake.speak.mock.calls[0]?.[0]).toMatchObject({ text: 'Xin chào', lang: 'vi-VN', voice: vn });
  });

  it.each([
    ['Vietnamese cancels Chinese', () => speak('你好'), () => speakVietnamese('Xin chào'), 'Xin chào'],
    ['Chinese cancels Vietnamese', () => speakVietnamese('Xin chào'), () => speak('你好'), '你好'],
  ])('%s: one queue', (_name, first, second, last) => {
    vi.useFakeTimers();
    const { fake } = install([voice('zh-CN'), voice('vi-VN')]);
    first();
    started(fake);
    second();
    expect(fake.cancel).toHaveBeenCalledTimes(1);
    expect(fake.speak).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(100);
    expect(fake.speak).toHaveBeenCalledTimes(2);
    expect(fake.speak.mock.calls[1]?.[0]).toMatchObject({ text: last });
    vi.useRealTimers();
  });

  it('a voice that fails after it was stopped does not start again (the learner may be recording)', () => {
    const { fake } = install([voice('vi-VN')]);
    speakVietnamese('Xin chào');
    const u = fake.speak.mock.calls[0]?.[0] as FakeUtterance & { onerror: (e: { error: string }) => void };
    stopSpeaking();
    u.onerror({ error: 'network' });
    expect(fake.speak).toHaveBeenCalledTimes(1);
  });

  it('waits a moment after a stop that cut something: Chrome would drop it (the next block of a lecture)', () => {
    vi.useFakeTimers();
    const { fake } = install([voice('vi-VN')]);
    speakVietnamese('Một');
    started(fake);
    stopSpeaking();
    fake.speaking = false;
    speakVietnamese('Hai');
    expect(fake.speak).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(100);
    expect(fake.speak).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });
});

describe('Chrome goes silent for good when an utterance is cancelled before it starts', () => {
  const texts = (fake: ReturnType<typeof install>['fake']) => fake.speak.mock.calls.map(([u]) => (u as FakeUtterance).text);

  it('a stop waits for the start, then cuts', () => {
    const { fake } = install([voice('vi-VN')]);
    speakVietnamese('Một');
    fake.speaking = true;
    stopSpeaking();
    expect(fake.cancel).not.toHaveBeenCalled();
    started(fake);
    expect(fake.cancel).toHaveBeenCalledTimes(1);
  });

  it('a quick next step waits too, and only the newest is read', () => {
    vi.useFakeTimers();
    const { fake } = install([voice('zh-CN'), voice('vi-VN')]);
    speakVietnamese('Một');
    stopSpeaking();
    speakVietnamese('Hai');
    stopSpeaking();
    speak('三');
    vi.advanceTimersByTime(300);
    expect(fake.cancel).not.toHaveBeenCalled();
    started(fake);
    fake.speaking = false;
    vi.advanceTimersByTime(100);
    expect(fake.cancel).toHaveBeenCalledTimes(1);
    expect(texts(fake)).toEqual(['Một', '三']);
  });

  it('between two lines counts as not started', () => {
    const { fake } = install([voice('zh-CN')]);
    speakLines([{ text: '你好', speaker: '' }, { text: '再见', speaker: '' }], () => {});
    const [one, two] = fake.speak.mock.calls.map(([u]) => u as { onstart: (e: unknown) => void; onend: (e: unknown) => void });
    one!.onstart({});
    one!.onend({});
    stopSpeaking();
    expect(fake.cancel).not.toHaveBeenCalled();
    two!.onstart({});
    expect(fake.cancel).toHaveBeenCalledTimes(1);
  });

  it('does not wait forever for one that never starts', () => {
    vi.useFakeTimers();
    const { fake } = install([voice('zh-CN')]);
    speak('一');
    speak('二');
    vi.advanceTimersByTime(2100);
    expect(texts(fake)).toEqual(['一', '二']);
  });

  it('gives an online voice longer before unsticking', () => {
    vi.useFakeTimers();
    const { fake } = install([{ ...voice('zh-CN'), localService: false }]);
    speak('你好');
    vi.advanceTimersByTime(3000);
    expect(fake.cancel).not.toHaveBeenCalled();
  });

  it('recovers when a later line never starts', () => {
    vi.useFakeTimers();
    const { fake } = install([voice('zh-CN')]);
    speakLines([{ text: '一', speaker: '' }, { text: '二', speaker: '' }], () => {});
    const one = fake.speak.mock.calls[0]![0] as { onstart: (e: unknown) => void; onend: (e: unknown) => void };
    one.onstart({});
    one.onend({});
    speak('三');
    vi.advanceTimersByTime(2200);
    expect(texts(fake)).toEqual(['一', '二', '三']);
  });

  it('lets a slow voice start on the second try: no further cancel', () => {
    vi.useFakeTimers();
    const { fake } = install([voice('zh-CN')]);
    speak('你好');
    vi.advanceTimersByTime(5000);
    expect(fake.cancel).toHaveBeenCalledTimes(1);
    expect(isSpeechStuck()).toBe(true);
    started(fake);
    expect(isSpeechStuck()).toBe(false);
  });

  it('after an error in the middle, the line that follows is stopped, but only once it started', () => {
    const { fake } = install([voice('zh-CN')]);
    const onEnd = vi.fn();
    speakLines([{ text: '一', speaker: '' }, { text: '二', speaker: '' }], onEnd);
    const [one, two] = fake.speak.mock.calls.map(([u]) => u as { onstart: (e: unknown) => void; onerror: (e: { error: string }) => void });
    one!.onstart({});
    one!.onerror({ error: 'synthesis-failed' });
    expect(onEnd).toHaveBeenCalledExactlyOnceWith(false);
    expect(fake.cancel).not.toHaveBeenCalled();
    two!.onstart({});
    expect(fake.cancel).toHaveBeenCalledTimes(1);
  });

  it('tells speakLines when nothing could be read: never started, or replaced before its turn', () => {
    vi.useFakeTimers();
    const { fake } = install([voice('zh-CN')]);
    const never = vi.fn();
    speakLines([{ text: '一', speaker: '' }], never);
    vi.advanceTimersByTime(5000);
    expect(never).toHaveBeenCalledExactlyOnceWith(false);
    started(fake);
    speak('二');
    const replaced = vi.fn();
    speakLines([{ text: '三', speaker: '' }], replaced);
    expect(replaced).not.toHaveBeenCalled();
    speak('四');
    expect(replaced).toHaveBeenCalledExactlyOnceWith(false);
  });

  it('says the browser is stuck when nothing starts after the second try, until something is heard', () => {
    vi.useFakeTimers();
    const { fake } = install([voice('zh-CN')]);
    speak('你好');
    vi.advanceTimersByTime(2100);
    expect(isSpeechStuck()).toBe(false);
    vi.advanceTimersByTime(2100);
    expect(isSpeechStuck()).toBe(true);
    speak('再见');
    started(fake);
    expect(isSpeechStuck()).toBe(false);
  });
});

describe('a page that may not speak before the first tap', () => {
  const refused = (fake: ReturnType<typeof install>['fake']) => (fake.speak.mock.calls.at(-1)![0] as { onerror: (e: { error: string }) => void }).onerror({ error: 'not-allowed' });
  const tap = () => {
    document.body.click();
    vi.advanceTimersByTime(100);
  };

  it('reads what was refused at the first tap, once', () => {
    vi.useFakeTimers();
    const { fake } = install([voice('vi-VN')]);
    speakVietnamese('Xin chào');
    refused(fake);
    expect(fake.speak).toHaveBeenCalledTimes(1);
    tap();
    expect(fake.speak.mock.calls[1]?.[0]).toMatchObject({ text: 'Xin chào', lang: 'vi-VN' });
    tap();
    expect(fake.speak).toHaveBeenCalledTimes(2);
  });

  it('but not when the tap is on a button or a link: it leads somewhere else', () => {
    vi.useFakeTimers();
    const { fake } = install([voice('vi-VN')]);
    speakVietnamese('Xin chào');
    refused(fake);
    const button = document.body.appendChild(document.createElement('button'));
    button.click();
    button.remove();
    tap();
    expect(fake.speak).toHaveBeenCalledTimes(1);
  });

  it('but not when that tap asked for something else, or stopped', () => {
    vi.useFakeTimers();
    const { fake } = install([voice('zh-CN'), voice('vi-VN')]);
    speakVietnamese('Xin chào');
    refused(fake);
    speak('你好');
    started(fake);
    tap();
    expect(fake.speak).toHaveBeenCalledTimes(2);
    speakVietnamese('Một');
    vi.advanceTimersByTime(100);
    refused(fake);
    stopSpeaking();
    tap();
    expect(fake.speak).toHaveBeenCalledTimes(3);
  });
});

describe('iOS drops what is said outside a tap, without any event', () => {
  let inTap = false;
  let unlocked = false;
  /** As WebKit does: the first speak() must be inside a tap; `speaking` is set at once, cancel() empties the queue. */
  function installIos() {
    inTap = unlocked = false;
    vi.useFakeTimers();
    vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X)', maxTouchPoints: 5 });
    const { fake } = install([voice('zh-CN'), voice('vi-VN')]);
    const heard: string[] = [];
    fake.speak.mockImplementation((u: FakeUtterance) => {
      if (inTap) unlocked = true;
      if (!unlocked) return;
      fake.speaking = true;
      heard.push(u.text);
    });
    fake.cancel.mockImplementation(() => {
      fake.speaking = false;
    });
    return { fake, heard: () => heard.filter((text) => text.trim()) };
  }
  const tap = (onClick?: () => void) => {
    const target = document.body.appendChild(document.createElement(onClick ? 'button' : 'p'));
    if (onClick) target.addEventListener('click', onClick);
    inTap = true;
    target.click();
    inTap = false;
    target.remove();
    vi.advanceTimersByTime(100);
  };
  let stopListening = () => {};
  afterEach(() => {
    stopListening();
    stopSpeaking();
    vi.unstubAllGlobals();
  });

  it('a button tapped right after a dropped reading is heard', () => {
    const { heard } = installIos();
    const onEnd = vi.fn();
    speakMixed([{ lang: 'vi', text: 'Một' }, { lang: 'zh', text: '一' }], onEnd);
    expect(onEnd).toHaveBeenCalledExactlyOnceWith(false);
    tap(() => speakLines([{ text: '你好', speaker: 'A' }, { text: '再见', speaker: 'B' }], () => {}));
    expect(heard()).toEqual(['你好', '再见']);
  });

  it('a tap anywhere reads what was dropped', () => {
    const { heard } = installIos();
    stopListening = unlockSpeechOnTap();
    speakMixed([{ lang: 'vi', text: 'Một' }, { lang: 'zh', text: '一' }], () => {});
    tap();
    expect(heard()).toEqual(['Một', '一']);
  });

  it('a tap that says nothing lets a lesson opened later read by itself', () => {
    const { fake, heard } = installIos();
    stopListening = unlockSpeechOnTap();
    tap(() => {});
    expect(fake.speaking).toBe(false);
    speakVietnamese('Xin chào');
    vi.advanceTimersByTime(100);
    expect(heard()).toEqual(['Xin chào']);
  });

  it('unlocking never cuts what the tap itself asked for', () => {
    const { fake, heard } = installIos();
    stopListening = unlockSpeechOnTap();
    tap(() => speak('你好'));
    expect(heard()).toEqual(['你好']);
    expect(fake.cancel).not.toHaveBeenCalled();
  });

  it('does nothing on other browsers: a cancel there can silence Chrome', () => {
    const { fake } = install([voice('zh-CN')]);
    stopListening = unlockSpeechOnTap();
    document.body.click();
    expect(fake.speak).not.toHaveBeenCalled();
  });
});

describe('a voice that does not say which word it reads (many phones)', () => {
  type Spoken = FakeUtterance & Record<'onstart' | 'onend' | 'onboundary', (e: unknown) => void>;
  const text = 'Con ngựa, chạy (nhanh) quá.';
  const starts = ['Con', 'ngựa', 'chạy', 'nhanh', 'quá'].map((word) => text.indexOf(word));
  const read = (lines: Parameters<typeof speakMixed>[0] = [{ lang: 'vi', text }]) => {
    vi.useFakeTimers();
    const { fake } = install([voice('zh-CN'), voice('vi-VN')]);
    const onBoundary = vi.fn();
    speakMixed(lines, () => {}, { onBoundary });
    const spoken = fake.speak.mock.calls.map(([u]) => u as Spoken);
    return { spoken, at: () => onBoundary.mock.calls.map(([, index]) => index as number), onBoundary };
  };

  it('is followed word by word at a guessed pace, up to the last word', () => {
    const { spoken, at } = read();
    spoken[0]!.onstart({});
    expect(at()).toEqual([]);
    vi.advanceTimersByTime(10_000);
    expect(at().at(-1)).toBe(starts.at(-1));
    expect(at().every((index) => starts.includes(index))).toBe(true);
    expect(new Set(at()).size).toBeGreaterThanOrEqual(4);
  });

  it('follows hanzi too, and the guess stops with the line', () => {
    const { spoken, at, onBoundary } = read([{ lang: 'zh', text: '我喜欢马。' }, { lang: 'vi', text }]);
    spoken[0]!.onstart({});
    vi.advanceTimersByTime(3000);
    expect(at().at(-1)).toBe(3);
    spoken[0]!.onend({});
    onBoundary.mockClear();
    vi.advanceTimersByTime(1000);
    expect(onBoundary).not.toHaveBeenCalled();
    spoken[1]!.onstart({});
    vi.advanceTimersByTime(1000);
    expect(onBoundary).toHaveBeenCalled();
    expect(onBoundary.mock.calls.every(([line]) => line === 1)).toBe(true);
    stopSpeaking();
    onBoundary.mockClear();
    vi.advanceTimersByTime(5000);
    expect(onBoundary).not.toHaveBeenCalled();
  });

  it('guesses nothing once the voice tells', () => {
    const { spoken, onBoundary } = read();
    spoken[0]!.onstart({});
    vi.advanceTimersByTime(100);
    spoken[0]!.onboundary({ name: 'word', charIndex: 0, charLength: 3 });
    vi.advanceTimersByTime(5000);
    expect(onBoundary).toHaveBeenCalledExactlyOnceWith(0, 0, 3);
  });

  it.each([0, 1])('a "word" that is the whole text tells nothing (%i mark left out)', (left) => {
    const { spoken, at, onBoundary } = read();
    spoken[0]!.onstart({});
    spoken[0]!.onboundary({ name: 'word', charIndex: 0, charLength: text.length - left });
    expect(onBoundary).not.toHaveBeenCalled();
    vi.advanceTimersByTime(10_000);
    expect(at().at(-1)).toBe(starts.at(-1));
  });

  it('learns the pace of the voice from the lines it read', () => {
    const line = { lang: 'vi', text, rate: 0.9 } as const; // a rate of its own: the pace is kept per rate
    const { spoken, onBoundary } = read([line, line]);
    const timeToLastWord = (u: Spoken) => {
      onBoundary.mockClear();
      u.onstart({});
      let ms = 0;
      while (onBoundary.mock.lastCall?.[1] !== starts.at(-1) && ms < 20_000) {
        vi.advanceTimersByTime(50);
        ms += 50;
      }
      return ms;
    };
    const first = timeToLastWord(spoken[0]!);
    vi.advanceTimersByTime(first); // a slow voice: about twice as long as guessed
    spoken[0]!.onend({});
    expect(timeToLastWord(spoken[1]!)).toBeGreaterThan(first * 1.3);
  });
});
