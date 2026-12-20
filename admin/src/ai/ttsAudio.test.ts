import { describe, expect, it } from 'vitest'
import { createFakeSupabase } from '../test/fakeSupabase.ts'
import { publishedClips } from './ttsAudio.ts'

const course = (language?: string) => ({
  title: { vi: 'Khoá' },
  description: { vi: '' },
  level: null,
  ...(language && { language }),
  chapters: [{ id: 'c', title: { vi: 'C' }, lessons: [{ id: 'l', title: { vi: 'B' }, words: [], vocab: [{ text: '사과', meaning: { vi: 'táo' } }], grammar: [], sentences: [{ words: [{ text: '你好', pinyin: 'nǐ hǎo' }], translation: { vi: 'x' } }], dialogue: null, questions: [] }] }],
})

describe('publishedClips', () => {
  it('reads Chinese courses, never Korean ones with the Chinese voice', async () => {
    const client = createFakeSupabase({ tables: { content_published: [{ content_id: 'z', kind: 'course', data: course() }, { content_id: 'k', kind: 'course', data: course('ko') }] } })
    expect((await publishedClips(client)).map((c) => c.id)).toEqual(['z'])
  })
})
