import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clipKey } from '../../../supabase/functions/tts/clipKey.ts'
import { memoryStorage } from '../../test/memoryStorage.ts'
import { charStarts, clipsAvailable, clipsOn, clipsOnFor, playLines, setVoiceSource, startClips, stopClips, subscribeClips } from './clipPlayer.ts'

const config = { url: 'https://x.supabase.co', publishableKey: 'k' }
const settings = { enabled: true, provider: 'elevenlabs', elevenlabs_model: 'm', voice_zh: 'zh1', voice_dialogue_female: 'f1', voice_dialogue_male: 'm1', voice_vi: 'vi1', slow_rate: 0.7, version: 1 }
const fileUrl = (key: string, ext: string) => `https://x.supabase.co/storage/v1/object/public/tts-audio/${key}.${ext}`

/** The one <audio> of the app: records what it plays; a test ends or refuses it. */
class FakeAudio {
  static last: FakeAudio
  src = ''
  playbackRate = 1
  preservesPitch = false
  muted = false
  paused = true
  currentTime = 0
  onended: (() => void) | null = null
  onerror: (() => void) | null = null
  static refuse = false
  played: { src: string; rate: number }[] = []
  constructor() {
    FakeAudio.last = this
  }
  play() {
    if (FakeAudio.refuse) return Promise.reject(Object.assign(new Error('x'), { name: 'NotAllowedError' }))
    this.paused = false
    this.played.push({ src: this.src, rate: this.playbackRate })
    return Promise.resolve()
  }
  pause() {
    this.paused = true
  }
  end() {
    this.paused = true
    this.onended?.()
  }
}

let files: Record<string, string>
const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

beforeEach(async () => {
  files = {}
  // One element for the whole app: what earlier tests played is forgotten
  if (FakeAudio.last) FakeAudio.last.played.length = 0
  FakeAudio.refuse = false
  vi.stubGlobal('Audio', FakeAudio)
  vi.stubGlobal('requestAnimationFrame', () => 0)
  vi.stubGlobal('cancelAnimationFrame', () => {})
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:clip'), revokeObjectURL: vi.fn() }))
  vi.stubGlobal('caches', undefined)
  vi.stubGlobal('fetch', vi.fn(async (url: string) => (url in files ? new Response(files[url]) : new Response('no', { status: 400 }))))
  await startClips({ config, fetchFn: async () => new Response(JSON.stringify([settings])), storage: memoryStorage() })
})
afterEach(() => {
  stopClips()
  vi.unstubAllGlobals()
})

const keyOf = (text: string, role: 'zh' | 'female' | 'male' | 'vi' = 'zh', lang: 'zh' | 'vi' = 'zh') => clipKey(settings as never, { lang, text, role, slow: false })

describe('clip player', () => {
  it('is on once the settings say so', () => expect(clipsOn()).toBe(true))

  it('is off for a learner who chose the browser voice, though the files are there', () => {
    const changed = vi.fn()
    const off = subscribeClips(changed)
    setVoiceSource('device')
    expect([clipsOn(), clipsOnFor('zh'), clipsAvailable()]).toEqual([false, false, true])
    expect(changed).toHaveBeenCalled()
    setVoiceSource('cloud')
    expect(clipsOn()).toBe(true)
    off()
  })

  it('plays the file of each line, slowly at the slow speed, and says which line and word it is at', async () => {
    const key = (await keyOf('你好'))!
    files[fileUrl(key, 'mp3')] = 'mp3'
    files[fileUrl(key, 'json')] = JSON.stringify({ v: 1, chars: ['你', '好'], startMs: [0, 420] })
    const onEnd = vi.fn()
    const onLine = vi.fn()
    const onBoundary = vi.fn()
    playLines([{ clip: { lang: 'zh', text: '你好', role: 'zh' }, slow: true }], onEnd, { onLine, onBoundary }, () => {})
    await vi.waitFor(() => expect(FakeAudio.last.played).toEqual([{ src: 'blob:clip', rate: 0.7 }]))
    expect(FakeAudio.last.preservesPitch).toBe(true)
    expect(onLine).toHaveBeenCalledWith(0)
    expect(onBoundary).toHaveBeenCalledWith(0, 0)
    FakeAudio.last.end()
    await vi.waitFor(() => expect(onEnd).toHaveBeenCalledWith(true))
  })

  it('plays a file with timings when nobody follows the words (a listen button), and ends', async () => {
    const key = (await keyOf('你'))!
    files[fileUrl(key, 'mp3')] = 'mp3'
    files[fileUrl(key, 'json')] = JSON.stringify({ v: 1, chars: ['你'], startMs: [0] })
    const onEnd = vi.fn()
    playLines([{ clip: { lang: 'zh', text: '你', role: 'zh' }, slow: false }], onEnd, {}, () => {})
    await vi.waitFor(() => expect(FakeAudio.last.played).toHaveLength(1))
    FakeAudio.last.end()
    await vi.waitFor(() => expect(onEnd).toHaveBeenCalledWith(true))
  })

  it('hands a line without a file to the device voice, and goes on', async () => {
    const key = (await keyOf('再见', 'male'))!
    files[fileUrl(key, 'mp3')] = 'mp3'
    const device = vi.fn((_: number, done: (heard: boolean) => void) => done(true))
    const onEnd = vi.fn()
    playLines([{ clip: { lang: 'zh', text: '你好', role: 'female' }, slow: false }, { clip: { lang: 'zh', text: '再见', role: 'male' }, slow: false }], onEnd, {}, device)
    await vi.waitFor(() => expect(device).toHaveBeenCalledWith(0, expect.any(Function)))
    await vi.waitFor(() => expect(FakeAudio.last.played).toHaveLength(1))
    FakeAudio.last.end()
    await vi.waitFor(() => expect(onEnd).toHaveBeenCalledWith(true))
  })

  it('stops at once, ending the reading as cut', async () => {
    const key = (await keyOf('你好'))!
    files[fileUrl(key, 'mp3')] = 'mp3'
    const onEnd = vi.fn()
    playLines([{ clip: { lang: 'zh', text: '你好', role: 'zh' }, slow: false }], onEnd, {}, () => {})
    await vi.waitFor(() => expect(FakeAudio.last.played).toHaveLength(1))
    stopClips()
    await vi.waitFor(() => expect(onEnd).toHaveBeenCalledWith(false))
    expect(FakeAudio.last.paused).toBe(true)
  })

  it('refused before the first tap, reads it again at the next tap that is not on a button', async () => {
    const key = (await keyOf('你好'))!
    files[fileUrl(key, 'mp3')] = 'mp3'
    FakeAudio.refuse = true
    const onEnd = vi.fn()
    playLines([{ clip: { lang: 'zh', text: '你好', role: 'zh' }, slow: false }], onEnd, {}, () => {})
    await vi.waitFor(() => expect(onEnd).toHaveBeenCalledWith(false))
    FakeAudio.refuse = false
    document.body.click()
    await vi.waitFor(() => expect(FakeAudio.last.played).toHaveLength(1))
  })

  it('plays the file made with a fixed reading', async () => {
    await startClips({
      config,
      fetchFn: async (url) => new Response(JSON.stringify(String(url).includes('tts_overrides') ? [{ lang: 'zh', text: '长', say: 'zhǎng' }] : [settings])),
      storage: memoryStorage(),
    })
    const fixed = (await clipKey(settings as never, { lang: 'zh', text: '长', role: 'zh', slow: false, say: 'zhǎng' }))!
    files[fileUrl(fixed, 'mp3')] = 'mp3'
    playLines([{ clip: { lang: 'zh', text: '长', role: 'zh' }, slow: false }], () => {}, {}, () => {})
    await vi.waitFor(() => expect(FakeAudio.last.played).toHaveLength(1))
  })

  it('plays the Korean file made with a fixed reading', async () => {
    const korean = { ...settings, voice_ko: 'ko1' }
    await startClips({
      config,
      fetchFn: async (url) => new Response(JSON.stringify(String(url).includes('tts_overrides') ? [{ lang: 'ko', text: '사과', say: '사과요' }] : [korean])),
      storage: memoryStorage(),
    })
    const fixed = (await clipKey(korean as never, { lang: 'ko', text: '사과', role: 'zh', slow: false, say: '사과요' }))!
    files[fileUrl(fixed, 'mp3')] = 'mp3'
    playLines([{ clip: { lang: 'ko', text: '사과', role: 'zh' }, slow: false }], () => {}, {}, () => {})
    await vi.waitFor(() => expect(FakeAudio.last.played).toHaveLength(1))
  })

  it('keeps the Chinese and Vietnamese files on without a main voice set, Korean ones only with a Korean voice', async () => {
    // A dialogue may have its voices with no main one: Chinese files played as before
    await startClips({ config, fetchFn: async () => new Response(JSON.stringify([{ ...settings, voice_zh: null, voice_vi: null }])), storage: memoryStorage() })
    expect(clipsOnFor('zh')).toBe(true)
    expect(clipsOnFor('vi')).toBe(true)
    expect(clipsOnFor('ko')).toBe(false)
  })

  it('reads timings only when they match the text', () => {
    expect(charStarts('你好', { v: 1, chars: ['你', '好'], startMs: [0, 420] })).toEqual([{ at: 0, ms: 0 }, { at: 1, ms: 420 }])
    expect(charStarts('你好', { v: 1, chars: ['您', '好'], startMs: [0, 420] })).toEqual([])
    expect(charStarts('你好', null)).toEqual([])
  })
})

describe('speech through the clips', () => {
  it('speak() plays the file when there is one; the device voice when the files are off', async () => {
    const { speak } = await import('./speech.ts')
    const key = (await keyOf('老师'))!
    files[fileUrl(key, 'mp3')] = 'mp3'
    speak('老师')
    await vi.waitFor(() => expect(FakeAudio.last.played).toHaveLength(1))
    await flush()

    await startClips({ config, fetchFn: async () => new Response(JSON.stringify([{ ...settings, enabled: false }])), storage: memoryStorage() })
    expect(clipsOn()).toBe(false)
    const before = FakeAudio.last.played.length
    speak('老师')
    await flush()
    expect(FakeAudio.last.played).toHaveLength(before)
  })
})
