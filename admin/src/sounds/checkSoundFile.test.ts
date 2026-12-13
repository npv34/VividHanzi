import { describe, expect, it } from 'vitest'
import { checkSoundFile } from './checkSoundFile.ts'

const file = (name: string, bytes = 1000, type = '') => new File([new Uint8Array(bytes)], name, { type })
const lasts = (seconds: number) => async () => seconds

describe('checkSoundFile', () => {
  it('refuses an .ogg, which iPhones cannot play', async () => {
    expect(await checkSoundFile(file('ding.ogg', 1000, 'audio/ogg'), lasts(1))).toEqual({ ok: false, reason: 'type' })
  })

  it('refuses a file over 200 KB', async () => {
    expect(await checkSoundFile(file('ding.mp3', 204801), lasts(1))).toEqual({ ok: false, reason: 'size' })
  })

  it('refuses a sound over 3 seconds', async () => {
    expect(await checkSoundFile(file('ding.mp3'), lasts(3.2))).toEqual({ ok: false, reason: 'length' })
  })

  it('refuses a file it cannot decode', async () => {
    expect(await checkSoundFile(file('ding.mp3'), async () => Promise.reject(new Error('bad')))).toEqual({ ok: false, reason: 'decode' })
  })

  it('goes by the extension, not the browser type, in any case', async () => {
    expect(await checkSoundFile(file('DING.MP3', 204800, ''), lasts(3))).toEqual({ ok: true, contentType: 'audio/mpeg', ext: 'mp3' })
    expect(await checkSoundFile(file('ding.wav', 1000, 'audio/wave'), lasts(0.5))).toEqual({ ok: true, contentType: 'audio/wav', ext: 'wav' })
    expect(await checkSoundFile(file('ding.m4a'), lasts(0.5))).toEqual({ ok: true, contentType: 'audio/mp4', ext: 'm4a' })
  })
})
