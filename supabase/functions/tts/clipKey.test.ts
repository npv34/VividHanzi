import { describe, expect, it } from 'vitest'
import { CLIPS_PER_CALL, clipKey, overrideId, parseClips, withOverride, type VoiceSettings } from './clipKey.ts'

const settings: VoiceSettings = { provider: 'elevenlabs', elevenlabs_model: 'eleven_multilingual_v2', voice_zh: 'zh1', voice_dialogue_female: 'f1', voice_dialogue_male: 'm1', voice_vi: 'vi1', slow_rate: '0.70' }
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
})
