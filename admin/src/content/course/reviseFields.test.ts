import { describe, expect, it } from 'vitest'
import type { CourseContent, LessonContent } from '../../../../src/features/content/course.ts'
import type { ReadingContentSentence } from '../../../../src/features/content/reading.ts'
import { REVISE_LIMITS, reviseSize } from '../../../../supabase/functions/ai-fill/revise.ts'
import { applyChanges, lessonFields, planRevise, showChange, splitNote, toProposals, type Proposal } from './reviseFields.ts'

const w = (text: string, pinyin?: string, vi?: string) => ({ text, ...(pinyin && { pinyin }), ...(vi && { meaning: { vi } }) })
const s = (words: ReturnType<typeof w>[], vi = 'dịch'): ReadingContentSentence => ({ words, translation: { vi } })
const lesson = (id: string, title: string, over: Partial<LessonContent> = {}): LessonContent => ({
  id, title: { vi: title }, words: ['word:你好'], meanings: { 'word:你好': { vi: 'xin chào' } }, grammar: [],
  sentences: [s([w('他', 'tā'), w('李', 'lǐ'), w('贵', 'guì'), w('。')], 'Anh ấy tên Quý.')],
  dialogue: {
    title: s([w('你好', 'nǐ hǎo')]), level: null, tags: [], questions: [], vocabulary: [],
    paragraphs: [{ speaker: s([w('王', 'wáng', 'Vương')]), sentences: [s([w('我', 'wǒ', 'tôi'), w('说中', 'shuō zhōng', 'nói tiếng'), w('文', 'wén', 'Trung'), w('。')])] }],
  },
  questions: [{ prompt: { vi: 'Ai?' }, options: [{ vi: 'A' }, { vi: 'B' }], answer: 0 }],
  ...over,
})
const course = (...lessons: LessonContent[]): CourseContent => ({ title: { vi: 'K' }, description: { vi: '' }, level: 1, chapters: [{ id: 'c', title: { vi: 'C' }, lessons }] })
const build = (zh: string) => s([...zh].map((c) => w(c, /\p{Script=Han}/u.test(c) ? 'x' : undefined)), '')
const propose = (l: LessonContent, changes: { id: string; value: string }[]) => toProposals(l, lessonFields(l).fields, changes.map((c) => ({ ...c, why: 'vì' })))
/** Applies AI's changes to the one-lesson course and returns the lesson. */
const change = (l: LessonContent, changes: { id: string; value: string }[]) => {
  const { course: next, applied, skipped } = applyChanges(course(l), propose(l, changes), build)
  return { lesson: next.chapters[0]!.lessons[0]!, applied: applied.length, skipped: skipped.length }
}

describe('lessonFields', () => {
  it('names every part of a lesson', () => {
    expect(lessonFields(lesson('a', 'Chào')).fields.map((f) => [f.id, f.kind, f.value])).toEqual([
      ['title', 'vi', 'Chào'],
      ['m:word:你好', 'vi', 'xin chào'],
      ['s0:zh', 'zh', '他李贵。'], ['s0:words', 'words', '他=tā | 李=lǐ | 贵=guì | 。'], ['s0:vi', 'vi', 'Anh ấy tên Quý.'],
      ['title:zh', 'zh', '你好'], ['title:words', 'words', '你好=nǐ hǎo'], ['title:vi', 'vi', 'dịch'],
      ['p0-speaker:zh', 'zh', '王'], ['p0-speaker:words', 'words', '王=wáng=Vương'], ['p0-speaker:vi', 'vi', 'dịch'],
      ['p0-0:zh', 'zh', '我说中文。'], ['p0-0:words', 'words', '我=wǒ=tôi | 说中=shuō zhōng=nói tiếng | 文=wén=Trung | 。'], ['p0-0:vi', 'vi', 'dịch'],
      ['q0:prompt', 'vi', 'Ai?'], ['q0:o0', 'vi', 'A'], ['q0:o1', 'vi', 'B'], ['q0:answer', 'answer', 'A'],
    ])
  })

  it('reports a field that is too long to send', () => {
    const { fields, tooLong } = lessonFields(lesson('a', 'Chào', { sentences: [s([w('他', 'tā')], 'x'.repeat(2001))] }))
    expect(fields.some((f) => f.id === 's0:vi')).toBe(false)
    expect(tooLong).toHaveLength(1)
  })
})

describe('splitNote', () => {
  const lessons = [lesson('a', 'Hội thoại 1: Chào'), lesson('b', 'Hội thoại 1: Chào hỏi'), lesson('c', 'Ăn'), lesson('d', 'Ăn')]
  it('gives a line to the lesson it starts with, the longest title first, and to both of two with one title', () => {
    const { own, general } = splitNote('AI soát thấy:\n- Hội thoại 1: Chào · Sai 1\n- Hội thoại 1: Chào hỏi · Sai 2\n- Ăn · Sai 3\n\nXem lại pinyin', lessons)
    expect([...own]).toEqual([['a', ['Hội thoại 1: Chào · Sai 1']], ['b', ['Hội thoại 1: Chào hỏi · Sai 2']], ['c', ['Ăn · Sai 3']], ['d', ['Ăn · Sai 3']]])
    expect(general).toEqual(['Xem lại pinyin'])
  })
  it('does not take a title inside another word, nor an empty title', () => {
    expect(splitNote('Ănh sai', [lesson('c', 'Ăn'), lesson('e', ' ')])).toEqual({ own: new Map(), general: ['Ănh sai'] })
  })
})

describe('planRevise', () => {
  it('asks once per chosen lesson, with its lines and the general ones', () => {
    const { calls } = planRevise(course(lesson('a', 'Chào'), lesson('b', 'Ăn')), 'Chào · Sai 1\nĂn · Sai 2\nChung', new Set(['b']))
    expect(calls.map((c) => [c.lessonId, c.lesson, c.note])).toEqual([['b', 'Ăn', 'Chung\nĂn · Sai 2']])
  })
  it('splits a long lesson into requests the server takes, losing no field', () => {
    const long = lesson('a', 'Chào', { sentences: Array.from({ length: 60 }, () => s([w('他', 'tā')], 'x'.repeat(300))) })
    const { calls } = planRevise(course(long), 'Sai', new Set(['a']))
    expect(calls.length).toBeGreaterThan(1)
    expect(calls.every((c) => c.fields.length <= REVISE_LIMITS.fields && reviseSize(c.fields) <= REVISE_LIMITS.total)).toBe(true)
    expect(calls.flatMap((c) => c.fields)).toEqual(lessonFields(long).fields)
    expect(calls.map((c) => c.part)).toEqual(calls.map((_, i) => `${i + 1}/${calls.length}`))
    expect(planRevise(course(lesson('a', 'Chào')), 'Sai', new Set(['a'])).calls[0]).not.toHaveProperty('part')
  })
  it('says which lines of a too long note were not sent', () => {
    const { calls, notSent } = planRevise(course(lesson('a', 'Chào')), `${'a'.repeat(3000)}\n${'b'.repeat(3000)}`, new Set(['a']))
    expect(calls[0]!.note).toBe('a'.repeat(3000))
    expect(notSent).toEqual(['b'.repeat(3000)])
  })
  it('has nothing to ask about a lesson the note does not touch', () => {
    expect(planRevise(course(lesson('a', 'Chào'), lesson('b', 'Ăn')), 'Chào · Sai', new Set(['b'])).calls).toEqual([])
  })
})

it('showChange shows only the words of a split that changed', () => {
  const p = { kind: 'words', from: '那=nà=vậy | 哪=nǎ=nào | 国人=guó rén=người nước | ？', to: '那=nà=vậy | 哪国=nǎ guó=nước nào | 人=rén | ？' } as Proposal
  expect(showChange(p)).toEqual({ from: '哪 nǎ (nào) · 国人 guó rén (người nước)', to: '哪国 nǎ guó (nước nào) · 人 rén' })
  expect(showChange({ ...p, to: '哪=nǎ=nào | 国人=guó rén=người nước | ？' })).toEqual({ from: '那 nà (vậy)', to: '' })
  expect(showChange({ ...p, kind: 'vi', from: 'a', to: 'b' })).toEqual({ from: 'a', to: 'b' })
})

describe('toProposals and applyChanges', () => {
  const l = lesson('a', 'Chào')

  it('changes texts, a meaning, a translation and a question', () => {
    const { lesson: next, applied } = change(l, [
      { id: 'title', value: 'Chào hỏi' }, { id: 'm:word:你好', value: 'chào bạn' }, { id: 's0:vi', value: 'Anh ấy tên là Lý Quý.' }, { id: 'p0-0:vi', value: 'Tôi nói tiếng Trung.' }, { id: 'q0:prompt', value: 'Là ai?' }, { id: 'q0:o1', value: 'C' },
    ])
    expect(applied).toBe(6)
    expect(next.title.vi).toBe('Chào hỏi')
    expect(next.meanings!['word:你好']!.vi).toBe('chào bạn')
    expect(next.sentences[0]!.translation.vi).toBe('Anh ấy tên là Lý Quý.')
    expect(next.dialogue!.paragraphs[0]!.sentences[0]!.translation.vi).toBe('Tôi nói tiếng Trung.')
    expect(next.questions[0]).toMatchObject({ prompt: { vi: 'Là ai?' }, options: [{ vi: 'A' }, { vi: 'C' }] })
  })

  it('rebuilds a changed sentence, keeping its translation and the pinyin and meaning of words still there', () => {
    const { lesson: next } = change(l, [{ id: 's0:zh', value: '他叫李贵。' }])
    expect(next.sentences[0]).toEqual(s([w('他', 'tā'), w('叫', 'x'), w('李', 'lǐ'), w('贵', 'guì'), w('。')], 'Anh ấy tên Quý.'))
  })

  it('splits words again, and drops a blank that no longer points at the same word', () => {
    const { lesson: next } = change(l, [{ id: 'p0-0:words', value: '我=wǒ=tôi | 说=shuō=nói | 中文=zhōng wén=tiếng Trung | 。' }])
    expect(next.dialogue!.paragraphs[0]!.sentences[0]!.words).toEqual([w('我', 'wǒ', 'tôi'), w('说', 'shuō', 'nói'), w('中文', 'zhōng wén', 'tiếng Trung'), w('。')])
    const blank = (n: number) => lesson('a', 'Chào', { sentences: [{ ...l.sentences[0]!, blank: n }] })
    const again = (n: number) => change(blank(n), [{ id: 's0:words', value: '他=tā | 李贵=lǐ guì | 。' }]).lesson.sentences[0]!.blank
    expect([again(0), again(2)]).toEqual([0, undefined])
  })

  it('refuses a split that changes the sentence, has wrong syllables or no pinyin', () => {
    for (const value of ['他=tā | 叫=jiào | 李=lǐ | 贵=guì | 。', '他=tā | 李贵=lǐ | 。', '他=tā | 李贵 | 。', '']) expect(propose(l, [{ id: 's0:words', value }])).toEqual([])
  })

  it('refuses a Chinese sentence with no hanzi, and an unknown answer', () => {
    expect(propose(l, [{ id: 's0:zh', value: 'Ta jiao Li Gui' }, { id: 'q0:answer', value: 'D' }, { id: 'nope', value: 'x' }])).toEqual([])
  })

  it('sets the answer, also to an option changed in the same reply', () => {
    expect(change(l, [{ id: 'q0:answer', value: 'B' }]).lesson.questions[0]!.answer).toBe(1)
    const both = change(l, [{ id: 'q0:o1', value: 'C' }, { id: 'q0:answer', value: 'C' }])
    expect(both.lesson.questions[0]).toMatchObject({ options: [{ vi: 'A' }, { vi: 'C' }], answer: 1 })
    expect(both.skipped).toBe(0)
  })

  it('skips an option that would repeat another', () => {
    expect(change(l, [{ id: 'q0:o1', value: 'a ' }])).toMatchObject({ applied: 0, skipped: 1 })
  })

  it('a changed sentence wins over its new split', () => {
    expect(propose(l, [{ id: 's0:words', value: '他=tā | 李贵=lǐ guì | 。' }, { id: 's0:zh', value: '他叫李贵。' }]).map((p) => p.fieldId)).toEqual(['s0:zh'])
  })

  it('skips what was edited meanwhile and applies the rest', () => {
    const proposals = propose(l, [{ id: 'title', value: 'Mới' }, { id: 's0:vi', value: 'Mới' }])
    const edited = course({ ...l, title: { vi: 'Đã sửa tay' } })
    const { course: next, applied, skipped } = applyChanges(edited, proposals, build)
    expect([applied.length, skipped.length]).toEqual([1, 1])
    expect(next.chapters[0]!.lessons[0]).toMatchObject({ title: { vi: 'Đã sửa tay' }, sentences: [{ translation: { vi: 'Mới' } }] })
    expect(applyChanges(course(), proposals, build)).toMatchObject({ applied: [], skipped: proposals })
  })
})
