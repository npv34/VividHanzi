import { describe, expect, it } from 'vitest'
import { billedChars, countsAgainstLimit, ELEVENLABS_CHECKS, elevenLabsCheckRequest, failureOf, generateRequest, readGenerated, parsePlan, modelsRequest, parseModels, parseTtsRequest, parseVoices, providerHost, synthesizeRequest, voicesRequest } from './providers.ts'

const azure = { provider: 'azure', azure_region: 'southeastasia', elevenlabs_model: 'eleven_multilingual_v2' } as const
const eleven = { ...azure, provider: 'elevenlabs' } as const

describe('parseTtsRequest', () => {
  it('takes voices and short previews only', () => {
    expect(parseTtsRequest({ action: 'voices', provider: 'azure' })).toEqual({ action: 'voices', provider: 'azure' })
    expect(parseTtsRequest({ action: 'models', provider: 'elevenlabs' })).toEqual({ action: 'models', provider: 'elevenlabs' })
    expect(parseTtsRequest({ action: 'models', provider: 'azure' })).toBeNull()
    expect(parseTtsRequest({ action: 'generate', clips: [{ lang: 'zh', text: '你', role: 'zh', slow: false }] })).toEqual({ action: 'generate', clips: [{ lang: 'zh', text: '你', role: 'zh', slow: false }] })
    expect(parseTtsRequest({ action: 'generate', clips: [] })).toBeNull()
    expect(parseTtsRequest({ action: 'preview', provider: 'elevenlabs', voice: 'abc123', lang: 'zh', text: ' 你好 ', rate: 0.7 })).toEqual({ action: 'preview', provider: 'elevenlabs', voice: 'abc123', lang: 'zh', text: '你好', rate: 0.7 })
    for (const bad of [null, { action: 'voices', provider: 'google' }, { action: 'generate', provider: 'azure' }, { action: 'preview', provider: 'azure', voice: 'a b', lang: 'zh', text: 'x' }, { action: 'preview', provider: 'azure', voice: 'v', lang: 'en', text: 'x' }, { action: 'preview', provider: 'azure', voice: 'v', lang: 'zh', text: 'x'.repeat(201) }, { action: 'preview', provider: 'azure', voice: 'v', lang: 'zh', text: 'x', rate: 2 }]) {
      expect(parseTtsRequest(bad)).toBeNull()
    }
  })
})

describe('generating a clip', () => {
  const clip = { lang: 'zh', text: '你好', role: 'zh', slow: true } as const
  it('asks ElevenLabs for the character timings, at the clip speed', () => {
    const request = generateRequest(eleven, 'K', 'v1', clip, 0.7)
    expect(request.url).toBe('https://api.elevenlabs.io/v1/text-to-speech/v1/with-timestamps?output_format=mp3_44100_64')
    expect(request.init.headers.Accept).toBe('application/json')
    expect(JSON.parse(request.init.body!)).toEqual({ text: '你好', model_id: 'eleven_multilingual_v2', voice_settings: { speed: 0.7 } })
    expect(JSON.parse(generateRequest(eleven, 'K', 'v1', { ...clip, say: 'nǐ hǎo' }, 1).init.body!).text).toBe('nǐ hǎo')
    expect(generateRequest(azure, 'K', 'zh-CN-XiaoxiaoNeural', clip, 0.7).url).toBe('https://southeastasia.tts.speech.microsoft.com/cognitiveservices/v1')
  })

  it('reads the mp3 and the timings in ms, or none when they do not line up', () => {
    const reply = { audio_base64: btoa('mp3!'), alignment: { characters: ['你', '好'], character_start_times_seconds: [0, 0.312], character_end_times_seconds: [0.3, 0.6] } }
    const out = readGenerated('elevenlabs', { json: reply })!
    expect(new TextDecoder().decode(out.mp3)).toBe('mp3!')
    expect(out.timings).toEqual({ v: 1, chars: ['你', '好'], startMs: [0, 312] })
    expect(readGenerated('elevenlabs', { json: { ...reply, alignment: { characters: ['你'], character_start_times_seconds: [0, 1] } } })!.timings).toEqual({ v: 1, chars: null, startMs: null })
    expect(readGenerated('elevenlabs', { json: { detail: 'x' } })).toBeNull()
    expect(readGenerated('azure', { bytes: new Uint8Array([1, 2]) })!.timings.chars).toBeNull()
    expect(readGenerated('azure', { bytes: new Uint8Array() })).toBeNull()
  })
})

describe('ElevenLabs key check', () => {
  it('tries each permission on its own, reading a single character, and reads the plan', () => {
    expect(ELEVENLABS_CHECKS.map((c) => elevenLabsCheckRequest(c, 'K', 'eleven_multilingual_v2').url)).toEqual([
      'https://api.elevenlabs.io/v1/voices',
      'https://api.elevenlabs.io/v1/models',
      'https://api.elevenlabs.io/v1/text-to-speech/21m00Tcm4TlvDq8ikWAM?output_format=mp3_22050_32',
      'https://api.elevenlabs.io/v1/user/subscription',
    ])
    expect(JSON.parse(elevenLabsCheckRequest('speech', 'K', 'm').init.body!)).toEqual({ text: '好', model_id: 'm' })
    expect(parsePlan({ tier: 'free', character_count: 120, character_limit: 10000, extra: 1 })).toEqual({ tier: 'free', used: 120, limit: 10000 })
    expect(parsePlan({ tier: 'free' })).toBeNull()
  })
})

describe('ElevenLabs models', () => {
  it('keep the text-to-speech ones, those reading Chinese and Vietnamese first', () => {
    const reply = [
      { model_id: 'eleven_english_v1', name: 'English v1', can_do_text_to_speech: true, languages: [{ language_id: 'en' }] },
      { model_id: 'eleven_multilingual_v2', name: 'Multilingual v2', can_do_text_to_speech: true, languages: [{ language_id: 'zh' }, { language_id: 'vi' }] },
      { model_id: 'eleven_turbo_v2_5', name: 'Turbo v2.5', can_do_text_to_speech: true, languages: [{ language_id: 'zh' }] },
      { model_id: 'eleven_sts', name: 'Speech to speech', can_do_text_to_speech: false, languages: [{ language_id: 'zh' }] },
      { model_id: 'bad id!', name: 'x' },
    ]
    expect(parseModels(reply)).toEqual([
      { id: 'eleven_multilingual_v2', name: 'Multilingual v2', zh: true, vi: true },
      { id: 'eleven_turbo_v2_5', name: 'Turbo v2.5', zh: true, vi: false },
      { id: 'eleven_english_v1', name: 'English v1', zh: false, vi: false },
    ])
    expect(parseModels({ detail: 'x' })).toEqual([])
    expect(modelsRequest('K')).toEqual({ url: 'https://api.elevenlabs.io/v1/models', init: { method: 'GET', headers: { 'xi-api-key': 'K' } } })
  })
})

describe('providers', () => {
  it('send the key to their own host only, and refuse a region that would change it', () => {
    expect(providerHost(azure)).toBe('southeastasia.tts.speech.microsoft.com')
    expect(providerHost(eleven)).toBe('api.elevenlabs.io')
    expect(() => providerHost({ ...azure, azure_region: 'evil.com/x' })).toThrow()
    expect(voicesRequest(azure, 'K').init.headers).toEqual({ 'Ocp-Apim-Subscription-Key': 'K' })
    expect(voicesRequest(eleven, 'K')).toMatchObject({ url: 'https://api.elevenlabs.io/v1/voices', init: { headers: { 'xi-api-key': 'K' } } })
  })

  it('keep the Chinese and Vietnamese Azure voices, and every ElevenLabs one', () => {
    const azureReply = [
      { ShortName: 'zh-CN-XiaoxiaoNeural', LocalName: '晓晓', Gender: 'Female', Locale: 'zh-CN' },
      { ShortName: 'vi-VN-NamMinhNeural', LocalName: 'Nam Minh', Gender: 'Male', Locale: 'vi-VN' },
      { ShortName: 'en-US-JennyNeural', Gender: 'Female', Locale: 'en-US' },
    ]
    expect(parseVoices('azure', azureReply)).toEqual([
      { id: 'zh-CN-XiaoxiaoNeural', name: '晓晓', gender: 'female', lang: 'zh' },
      { id: 'vi-VN-NamMinhNeural', name: 'Nam Minh', gender: 'male', lang: 'vi' },
    ])
    expect(parseVoices('elevenlabs', { voices: [{ voice_id: 'v1', name: 'Cô Lan', labels: { gender: 'female' } }, { name: 'no id' }] })).toEqual([{ id: 'v1', name: 'Cô Lan', gender: 'female', lang: 'any' }])
    expect(parseVoices('azure', { error: 1 })).toEqual([])
  })

  it('read through SSML on Azure, escaped and slowed, and as JSON on ElevenLabs', () => {
    const slow = synthesizeRequest(azure, 'K', 'zh-CN-XiaoxiaoNeural', 'zh', '1 < 2 & 你好', 0.7)
    expect(slow.init.body).toBe('<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="zh-CN"><voice name="zh-CN-XiaoxiaoNeural"><prosody rate="-30%">1 &lt; 2 &amp; 你好</prosody></voice></speak>')
    const vi = synthesizeRequest(eleven, 'K', 'v1', 'vi', 'Xin chào', 1)
    expect(vi.url).toBe('https://api.elevenlabs.io/v1/text-to-speech/v1?output_format=mp3_44100_64')
    expect(JSON.parse(vi.init.body!)).toEqual({ text: 'Xin chào', model_id: 'eleven_multilingual_v2' })
  })

  it('apply the monthly limit to Azure only', () => {
    expect(countsAgainstLimit('azure')).toBe(true)
    expect(countsAgainstLimit('elevenlabs')).toBe(false)
  })

  it('count characters as they are billed, and say what a failure means', () => {
    expect(billedChars('azure', '你好 a')).toBe(6)
    expect(billedChars('elevenlabs', '你好 a')).toBe(4)
    expect([401, 403, 429, 500].map((status) => failureOf(status))).toEqual(['bad_key', 'bad_key', 'provider_limit', 'provider_error'])
    const eleven = (status: string) => ({ detail: { status, message: 'echoes "the text"' } })
    expect(failureOf(401, eleven('missing_permissions'))).toBe('missing_permission')
    expect(failureOf(401, eleven('detected_unusual_activity'))).toBe('free_tier_blocked')
    expect(failureOf(401, eleven('quota_exceeded'))).toBe('quota_exceeded')
    expect(failureOf(401, eleven('invalid_api_key'))).toBe('bad_key')
    expect(failureOf(401, 'not json')).toBe('bad_key')
  })

describe('Korean voices', () => {
  it('lists the Azure Korean voices and reads Korean in SSML as ko-KR', () => {
    expect(parseVoices('azure', [{ ShortName: 'ko-KR-SunHiNeural', LocalName: '선히', Gender: 'Female', Locale: 'ko-KR' }])).toEqual([{ id: 'ko-KR-SunHiNeural', name: '선히', gender: 'female', lang: 'ko' }])
    expect(String(synthesizeRequest(azure, 'K', 'ko-KR-SunHiNeural', 'ko', '사과', 1).init.body)).toContain('xml:lang="ko-KR"')
  })
  it('previews a Korean voice', () => {
    expect(parseTtsRequest({ action: 'preview', provider: 'azure', voice: 'ko-KR-SunHiNeural', lang: 'ko', text: '안녕하세요', rate: 1 })).toMatchObject({ lang: 'ko' })
  })
})
})
