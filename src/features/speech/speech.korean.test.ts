import { afterEach, describe, expect, it, vi } from 'vitest'

// Pre-generated files on: Korean must still come from the device, never a (Chinese) file
const korean = vi.hoisted(() => ({ files: false }))
vi.mock('./clipPlayer.ts', async (original) => ({
  ...(await original<typeof import('./clipPlayer.ts')>()),
  clipsOn: () => true,
  // Chinese and Vietnamese files are on; Korean ones only when the test says so
  clipsOnFor: (lang: string) => (lang === 'ko' ? korean.files : true),
  playLines: vi.fn(),
}))

const { playLines } = await import('./clipPlayer.ts')
const { canSpeak, speak, speakLines, speakMixed } = await import('./speech.ts')

const voice = (lang: string) => ({ lang, name: lang }) as SpeechSynthesisVoice

class FakeUtterance {
  lang = ''
  rate = 1
  voice: SpeechSynthesisVoice | null = null
  text: string
  constructor(text: string) {
    this.text = text
  }
}

function install(voices: SpeechSynthesisVoice[]) {
  const fake = { getVoices: vi.fn(() => voices), speak: vi.fn(), cancel: vi.fn(), resume: vi.fn(), speaking: false, pending: false, addEventListener: vi.fn() }
  Object.assign(globalThis, { speechSynthesis: fake, SpeechSynthesisUtterance: FakeUtterance })
  return fake
}
const heard = (fake: ReturnType<typeof install>) => fake.speak.mock.calls.map(([u]) => u as FakeUtterance)

afterEach(() => {
  korean.files = false
  vi.mocked(playLines).mockClear()
  Reflect.deleteProperty(globalThis, 'speechSynthesis')
  Reflect.deleteProperty(globalThis, 'SpeechSynthesisUtterance')
})

describe('Korean speech', () => {
  it('reads Korean with the device Korean voice, never a file', () => {
    const fake = install([voice('zh-CN'), voice('ko-KR')])
    speak('사과')
    expect(playLines).not.toHaveBeenCalled()
    expect(heard(fake).map((u) => u.voice?.lang)).toEqual(['ko-KR'])
  })

  it('says nothing, and breaks nothing, without a Korean voice', () => {
    const fake = install([voice('zh-CN')])
    expect(() => speak('사과')).not.toThrow()
    expect(heard(fake)).toEqual([])
  })

  it('reads a Korean dialogue and Korean lecture lines on the device', () => {
    const fake = install([voice('vi-VN'), voice('ko-KR')])
    speakLines([{ text: '안녕하세요', speaker: '민수' }], () => {})
    speakMixed([{ text: 'Từ', lang: 'vi' }, { text: '사과', lang: 'ko' }], () => {})
    expect(playLines).not.toHaveBeenCalled()
    expect(heard(fake).some((u) => u.voice?.lang === 'ko-KR' && u.text === '안녕하세요')).toBe(true)
  })

  it('can speak Korean only with a Korean voice, files and Chinese voices aside', () => {
    install([voice('zh-CN')])
    expect(canSpeak('ko')).toBe(false)
    expect(canSpeak('zh')).toBe(true)
    install([voice('ko-KR')])
    expect(canSpeak('ko')).toBe(true)
  })

  it('plays the Korean files once a Korean voice is set', () => {
    korean.files = true
    install([voice('zh-CN')])
    speak('사과')
    expect(vi.mocked(playLines).mock.calls[0]![0]).toEqual([{ clip: { lang: 'ko', text: '사과', role: 'zh' }, slow: false }])
    expect(canSpeak('ko')).toBe(true)
  })

  it('plays a Korean dialogue from the files with the Korean dialogue voices', () => {
    korean.files = true
    install([voice('zh-CN')])
    speakLines([{ text: '안녕하세요', speaker: '민수', role: 'female' }], () => {})
    expect(vi.mocked(playLines).mock.calls[0]![0]).toEqual([{ clip: { lang: 'ko', text: '안녕하세요', role: 'female' }, slow: false }])
  })

  it('reads the Vietnamese and Korean of a lecture each from its files', () => {
    korean.files = true
    install([voice('zh-CN')])
    speakMixed([{ text: 'Từ', lang: 'vi' }, { text: '사과', lang: 'ko' }], () => {})
    expect(vi.mocked(playLines).mock.calls[0]![0]).toEqual([
      { clip: { lang: 'vi', text: 'Từ', role: 'vi' }, slow: false },
      { clip: { lang: 'ko', text: '사과', role: 'zh' }, slow: false },
    ])
  })
})
