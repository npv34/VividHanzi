import { describe, expect, it } from 'vitest'
import type { LessonContent } from '../../../../src/features/content/course.ts'
import type { ReadingContent } from '../../../../src/features/content/reading.ts'
import { addedNote, composeBrief, mergeMissing, missingParts, needsLecture } from './missingParts.ts'

const lesson = (over: Partial<LessonContent> = {}): LessonContent => ({ id: 'l1', title: { vi: 'Chào hỏi' }, words: [], grammar: [], sentences: [], dialogue: null, questions: [], ...over })
const sentence = (zh: string, vi: string) => ({ words: [{ text: zh }], translation: { vi } })
const dialogue = { title: sentence('', ''), level: null, tags: [], paragraphs: [{ speaker: sentence('A', ''), sentences: [sentence('你好', 'Chào')] }], questions: [], vocabulary: [] } as unknown as ReadingContent
const question = (vi: string) => ({ prompt: { vi }, options: [{ vi: 'a' }, { vi: 'b' }], answer: 0 })

describe('missingParts', () => {
  it('lists the empty parts of a Chinese lesson', () => {
    expect(missingParts(lesson(), false)).toEqual(['vocab', 'sentences', 'dialogue'])
    expect(missingParts(lesson({ words: ['word:你'] as never, sentences: [sentence('你', 'bạn')], dialogue }), false)).toEqual([])
  })
  it('looks at vocab, not words, in a Korean lesson', () => {
    expect(missingParts(lesson({ vocab: [], sentences: [sentence('꽃', 'hoa')], dialogue }), true)).toEqual(['vocab'])
    expect(missingParts(lesson({ vocab: [{ text: '꽃', meaning: { vi: 'hoa' } }], sentences: [sentence('꽃', 'hoa')], dialogue }), true)).toEqual([])
  })
  it('leaves a lecture-only lesson alone', () => {
    const only = lesson({ lecture: [{ type: 'say', text: { vi: 'x' }, examples: [] }] as never })
    expect(missingParts(only, false)).toEqual([])
    expect(needsLecture(only)).toBe(false)
    expect(needsLecture(lesson({ lecture: [] as never }))).toBe(true)
  })
})

describe('mergeMissing', () => {
  const made = lesson({ words: ['word:好'] as never, meanings: { 'word:好': { vi: 'tốt' } } as never, sentences: [sentence('好', 'tốt')], dialogue, questions: [question('Ai chào?'), question('Có sẵn')] })
  it('fills only the parts still empty, never what is there', () => {
    const now = lesson({ sentences: [sentence('我', 'tôi')] })
    const { lesson: merged, added } = mergeMissing(now, made, ['vocab', 'sentences', 'dialogue'])
    expect(added).toEqual(['vocab', 'dialogue'])
    expect(merged.sentences).toEqual(now.sentences)
    expect(merged.words).toEqual(['word:好'])
    expect(merged.meanings).toEqual({ 'word:好': { vi: 'tốt' } })
    expect(merged.dialogue).toBe(dialogue)
  })
  it('adds the questions only with a new dialogue, leaving out those already there', () => {
    const now = lesson({ questions: [question('Có sẵn')] })
    expect(mergeMissing(now, made, ['dialogue']).lesson.questions.map((q) => q.prompt.vi)).toEqual(['Có sẵn', 'Ai chào?'])
    expect(mergeMissing(now, made, ['sentences']).lesson.questions).toEqual(now.questions)
  })
  it('skips a part that was not asked for or that the AI left empty', () => {
    const { added } = mergeMissing(lesson(), lesson({ sentences: [sentence('好', 'tốt')] }), ['vocab', 'sentences'])
    expect(added).toEqual(['sentences'])
  })
  it('copies Korean vocab', () => {
    const vocab = [{ text: '꽃', meaning: { vi: 'hoa' } }]
    expect(mergeMissing(lesson({ vocab: [] }), lesson({ vocab }), ['vocab']).lesson.vocab).toEqual(vocab)
  })
})

describe('composeBrief and addedNote', () => {
  it('says the level, what the lesson has and what to write', () => {
    const brief = composeBrief(lesson({ sentences: [sentence('我爱你', 'Tôi yêu bạn')] }), { level: 2, need: ['sentences'], words: ['爱'] })
    expect(brief).toContain('Trình độ: 2')
    expect(brief).toContain('爱')
    expect(brief).toContain('我爱你 — Tôi yêu bạn')
    expect(brief).toContain('Cần soạn: câu mẫu')
  })
  it('names the parts and where they came from', () => {
    expect(addedNote(['vocab', 'dialogue'], false)).toBe('Bổ sung bởi AI (AI tự soạn, không theo sách): từ mới, hội thoại')
    expect(addedNote(['sentences'], true)).toBe('Bổ sung bởi AI (theo sách): câu mẫu')
  })
})

describe('mergeMissing for Korean', () => {
  it('adds the words the new dialogue points at, with the meanings the AI gave', () => {
    const now = { id: 'l1', title: { vi: 'B' }, words: [], vocab: [{ text: '영화', meaning: { vi: 'phim' } }], grammar: [], sentences: [], dialogue: null, questions: [] } as LessonContent
    const said = { words: [{ text: '주말에', base: '주말' }, { text: '공원에서', base: '공원' }, { text: '영화를', base: '영화' }], translation: { vi: 'x' } }
    const made = { ...now, vocab: [{ text: '주말', meaning: { vi: 'cuối tuần' } }], dialogue: { ...dialogue, paragraphs: [{ sentences: [said] }] } } as LessonContent
    expect(mergeMissing(now, made, ['dialogue']).lesson.vocab).toEqual([
      { text: '영화', meaning: { vi: 'phim' } },
      { text: '주말', meaning: { vi: 'cuối tuần' } },
      { text: '공원', meaning: { vi: '' } },
    ])
  })
})
