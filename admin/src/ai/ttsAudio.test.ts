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
  it('reads Korean courses with Korean clips, Chinese ones as before', async () => {
    const client = createFakeSupabase({ tables: { content_published: [{ content_id: 'z', kind: 'course', data: course() }, { content_id: 'k', kind: 'course', data: course('ko') }] } })
    const byId = Object.fromEntries((await publishedClips(client)).map((c) => [c.id, c.clips]))
    expect(byId.z).toContainEqual({ lang: 'zh', text: '你好', role: 'zh', slow: false })
    expect(byId.k).toContainEqual({ lang: 'ko', text: '사과', role: 'zh', slow: false })
  })
})
