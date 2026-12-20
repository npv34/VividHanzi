import { describe, expect, it } from 'vitest'
import type { CourseContent, LessonContent } from '../../../../src/features/content/course.ts'
import type { ReadingContentSentence } from '../../../../src/features/content/reading.ts'
import { REVISE_LIMITS, reviseSize, type ReviseReply } from '../../../../supabase/functions/ai-fill/revise.ts'
import { text } from '../../text.ts'
import { applyChanges, lessonFields, lineOutcomes, planRevise, showChange, splitNote, toProposals, type Proposal, type ReviseCall } from './reviseFields.ts'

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
const propose = (l: LessonContent, changes: { id: string; value: string }[]) => toProposals(l, lessonFields(l).fields, changes.map((c) => ({ ...c, why: 'vì', lines: [] }))).proposals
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
  it('gives a line naming two lessons to both', () => {
    expect([...splitNote('Hội thoại 1: Chào và Hội thoại 1: Chào hỏi đều sai', lessons).own.keys()]).toEqual(['a', 'b'])
  })
  it('does not take a title inside another word, nor an empty title', () => {
    expect(splitNote('Ănh sai', [lesson('c', 'Ăn'), lesson('e', ' ')])).toEqual({ own: new Map(), general: ['Ănh sai'] })
  })
})

describe('planRevise', () => {
  it('asks once per chosen lesson, with its lines and the general ones', () => {
    const { calls } = planRevise(course(lesson('a', 'Chào'), lesson('b', 'Ăn')), 'Chào · Sai 1\nĂn · Sai 2\nChung', new Set(['b']))
    expect(calls.map((c) => [c.lessonId, c.lesson, c.note])).toEqual([['b', 'Ăn', ['Chung', 'Ăn · Sai 2']]])
  })
  it('splits a long lesson into requests the server takes, losing no field', () => {
    const long = lesson('a', 'Chào', { sentences: Array.from({ length: 60 }, () => s([w('他', 'tā')], 'x'.repeat(300))) })
    const { calls } = planRevise(course(long), 'Sai', new Set(['a']))
    expect(calls.length).toBeGreaterThan(1)
    expect(calls.every((c) => c.fields.length <= REVISE_LIMITS.fields && reviseSize(c.fields) <= REVISE_LIMITS.total)).toBe(true)
    expect(calls.flatMap((c) => c.fields)).toEqual(lessonFields(long).fields)
    expect(calls.map((c) => c.part)).toEqual(calls.map((_, i) => `${i + 1}/${calls.length}`))
    expect(planRevise(course(lesson('a', 'Chào')), 'Sai', new Set(['a'])).calls[0]).not.toHaveProperty('part')
    // Every part can check the questions against the dialogue
    expect(calls.every((c) => c.context?.join() === '王: 我说中文。')).toBe(true)
    expect(planRevise(course(lesson('a', 'Chào')), 'Sai', new Set(['a'])).calls[0]).not.toHaveProperty('context')
  })
  it('says which lines of a too long note were not sent', () => {
    const { calls, notSent } = planRevise(course(lesson('a', 'Chào')), `${'a'.repeat(3000)}\n${'b'.repeat(3000)}`, new Set(['a']))
    expect(calls[0]!.note).toEqual(['a'.repeat(3000)])
    expect(notSent).toEqual(['b'.repeat(3000)])
  })
  it('sends a repeated line once', () => {
    expect(planRevise(course(lesson('a', 'Chào')), 'Sai\n- Sai', new Set(['a'])).calls[0]!.note).toEqual(['Sai'])
  })
  it('sends the whole note for a lesson chosen though no line names it', () => {
    expect(planRevise(course(lesson('a', 'Chào'), lesson('b', 'Ăn')), 'AI soát thấy:\n- Chào · Sai', new Set(['b'])).calls[0]!.note).toEqual(['Chào · Sai'])
    const note = 'Bài 1 và Bài 2 đều sai pinyin\nThông tin khoá học · Sai'
    expect(planRevise(course(lesson('a', 'Bài 1'), lesson('b', 'Bài 2')), note, new Set(['b'])).calls[0]!.note).toEqual(note.split('\n'))
  })
  it('leaves out a question whose options are too long for the server', () => {
    const long = lesson('a', 'Chào', { questions: [{ prompt: { vi: 'Ai?' }, options: [{ vi: 'A' }, { vi: 'x'.repeat(2001) }], answer: 0 }] })
    expect(lessonFields(long).fields.some((f) => f.id === 'q0:answer')).toBe(false)
  })
})

describe('lineOutcomes', () => {
  const call = (note: string[], lessonTitle = 'Chào'): ReviseCall => ({ lessonId: lessonTitle, lesson: lessonTitle, note, fields: [] })
  const answer = (c: ReviseCall, lines: ReviseReply['lines'], proposed: number[] = [], dropped: number[] = []) => ({ call: c, reply: { changes: [], lines }, proposals: proposed.map((n) => ({ lines: [n] }) as Proposal), dropped: dropped.map((n) => ({ lines: [n] })) })
  const note = ['L1', 'L2', 'L3', 'L4', 'L5']
  const not = (...lines: number[]) => lines.map((line) => ({ line, status: 'not_here' as const, why: 'không thấy' }))
  const ok = (line: number) => ({ line, status: 'ok' as const, why: 'Đang đúng.' })
  const manual = (line: number, why: string) => ({ line, status: 'manual' as const, why })

  it('says once what became of each line, whichever part had it', () => {
    expect(lineOutcomes([answer(call(note), [...not(2, 3, 4), ok(5)], [1]), answer(call(note), [...not(1, 4, 5), manual(3, 'Thiếu hội thoại.')], [2])], [])).toEqual([
      { text: 'L3', status: 'manual', why: 'Thiếu hội thoại.' },
      { text: 'L4', status: 'not_found', why: '' },
      { text: 'L5', status: 'ok', why: 'Đang đúng.' },
    ])
  })

  it('a proposal in one place does not hide what is left in another', () => {
    const a = answer(call(['L1'], 'A'), [], [1])
    expect(lineOutcomes([a, answer(call(['L1'], 'B'), [manual(1, 'Chưa có hội thoại.')])], [])).toEqual([{ text: 'L1', status: 'manual', why: 'B: Chưa có hội thoại.' }])
    expect(lineOutcomes([a], [call(['L1'], 'B')])).toEqual([{ text: 'L1', status: 'unread', why: '' }])
    expect(lineOutcomes([a, answer(call(['L1'], 'B'), not(1))], [])).toEqual([])
  })

  it('gives every reason for work by hand, with its lesson', () => {
    expect(lineOutcomes([answer(call(['L1'], 'A'), [manual(1, 'Một.')]), answer(call(['L1'], 'B'), [manual(1, 'Hai.')])], [])[0]!.why).toBe('A: Một. B: Hai.')
  })

  it('is settled only once all of it was read, and by usable answers', () => {
    expect(lineOutcomes([answer(call(['L1']), [ok(1)])], [call(['L1'])])[0]!.status).toBe('unread')
    // The dropped proposal is listed itself, with its line
    expect(lineOutcomes([answer(call(['L1'], 'A'), [ok(1)]), answer(call(['L1'], 'B'), [], [], [1])], [])).toEqual([])
  })

  it('a line AI said nothing about is not found', () => {
    expect(lineOutcomes([answer(call(['L1']), [])], [])).toEqual([{ text: 'L1', status: 'not_found', why: '' }])
  })
})

it('proposals, used or not, keep the lines they answer', () => {
  const l = lesson('a', 'Chào')
  const { proposals, dropped } = toProposals(l, lessonFields(l).fields, [{ id: 'title', value: 'Mới', why: '', lines: [2] }, { id: 's0:words', value: '他=ta1 | 李=lǐ | 贵=guì | 。', why: 'Sai pinyin', lines: [1] }])
  expect(proposals[0]!.lines).toEqual([2])
  expect(dropped).toEqual([{ label: text.course.revise.words('Câu mẫu 1'), value: '他=ta1 | 李=lǐ | 贵=guì | 。', why: 'Sai pinyin', lines: [1] }])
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

  it('rebuilds a changed sentence: new pinyin, the translation and the meanings kept', () => {
    const { lesson: next } = change(lesson('a', 'Chào', { sentences: [s([w('我', 'wǒ', 'tôi'), w('不', 'bú', 'không'), w('是', 'shì')], 'Dịch')] }), [{ id: 's0:zh', value: '我不来' }])
    expect(next.sentences[0]).toEqual(s([w('我', 'x', 'tôi'), w('不', 'x', 'không'), w('来', 'x')], 'Dịch'))
  })

  it('keeps no meaning a repeated word had only once, and the old pinyin only where there is no new one', () => {
    const l2 = lesson('a', 'Chào', { sentences: [s([w('他', 'tā'), w('还', 'hái', 'vẫn'), w('没', 'méi'), w('还', 'huán', 'trả'), w('书', 'shū')])] })
    const { course: next } = applyChanges(course(l2), propose(l2, [{ id: 's0:zh', value: '她还没还书' }]), (zh) => s([...zh].map((c) => w(c)), ''))
    expect(next.chapters[0]!.lessons[0]!.sentences[0]!.words).toEqual([w('她'), w('还'), w('没', 'méi'), w('还'), w('书', 'shū')])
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

  describe('a question with several changes', () => {
    const q = (options: string[], answer: number) => lesson('a', 'Chào', { questions: [{ prompt: { vi: 'Ai?' }, options: options.map((vi) => ({ vi })), answer }] })
    const after = (l3: LessonContent, changes: { id: string; value: string }[], only?: string[]) => {
      const proposals = propose(l3, changes).filter((p) => !only || only.includes(p.fieldId))
      const { course: next, applied, skipped } = applyChanges(course(l3), proposals, build)
      const { options, answer } = next.chapters[0]!.lessons[0]!.questions[0]!
      return { options: options.map((o) => o.vi).join(), answer: options[answer]!.vi, applied: applied.length, skipped: skipped.length }
    }
    const moved = [{ id: 'q0:o1', value: 'D' }, { id: 'q0:o2', value: 'B' }, { id: 'q0:answer', value: 'B' }]
    it('the answer is the option that reads so in the end', () => {
      expect(after(q(['A', 'B', 'C'], 0), moved)).toEqual({ options: 'A,D,B', answer: 'B', applied: 3, skipped: 0 })
    })
    it('an answer whose option was not accepted is skipped', () => {
      expect(after(q(['A', 'B', 'C'], 0), [{ id: 'q0:o1', value: 'X' }, { id: 'q0:answer', value: 'X' }], ['q0:answer'])).toEqual({ options: 'A,B,C', answer: 'A', applied: 0, skipped: 1 })
    })
    it('follows the right answer when its text moves to another option', () => {
      expect(after(q(['A', 'B', 'C'], 0), [{ id: 'q0:o0', value: 'D' }, { id: 'q0:o2', value: 'A' }])).toMatchObject({ options: 'D,B,A', answer: 'A' })
    })
    it('warns on a change to the right answer', () => {
      expect(propose(q(['A', 'B'], 0), [{ id: 'q0:o0', value: 'D' }, { id: 'q0:o1', value: 'E' }]).map((p) => p.warning)).toEqual([text.course.revise.isAnswer, undefined])
    })
    it('checks repeats on the finished question', () => {
      expect(after(q(['A', 'B', 'C'], 2), [{ id: 'q0:o0', value: 'B' }, { id: 'q0:o1', value: 'D' }])).toMatchObject({ options: 'B,D,C', answer: 'C', applied: 2 })
      expect(after(q(['A', 'B'], 0), [{ id: 'q0:o1', value: 'a ' }, { id: 'q0:prompt', value: 'Là ai?' }])).toMatchObject({ options: 'A,B', applied: 1, skipped: 1 })
    })
    it('can mend a question that repeats already', () => {
      expect(after(q(['A', 'B', 'B'], 0), [{ id: 'q0:prompt', value: 'Là ai?' }, { id: 'q0:o2', value: 'C' }])).toMatchObject({ options: 'A,B,C', applied: 2 })
      expect(after(q(['B', 'B', 'B'], 0), [{ id: 'q0:o2', value: 'C' }])).toMatchObject({ options: 'B,B,C', applied: 1 })
    })
  })

  describe('a sentence with one word twice', () => {
    const twice = [w('他', 'tā'), { text: '还', pinyin: 'hái', meaning: { vi: 'vẫn', en: 'still' } }, w('没', 'méi'), { text: '还', pinyin: 'huán', meaning: { vi: 'trả', en: 'return' } }, w('书', 'shū')]
    const l5 = (blank?: number) => lesson('a', 'Chào', { sentences: [{ ...s(twice), ...(blank !== undefined && { blank }) }] })
    it('keeps the meaning of each when split again', () => {
      const { lesson: next } = change(l5(), [{ id: 's0:words', value: '他=tā=anh ấy | 还=hái=vẫn | 没=méi | 还=huán=trả | 书=shū' }])
      expect(next.sentences[0]!.words).toEqual([w('他', 'tā', 'anh ấy'), ...twice.slice(1)])
    })
    it('takes the meaning of the word in that place, not of its namesake', () => {
      const { lesson: next } = change(l5(), [{ id: 's0:words', value: '他=tā | 还没=hái méi=vẫn chưa | 还=huán=trả | 书=shū' }])
      expect(next.sentences[0]!.words[2]).toEqual(twice[3])
    })
    it('warns that rewriting loses its meanings, and does not guess the blank', () => {
      const [p] = propose(l5(), [{ id: 's0:zh', value: '他没还书' }])
      expect(p!.warning).toBe(text.course.revise.losesMeaning('还'))
      const blank = propose(l5(1), [{ id: 's0:zh', value: '他没还书' }])
      expect(blank[0]!.warning).toContain(text.course.revise.losesBlank('还'))
      expect(applyChanges(course(l5(1)), blank, build).lostBlanks).toEqual(blank)
      expect(change(l5(1), [{ id: 's0:words', value: '他=tā=anh ấy | 还=hái=vẫn | 没=méi | 还=huán=trả | 书=shū' }]).lesson.sentences[0]!.blank).toBe(1)
    })
  })

  it('says when a blank will be lost, before and after', () => {
    const l4 = lesson('a', 'Chào', { sentences: [{ ...l.sentences[0]!, blank: 1 }] })
    const lost = propose(l4, [{ id: 's0:words', value: '他=tā | 李贵=lǐ guì | 。' }])
    expect(lost[0]!.warning).toBe(text.course.revise.losesBlank('李'))
    expect(applyChanges(course(l4), lost, build).lostBlanks).toEqual(lost)
    expect(propose(l4, [{ id: 's0:zh', value: '他叫王贵。' }])[0]!.warning).toBe(text.course.revise.losesBlank('李'))
    const kept = propose(l4, [{ id: 's0:zh', value: '他叫李贵。' }])
    expect(kept[0]!.warning).toBeUndefined()
    expect(applyChanges(course(l4), kept, build).lostBlanks).toEqual([])
  })

  it('shows a split as it will be saved: an omitted meaning stays, and no change is no proposal', () => {
    const [p] = propose(l, [{ id: 'p0-0:words', value: '我=wǒ|说=shuō|中文=zhōng wén|。' }])
    expect(p!.to).toBe('我=wǒ=tôi | 说=shuō | 中文=zhōng wén | 。')
    expect(propose(l, [{ id: 's0:words', value: '他=tā|李=lǐ|贵=guì|。' }])).toEqual([])
  })

  it('keeps Latin text as it is: no joined names, and a Latin speaker may be renamed', () => {
    const tom = lesson('a', 'Chào', { sentences: [s([w('我', 'wǒ'), w('叫', 'jiào'), w(' Tom Smith'), w('。')]), s([w('Tom')])] })
    expect(propose(tom, [{ id: 's0:words', value: '我=wǒ | 叫=jiào | Tom | Smith | 。' }])).toEqual([])
    expect(propose(tom, [{ id: 's1:zh', value: 'Lisa' }])).toHaveLength(1)
    const stray = lesson('a', 'Chào', { sentences: [s([w('觉', 'jué'), w(' '), w('得中', 'de zhōng'), w('文', 'wén')])] })
    expect(change(stray, [{ id: 's0:words', value: '觉得=jué de | 中文=zhōng wén' }]).lesson.sentences[0]!.words).toEqual([w('觉得', 'jué de'), w('中文', 'zhōng wén')])
  })

  it('lists what AI proposed but cannot be used', () => {
    const { dropped } = toProposals(l, lessonFields(l).fields, [{ id: 's0:words', value: '他=ta1 | 李=lǐ | 贵=guì | 。', why: '', lines: [] }, { id: 's0:zh', value: '我叫 (Wǒ jiào) 李贵', why: '', lines: [] }, { id: 'nope', value: 'x', why: '', lines: [] }])
    expect(dropped.map((d) => d.label)).toEqual([text.course.revise.words('Câu mẫu 1'), text.course.revise.zh('Câu mẫu 1')])
  })

  it('puts a text of several lines on one', () => {
    expect(propose(l, [{ id: 's0:vi', value: 'Anh ấy\n tên Quý ạ.' }])[0]!.to).toBe('Anh ấy tên Quý ạ.')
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

describe('Korean lessons', () => {
  const koLesson: LessonContent = {
    id: 'k1', title: { vi: 'Chào' }, words: [], vocab: [{ text: '사과', meaning: { vi: 'táo' } }], grammar: [],
    sentences: [{ words: [{ text: '사과를', base: '사과' }, { text: ' ' }, { text: '먹어요' }, { text: '.' }], translation: { vi: 'Ăn táo.' } }],
    dialogue: null, questions: [],
  }
  const koCourse: CourseContent = { title: { vi: 'K' }, description: { vi: '' }, level: null, language: 'ko', chapters: [{ id: 'c', title: { vi: 'C' }, lessons: [koLesson] }] }

  it('offer the vocabulary meanings and the Korean sentence, and no word split', () => {
    const ids = lessonFields(koLesson).fields.map((f) => f.id)
    expect(ids).toContain('v:사과')
    expect(ids).toContain('s0:zh')
    expect(ids.some((id) => id.endsWith(':words'))).toBe(false)
    expect(lessonFields(koLesson).fields.find((f) => f.id === 's0:zh')!.value).toBe('사과를 먹어요.')
  })

  it('are asked in Korean terms', () => {
    const { calls } = planRevise(koCourse, 'Chào: sai nghĩa', new Set(['k1']))
    expect(calls[0]).toMatchObject({ language: 'ko' })
  })

  it('apply a new meaning, and rebuild a Korean sentence with its spaces and bases', () => {
    const proposals: Proposal[] = [
      { lessonId: 'k1', fieldId: 'v:사과', kind: 'vi', from: 'táo', to: 'quả táo', why: '', lines: [1] } as Proposal,
      { lessonId: 'k1', fieldId: 's0:zh', kind: 'zh', from: '사과를 먹어요.', to: '사과를 좋아해요.', why: '', lines: [1] } as Proposal,
    ]
    const { course } = applyChanges(koCourse, proposals, () => { throw new Error('no Chinese build for Korean') })
    const lesson = course.chapters[0]!.lessons[0]!
    expect(lesson.vocab).toEqual([{ text: '사과', meaning: { vi: 'quả táo' } }])
    expect(lesson.sentences[0]!.words).toEqual([{ text: '사과를', base: '사과' }, { text: ' ' }, { text: '좋아해요' }, { text: '.' }])
    expect(lesson.sentences[0]!.translation).toEqual({ vi: 'Ăn táo.' })
  })
})

describe('Korean lessons told by the course, not by a vocabulary list', () => {
  const noVocab: LessonContent = {
    id: 'k2', title: { vi: 'Giảng' }, words: [], grammar: [],
    sentences: [{ words: [{ text: '안녕' }], translation: { vi: 'Chào' } }],
    dialogue: null, questions: [], lecture: [{ type: 'say', text: { vi: 'x' }, examples: [] }],
  }
  const course: CourseContent = { title: { vi: 'K' }, description: { vi: '' }, level: null, language: 'ko', chapters: [{ id: 'c', title: { vi: 'C' }, lessons: [noVocab] }] }

  it('sends no word split for a Korean lesson that has no vocabulary yet', () => {
    const { calls } = planRevise(course, 'Giảng: sai', new Set(['k2']))
    expect(calls[0]!.fields.some((f) => f.kind === 'words')).toBe(false)
  })

  it('rebuilds its sentence the Korean way', () => {
    const p = { lessonId: 'k2', fieldId: 's0:zh', kind: 'zh', from: '안녕', to: '안녕 하세요', why: '', lines: [1] } as unknown as Proposal
    const { course: next } = applyChanges(course, [p], () => { throw new Error('no Chinese build for Korean') })
    expect(next.chapters[0]!.lessons[0]!.sentences[0]!.words.map((w) => w.text)).toEqual(['안녕', ' ', '하세요'])
  })

  it('sends a word written twice once', () => {
    const twice: LessonContent = { ...noVocab, vocab: [{ text: '배', meaning: { vi: 'lê' } }, { text: '배', meaning: { vi: 'thuyền' } }] }
    const { calls } = planRevise({ ...course, chapters: [{ id: 'c', title: { vi: 'C' }, lessons: [twice] }] }, 'Giảng: sai', new Set(['k2']))
    expect(calls[0]!.fields.filter((f) => f.id === 'v:배')).toHaveLength(1)
  })
})

describe('Korean proposals', () => {
  it('drop a Korean sentence rewritten out of Hangul', () => {
    const lesson: LessonContent = { id: 'k1', title: { vi: 'B' }, words: [], vocab: [], grammar: [], sentences: [{ words: [{ text: '안녕' }], translation: { vi: 'Chào' } }], dialogue: null, questions: [] }
    const fields = lessonFields(lesson, true).fields
    const { proposals } = toProposals(lesson, fields, [
      { id: 's0:zh', value: 'annyeong', why: 'x', lines: [1] },
      { id: 's0:zh', value: '你好', why: 'x', lines: [1] },
    ])
    expect(proposals).toEqual([])
    expect(toProposals(lesson, fields, [{ id: 's0:zh', value: '안녕하세요', why: 'x', lines: [1] }]).proposals).toHaveLength(1)
  })
})
})
