import { describe, expect, it } from 'vitest'
import { CLIPS_PER_CALL, clipKey, overrideId, parseClips, voiceFor, withOverride, type VoiceSettings } from './clipKey.ts'

const settings: VoiceSettings = { provider: 'elevenlabs', elevenlabs_model: 'eleven_multilingual_v2', voice_zh: 'zh1', voice_dialogue_female: 'f1', voice_dialogue_male: 'm1', voice_vi: 'vi1', voice_ko: 'ko1', voice_ko_dialogue_female: 'kf1', voice_ko_dialogue_male: 'km1', slow_rate: '0.70' }
const clip = { lang: 'zh', text: '你好', role: 'zh', slow: false } as const

describe('clipKey', () => {
  it('is the same for the same clip and settings, and changes with what is heard', async () => {
    const key = await clipKey(settings, clip)
    expect(key).toMatch(/^[0-9a-f]{32}$/)
    expect(await clipKey(settings, { ...clip, text: ' 你好 ' })).toBe(key)
    const others = await Promise.all([
      clipKey(settings, { ...clip, text: '您好' }),
      clipKey(settings, { ...clip, slow: true }),
      clipKey(settings, { ...clip, role: 'female' }),
      clipKey({ ...settings, voice_zh: 'zh2' }, clip),
      clipKey({ ...settings, elevenlabs_model: 'eleven_v3' }, clip),
      clipKey({ ...settings, provider: 'azure' }, clip),
    ])
    expect(new Set([key, ...others]).size).toBe(7)
    // The model only matters to ElevenLabs; the slow speed only to slow clips
    expect(await clipKey({ ...settings, provider: 'azure', elevenlabs_model: 'x' }, clip)).toBe(others[5])
    expect(await clipKey({ ...settings, slow_rate: 0.8 }, clip)).toBe(key)
  })

  it('changes with a fixed reading, and only then: files made before stay valid', async () => {
    const plain = await clipKey(settings, clip)
    expect(await clipKey(settings, { ...clip, say: 'nǐ hǎo' })).not.toBe(plain)
    expect(await clipKey(settings, { ...clip, say: undefined })).toBe(plain)
    expect(withOverride(clip, new Map([[overrideId('zh', ' 你好 '), 'nǐ hǎo']]))).toEqual({ ...clip, say: 'nǐ hǎo' })
    expect(withOverride(clip, new Map())).toBe(clip)
  })

  it('is null without a voice for the role', async () => {
    expect(await clipKey({ ...settings, voice_dialogue_male: null }, { ...clip, role: 'male' })).toBeNull()
  })
})

describe('parseClips', () => {
  it('takes a few short, well formed clips', () => {
    expect(parseClips([{ ...clip, text: ' 你好 ' }])).toEqual([clip])
    expect(parseClips([{ ...clip, say: ' zhǎng ' }])).toEqual([{ ...clip, say: 'zhǎng' }])
    expect(parseClips([{ ...clip, say: ' ' }])).toBeNull()
    for (const bad of [[], 'x', [{ ...clip, lang: 'en' }], [{ ...clip, role: 'boss' }], [{ ...clip, slow: 'no' }], [{ ...clip, text: ' ' }], [{ ...clip, text: 'x'.repeat(301) }], Array(CLIPS_PER_CALL + 1).fill(clip)]) {
      expect(parseClips(bad)).toBeNull()
    }
  })

describe('Korean clips', () => {
  it('keep the files already made: Chinese and Vietnamese names do not change', async () => {
    expect(await clipKey(settings, { lang: 'zh', text: '你好', role: 'female', slow: false })).toBe('d9f0f891401102529fb986e837ef32e0')
    expect(await clipKey(settings, { lang: 'vi', text: 'xin chào', role: 'vi', slow: true })).toBe('6698bfb5678e1bf8c2b746afd06d3f09')
  })
  it('are read by the Korean voices', () => {
    expect(voiceFor(settings, 'zh', 'ko')).toBe('ko1')
    expect(voiceFor(settings, 'female', 'ko')).toBe('kf1')
    expect(voiceFor(settings, 'male', 'ko')).toBe('km1')
    expect(voiceFor(settings, 'male')).toBe('m1')
  })
  it('have no file without a Korean voice', async () => {
    expect(await clipKey({ ...settings, voice_ko: null }, { lang: 'ko', text: '사과', role: 'zh', slow: false })).toBeNull()
    expect(await clipKey(settings, { lang: 'ko', text: '사과', role: 'zh', slow: false })).toMatch(/^[0-9a-f]{32}$/)
  })
  it('come through the function', () => {
    expect(parseClips([{ lang: 'ko', text: '사과', role: 'zh', slow: false }])).toHaveLength(1)
    expect(overrideId('ko', ' 사과 ')).toBe('ko|사과')
  })
})
})
