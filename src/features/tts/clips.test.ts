import { describe, expect, it } from 'vitest'
import { emptyReading, parseReadingContent, type ReadingContent } from '../content/reading.ts'
import type { CourseContent } from '../content/course.ts'
import { courseClips, dialogueClips, grammarClips, speakerRole, topicSetClips, uniqueClips } from './clips.ts'

const said = (text: string) => ({ words: [{ text }], translation: { vi: '' } })
const dialogue = (speakers?: ReadingContent['speakers']): ReadingContent => ({
  ...emptyReading(),
  paragraphs: [
    { speaker: said('妈妈'), sentences: [said('你好！')] },
    { speaker: said('小明'), sentences: [said('妈妈好。')] },
    { speaker: said('老师'), sentences: [said('早上好。')] },
    { sentences: [said('（下课了）')] },
  ],
  ...(speakers && { speakers }),
})
const brief = (clips: { lang: string; text: string; role: string; slow: boolean }[]) => clips.map((c) => `${c.lang}:${c.role}:${c.slow ? 'slow' : '1'}:${c.text}`)

describe('clips', () => {
  it('give dialogue speakers the chosen voice, else female and male in turn', () => {
    expect(brief(dialogueClips(dialogue()).filter((c) => !c.slow))).toEqual(['zh:female:1:你好！', 'zh:male:1:妈妈好。', 'zh:female:1:早上好。', 'zh:zh:1:（下课了）'])
    expect(brief(dialogueClips(dialogue({ 老师: 'male' })).filter((c) => !c.slow)).slice(0, 3)).toEqual(['zh:female:1:你好！', 'zh:male:1:妈妈好。', 'zh:male:1:早上好。'])
    expect(speakerRole(dialogue(), { speakerName: '', speakerIndex: -1 })).toBe('zh')
  })

  it('cover what a lesson reads, as it reads it', () => {
    const course: CourseContent = {
      title: { vi: 'K' }, description: { vi: '' }, level: 1,
      chapters: [{ id: 'c', title: { vi: 'C' }, lessons: [{
        id: 'l1', title: { vi: 'B' }, words: ['word:老师'], grammar: [], questions: [],
        sentences: [{ words: [{ text: '我' }, { text: '是' }, { text: '。' }], translation: { vi: '' } }],
        dialogue: null,
        lecture: [
          { type: 'say', text: { vi: 'Chữ 好 nghĩa là tốt.' }, examples: [{ zh: '你好', pinyin: 'nǐ hǎo' }] },
          { type: 'ask', question: { prompt: { vi: '?' }, options: [{ vi: 'a' }, { vi: 'b' }], answer: 0 }, listen: '马' },
        ],
      }] }],
    }
    expect(brief(uniqueClips(courseClips(course)))).toEqual([
      'zh:zh:1:老师', 'zh:zh:slow:老师',
      'zh:zh:1:我是。', 'zh:zh:slow:我是。', 'zh:zh:1:我', 'zh:zh:1:是',
      'vi:vi:1:Chữ', 'zh:zh:1:好', 'vi:vi:1:nghĩa là tốt.', 'zh:zh:1:你好', 'zh:zh:slow:你好',
      'zh:zh:1:马', 'zh:zh:slow:马',
    ])
  })

  it('cover grammar examples and topic words, each once', () => {
    expect(brief(grammarClips({ word: '把', pinyin: 'bǎ', alsoShownOn: [], title: { vi: '' }, pattern: '', explanation: { vi: '' }, examples: [{ zh: '把书给我。', translation: { vi: '' } }, { zh: 'abc', translation: { vi: '' } }], reference: null }))).toEqual(['zh:zh:1:把书给我。', 'zh:zh:slow:把书给我。'])
    const topic = { name: { vi: '' }, description: { vi: '' }, icon: '', itemIds: ['word:茶', 'word:茶'] as never, meanings: {} }
    expect(uniqueClips(topicSetClips(topic))).toHaveLength(2)
  })

  it("keep the speakers' voices through saving, and drop anything else", () => {
    const parsed = parseReadingContent({ ...dialogue(), speakers: { 老师: 'male', 妈妈: 'robot', 1: 2 } })
    expect(parsed?.speakers).toEqual({ 老师: 'male' })
    expect(parseReadingContent({ ...dialogue(), speakers: { 妈妈: 'x' } })).not.toHaveProperty('speakers')
  })
})
