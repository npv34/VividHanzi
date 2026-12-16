import { afterEach, describe, expect, it, vi } from 'vitest';
import { SLOW_RATE, canSpeak, isSpeechStuck, canSpeakVietnamese, pickChineseVoice, speak, speakLines, speakVietnamese, stopSpeaking } from './speech';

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
