import type { SupabaseClient } from '@supabase/supabase-js'
import { describe, expect, it } from 'vitest'
import { getAppSounds, resetSound, uploadSound } from './soundsApi.ts'

/** Just the calls the sounds API makes, recorded in order. */
function fakeClient({ updateError = false, removeError = false } = {}) {
  const log: string[] = []
  const row = { correct: 'correct-1.mp3', wrong: null, finish: null }
  const client = {
    from: (table: string) => ({
      select: () => ({ single: async () => ({ data: row, error: null }) }),
      update: (values: Record<string, unknown>) => ({
        eq: async () => {
          log.push(`update ${table} ${JSON.stringify(values)}`)
          return { error: updateError ? { code: '42501', message: 'denied' } : null }
        },
      }),
    }),
    storage: {
      from: (bucket: string) => ({
        upload: async (path: string, _file: File, options: { contentType: string }) => {
          log.push(`upload ${bucket}/${path} ${options.contentType}`)
          return { data: { path }, error: null }
        },
        remove: async (paths: string[]) => {
          log.push(`remove ${bucket}/${paths.join(',')}`)
          return { data: null, error: removeError ? { message: 'nope' } : null }
        },
        getPublicUrl: (path: string) => ({ data: { publicUrl: `https://x/${bucket}/${path}` } }),
      }),
    },
  }
  return { client: client as unknown as SupabaseClient, log }
}

const mp3 = new File([new Uint8Array(10)], 'ding.MP3')

describe('soundsApi', () => {
  it('uploads under a new name, saves the column, then removes the previous file', async () => {
    const { client, log } = fakeClient()
    expect(await uploadSound(client, 'correct', mp3, 'correct-1.mp3', () => 42)).toBe('correct-42.mp3')
    expect(log).toEqual(['upload app-sounds/correct-42.mp3 audio/mpeg', 'update app_sounds {"correct":"correct-42.mp3"}', 'remove app-sounds/correct-1.mp3'])
  })

  it('removes the new file and throws when saving the column fails', async () => {
    const { client, log } = fakeClient({ updateError: true })
    await expect(uploadSound(client, 'wrong', mp3, null, () => 7)).rejects.toThrow()
    expect(log).toEqual(['upload app-sounds/wrong-7.mp3 audio/mpeg', 'update app_sounds {"wrong":"wrong-7.mp3"}', 'remove app-sounds/wrong-7.mp3'])
  })

  it('ignores a failure to remove the previous file', async () => {
    const { client } = fakeClient({ removeError: true })
    expect(await uploadSound(client, 'finish', mp3, 'finish-1.mp3', () => 9)).toBe('finish-9.mp3')
  })

  it('resetSound clears the column and removes the file', async () => {
    const { client, log } = fakeClient()
    await resetSound(client, 'correct', 'correct-1.mp3')
    expect(log).toEqual(['update app_sounds {"correct":null}', 'remove app-sounds/correct-1.mp3'])
  })

  it('getAppSounds maps the row', async () => {
    expect(await getAppSounds(fakeClient().client)).toEqual({ correct: 'correct-1.mp3', wrong: null, finish: null })
  })
})
