import { describe, expect, it } from 'vitest'
import { seededRandom } from '../../lib/random.ts'
import type { LessonContent, LessonSentence } from '../content/course.ts'
import type { LectureBlock } from '../content/lecture.ts'
import type { StudyItem, StudyItemId } from '../dictionary/studyItem.ts'
import type { GrammarNote } from '../grammar/types.ts'
import { dictionaryMeanings, type MeaningResolver } from '../meanings/resolveMeaning.ts'
import { buildLessonSteps, canTestOut, quizSteps, TEST_OUT_QUESTIONS, type LessonStep } from './steps.ts'

const WORDS: [string, string, string, string][] = [
  ['a', '他', 'tā', 'he'], ['b', '爱', 'ài', 'love'], ['c', '吃', 'chī', 'eat'], ['d', '大', 'dà', 'big'],
  ['e', '好', 'hǎo', 'good'], ['f', '书', 'shū', 'book'], ['g', '水', 'shuǐ', 'water'], ['h', '茶', 'chá', 'tea'],
  ['i', '狗', 'gǒu', 'dog'], ['j', '猫', 'māo', 'cat'], ['k', '山', 'shān', 'mountain'], ['l', '花', 'huā', 'flower'], ['m', '她', 'tā', 'she'],
]
const items = new Map<string, StudyItem>(
  WORDS.map(([id, hanzi, pinyin, meaning]) => [
    `word:${id}`,
    { kind: 'word', entry: { id, hanzi, pinyin, meanings: { en: [meaning] } } } as unknown as StudyItem,
  ]),
)
items.set('word:nomean', { kind: 'word', entry: { id: 'nomean', hanzi: '无', pinyin: 'wú', meanings: { en: [] } } } as unknown as StudyItem)
const pool = [...items.values()]
const ids = (n: number) => WORDS.slice(0, n).map(([id]) => `word:${id}` as StudyItemId)

const sentence = (texts: string[], blank?: number): LessonSentence => ({
  words: texts.map((text) => ({ text })),
  translation: { vi: 'x' },
  ...(blank === undefined ? {} : { blank }),
})
const note = { id: 'g1', word: '', title: 'g' } as unknown as GrammarNote

const full: LessonContent = {
  id: 'l1',
  title: { vi: 't' },
  words: ids(6),
  grammar: ['g1', 'missing'],
  sentences: [sentence(['他', '爱', '吃', '。'], 1), sentence(['他', '大']), sentence(['好', '书'])],
  dialogue: { title: { words: [], translation: { vi: '' } }, level: null, tags: [], paragraphs: [], questions: [], vocabulary: [] },
  questions: [{ prompt: { vi: 'q' }, options: [{ vi: 'a' }, { vi: 'b' }], answer: 0 }],
}

const run = (lesson: LessonContent, canSpeak = true, seed = 1, canRecord = false): LessonStep[] =>
  buildLessonSteps(lesson, {
    items: (id) => items.get(id),
    grammar: (slug) => (slug === 'g1' || slug === 'g2' ? note : undefined),
    pool,
    canSpeak,
    canRecord,
    random: seededRandom(seed),
    meanings: dictionaryMeanings,
  })
const kinds = (steps: LessonStep[]) => new Set(steps.map((s) => s.kind))
const lessonTypes = (steps: LessonStep[]) => steps.flatMap((s) => (s.kind === 'lesson' || s.kind === 'practice' ? [s.exercise.type] : []))

describe('buildLessonSteps', () => {
  it('gives a Korean lesson a writing step and, with a microphone, a speaking one', () => {
    const koreanItems = new Map<string, StudyItem>(
      [['사과', 'apple'], ['꽃', 'flower']].map(([hanzi, en]) => [`word:${hanzi}`, { kind: 'word', entry: { id: hanzi, hanzi, pinyin: '', meanings: { en: [en] } } } as unknown as StudyItem]),
    )
    const korean = { ...full, words: ['word:사과', 'word:꽃'] as StudyItemId[], grammar: [], sentences: [sentence(['꽃이', ' ', '예뻐요', '.'])] }
    const steps = buildLessonSteps(korean, { items: (id) => koreanItems.get(id), grammar: () => undefined, pool: [...koreanItems.values()], canSpeak: true, canRecord: true, random: seededRandom(1), meanings: dictionaryMeanings })
    expect(steps.find((s) => s.kind === 'writing')).toMatchObject({ item: { entry: { hanzi: '사과' } } })
    expect(kinds(steps)).toContain('speak')
  })
  it('matches the words just taught, never one still to come', () => {
    const taught = new Set<string>()
    const matched = new Set<string>()
    for (const step of run({ ...full, id: 'l1~v1', words: ids(8) })) {
      if (step.kind === 'intro') taught.add(step.item.entry.id)
      if (step.kind !== 'practice' || step.exercise.type !== 'match-meaning') continue
      for (const { entry } of step.exercise.items) {
        expect(taught).toContain(entry.id)
        matched.add(entry.id)
      }
    }
    // Every word gets an exercise, the last ones too
    expect(matched.size).toBe(8)
  })
  it('is deterministic for the same seed', () => {
    expect(run(full, true, 7)).toEqual(run(full, true, 7))
  })
  it('builds every kind of step, at most 15, keeping every intro', () => {
    const steps = run({ ...full, words: ids(3), sentences: full.sentences.slice(0, 1) })
    expect(steps.length).toBeLessThanOrEqual(15)
    expect(steps.filter((s) => s.kind === 'intro')).toHaveLength(3)
    expect(run(full).filter((s) => s.kind === 'intro')).toHaveLength(6)
    expect(run(full).length).toBe(15)
    for (const kind of ['intro', 'grammar', 'practice', 'lesson', 'writing', 'dialogue']) expect(kinds(steps)).toContain(kind)
  })
  it('keeps the dialogue and grammar before dropping exercises', () => {
    const steps = run({ ...full, words: ids(12) })
    expect(steps).toHaveLength(12 + 9)
    expect(kinds(steps)).toContain('dialogue')
    expect(kinds(steps)).toContain('grammar')
  })
  it('keeps all intros when they alone exceed 15', () => {
    const many = { ...full, words: [...ids(12), ...ids(12)] }
    expect(run(many).filter((s) => s.kind === 'intro').length).toBe(24)
  })
  it('still keeps the dialogue, its questions and grammar when the words alone exceed 15 (textbook lessons)', () => {
    const steps = run({ ...full, words: [...ids(12), ...ids(12)] })
    expect(steps.length).toBe(24 + 9)
    expect(kinds(steps)).toContain('dialogue')
    expect(kinds(steps)).toContain('grammar')
    expect(lessonTypes(steps)).toContain('comprehension')
  })
  it('a question about the dialogue carries it, to read or hear again while answering', () => {
    const question = run(full).find((s) => s.kind === 'lesson' && s.exercise.type === 'comprehension')
    expect(question?.kind === 'lesson' && question.exercise.type === 'comprehension' && question.exercise.dialogue).toBe(full.dialogue)
  })
  it('has no listening step when canSpeak is false', () => {
    const steps = run(full, false)
    expect(lessonTypes(steps)).not.toContain('listen-choice')
    expect(steps.some((s) => s.kind === 'lesson' && s.exercise.type === 'sentence-order' && s.exercise.listen)).toBe(false)
  })
  it('draws drill options from the lesson words first, mixing words and characters, in the lesson language', () => {
    const char = (id: string, hanzi: string): StudyItem =>
      ({ kind: 'character', entry: { id, hanzi, pinyin: [id], meanings: { en: [`${id} en`] } } }) as unknown as StudyItem
    const local = [...ids(3).map((id) => items.get(id)!), char('wo', '我'), char('shi', '是')]
    const lessonIds = local.map((item) => (item.kind === 'word' ? `word:${item.entry.id}` : `char:${item.entry.id}`)) as StudyItemId[]
    const byId = new Map(lessonIds.map((id, i) => [id, local[i]!]))
    const vi: MeaningResolver = (item) =>
      local.includes(item) ? { text: `${item.entry.hanzi} vi`, source: 'set', lang: 'vi' } : dictionaryMeanings(item)
    const steps = buildLessonSteps({ ...full, words: lessonIds, sentences: [], grammar: [], dialogue: null, questions: [] }, {
      items: (id) => byId.get(id),
      grammar: () => undefined,
      pool: [...pool, ...local],
      canSpeak: true,
      random: seededRandom(3),
      meanings: vi,
    })
    const drills = steps.flatMap((s) => (s.kind === 'practice' || s.kind === 'lesson' ? [s.exercise] : []))
    expect(drills.length).toBeGreaterThan(0)
    for (const exercise of drills) {
      const options = 'options' in exercise ? exercise.options : 'items' in exercise ? exercise.items : []
      expect(options.every((option) => local.includes(option as StudyItem))).toBe(true)
      if ('meaningSource' in exercise) expect(exercise.meaningSource).toBe('set')
    }
  })
  it('gives at least one step for a lesson with only words', () => {
    const steps = run({ ...full, grammar: [], sentences: [], dialogue: null, questions: [], words: ids(1) })
    expect(steps.length).toBeGreaterThanOrEqual(1)
  })
  it('skips unknown grammar slugs and words missing from the dictionary', () => {
    const steps = run({ ...full, words: ['word:zzz' as StudyItemId, ...ids(2)] })
    expect(steps.filter((s) => s.kind === 'grammar')).toHaveLength(1)
    expect(steps.filter((s) => s.kind === 'intro')).toHaveLength(2)
  })
  it('a grammar part still has its blank exercise when no note resolves', () => {
    const lesson = { ...full, id: 'l1~g', grammar: ['missing'], sentences: [sentence(['他', '爱', '吃', '。'], 1)] }
    const steps = buildLessonSteps(lesson, {
      items: (id) => items.get(id),
      grammar: () => undefined,
      pool,
      canSpeak: true,
      canRecord: false,
      random: seededRandom(1),
      meanings: dictionaryMeanings,
    })
    expect(steps.some((s) => s.kind === 'lesson' && s.exercise.type === 'fill-blank')).toBe(true)
  })
  it('keeps the writing step when exercises are cut', () => {
    const steps = run({ ...full, words: ids(9) })
    expect(steps).toHaveLength(9 + 9)
    expect(kinds(steps)).toContain('writing')
  })
  it('falls back to listen-choice when the meaning drill cannot be built', () => {
    const only = { ...full, words: ['word:nomean' as StudyItemId], grammar: [], sentences: [], dialogue: null, questions: [] }
    const drills = (steps: LessonStep[]) => lessonTypes(steps.filter((s) => s.section !== 'check'))
    expect(drills(run(only, true))).toEqual(['listen-choice'])
    expect(drills(run(only, false))).toEqual([])
  })
  it('uses a different blank sentence for each grammar note', () => {
    const steps = run({ ...full, words: ids(4), dialogue: null, grammar: ['g1', 'g2'], sentences: full.sentences.slice(0, 2).map((s) => ({ ...s, blank: 1 })) })
    const blanks = steps.flatMap((s) => (s.kind === 'lesson' && s.exercise.type === 'fill-blank' ? [s.exercise.sentence] : []))
    expect(blanks).toHaveLength(2)
    expect(blanks[0]).not.toBe(blanks[1])
  })
  it('keeps teacher-written exercises in a normal 6-word lesson', () => {
    const steps = run(full)
    const types = lessonTypes(steps)
    expect(steps.length).toBeLessThanOrEqual(15)
    for (const type of ['fill-blank', 'sentence-order', 'comprehension']) expect(types).toContain(type)
    expect(kinds(steps)).toContain('dialogue')
    expect(kinds(steps)).toContain('grammar')
  })
  it('skips a comprehension question with duplicate options', () => {
    const questions = [{ prompt: { vi: 'q' }, options: [{ vi: 'Có' }, { vi: ' có ' }], answer: 0 }]
    expect(lessonTypes(run({ ...full, questions }))).not.toContain('comprehension')
  })
  it('gives listen sentence-orders no distractor tiles', () => {
    const steps = run({ ...full, words: ['word:a', 'word:m'] as StudyItemId[], sentences: [sentence(['他', '是', '老', '师'])] }, true)
    const listen = steps.flatMap((s) => (s.kind === 'lesson' && s.exercise.type === 'sentence-order' && s.exercise.listen ? [s.exercise] : []))
    expect(listen).toHaveLength(1)
    expect(listen[0]?.tiles).toHaveLength(4)
  })
  it('adds listen sentence-orders for at most 2 sentences', () => {
    const steps = run({ ...full, words: ids(1), grammar: [], dialogue: null, questions: [] })
    const orders = steps.flatMap((s) => (s.kind === 'lesson' && s.exercise.type === 'sentence-order' ? [s.exercise] : []))
    expect(orders.filter((o) => o.listen)).toHaveLength(2)
    expect(orders.filter((o) => !o.listen)).toHaveLength(3)
  })
})

describe('buildLessonSteps: a sentence heard, its meaning picked', () => {
  const meant = (texts: string[], vi: string): LessonSentence => ({ words: texts.map((text) => ({ text })), translation: { vi } })
  const mine = [meant(['他', '爱', '吃'], 'Anh ấy thích ăn'), meant(['好', '书'], 'Sách hay')]
  const around = { sentences: [[meant(['喝', '茶'], 'Uống trà'), meant(['大', '山'], 'Núi lớn')], []], grammar: [] }
  const build = (canSpeak: boolean, withAround = true) =>
    buildLessonSteps({ ...full, id: 'l1~v1', words: ids(2), grammar: [], sentences: mine }, {
      items: (id) => items.get(id), grammar: () => undefined, pool, canSpeak, random: seededRandom(1), meanings: dictionaryMeanings, ...(withAround && { around }),
    })

  it('asks the first sentence so before it is shown, in place of putting it in order by ear', () => {
    const asked = build(true).flatMap((s) => (s.kind === 'lesson' && 'sentence' in s.exercise ? [s.exercise] : []))
    expect(asked.map((e) => [e.type, e.sentence.translation.vi])).toEqual([
      ['listen-meaning', 'Anh ấy thích ăn'],
      ['sentence-order', 'Anh ấy thích ăn'],
      ['sentence-order', 'Sách hay'],
      ['sentence-order', 'Sách hay'],
    ])
  })
  it('is kept in a part full of words', () => {
    const steps = buildLessonSteps({ ...full, id: 'l1~v1', words: ids(8), grammar: [], sentences: mine }, { items: (id) => items.get(id), grammar: () => undefined, pool, canSpeak: true, random: seededRandom(1), meanings: dictionaryMeanings, around })
    expect(lessonTypes(steps)).toContain('listen-meaning')
  })
  it('without other sentences, or without a voice, the lesson is as before', () => {
    expect(lessonTypes(build(true, false))).not.toContain('listen-meaning')
    expect(build(true, false)).toHaveLength(build(true).length)
    expect(lessonTypes(build(false))).not.toContain('listen-meaning')
  })
})

describe('buildLessonSteps: the grammar behind a question', () => {
  const le = { id: 'le', word: '了', pinyin: 'le' } as GrammarNote
  const build = (patch: Partial<LessonContent>, grammar: string[] = []) =>
    buildLessonSteps({ ...full, sentences: [sentence(['他', '爱', '了'], 2), sentence(['好', '书'], 1)], ...patch }, {
      items: (id) => items.get(id), grammar: (slug) => (slug === 'le' ? le : undefined), pool, canSpeak: false, random: seededRandom(1), meanings: dictionaryMeanings, around: { sentences: [], grammar },
    }).flatMap((s) => (s.kind === 'lesson' && (s.exercise.type === 'fill-blank' || s.exercise.type === 'sentence-order') ? [[s.exercise.type, s.exercise.note?.id]] : []))

  it('goes with the questions whose sentence uses it', () => {
    const asked = build({ grammar: ['le'] })
    expect(asked).toContainEqual(['fill-blank', 'le'])
    expect(asked).toContainEqual(['fill-blank', undefined])
    expect(asked).toContainEqual(['sentence-order', 'le'])
  })
  it('a vocabulary part explains with the notes of its lesson', () => {
    expect(build({ id: 'l1~v1', grammar: [] }, ['le'])).toContainEqual(['sentence-order', 'le'])
  })
})

describe('buildLessonSteps: sections', () => {
  const ORDER = ['vocab', 'grammar', 'sentences', 'dialogue']

  it('labels each step with its section, in lesson order, with no check block', () => {
    const steps = run(full)
    const seen = steps.map((s) => ORDER.indexOf(s.section))
    expect(seen.every((i) => i >= 0)).toBe(true)
    expect(seen).toEqual([...seen].sort((a, b) => a - b))
    expect(steps.filter((s) => s.kind === 'intro').every((s) => s.section === 'vocab')).toBe(true)
    expect(steps.filter((s) => s.kind === 'grammar').every((s) => s.section === 'grammar')).toBe(true)
    expect(steps.filter((s) => s.kind === 'dialogue').every((s) => s.section === 'dialogue')).toBe(true)
  })
})

describe('buildLessonSteps: by part type', () => {
  const part = (suffix: string, lesson = full) => ({ ...lesson, id: `l1~${suffix}` })
  const sections = (steps: LessonStep[]) => steps.map((s) => s.section)

  it('a vocabulary part introduces its words and has no grammar, dialogue, speak or check', () => {
    const steps = run(part('v1'), true, 1, true)
    expect(kinds(steps)).toContain('intro')
    for (const k of ['grammar', 'dialogue', 'speak'] as const) expect(kinds(steps)).not.toContain(k)
    expect(sections(steps)).not.toContain('check')
  })

  it('a grammar part has the note and blank sentences, no intro', () => {
    const steps = run(part('g', { ...full, sentences: [full.sentences[0]!] }))
    expect(kinds(steps)).toContain('grammar')
    expect(kinds(steps)).not.toContain('intro')
    expect(steps.some((s) => s.kind === 'lesson' && s.exercise.type === 'fill-blank')).toBe(true)
  })

  it('a grammar part shows every note, however many, and then every blank sentence', () => {
    const many = Array.from({ length: 23 }, (_, i) => `n${i}`)
    const lesson = part('g', { ...full, grammar: many, sentences: full.sentences.map((s) => ({ ...s, blank: 1 })) })
    const steps = buildLessonSteps(lesson, { items: (id) => items.get(id), grammar: (id) => ({ ...note, id, word: '无' }), pool, canSpeak: true, random: seededRandom(1), meanings: dictionaryMeanings })
    expect(steps.filter((s) => s.kind === 'grammar')).toHaveLength(23)
    expect(steps.slice(23).map((s) => s.kind === 'lesson' && s.exercise.type)).toEqual(['fill-blank', 'fill-blank', 'fill-blank'])
  })

  it('asks about a note right after it: the sentence whose blank is its word', () => {
    const notes: Record<string, GrammarNote> = { g1: { ...note, id: 'g1', word: '大' }, g2: { ...note, id: 'g2', word: '爱' } }
    const lesson = part('g', { ...full, grammar: ['g1', 'g2'], sentences: [sentence(['他', '爱', '吃'], 1), sentence(['他', '大'], 1), sentence(['好', '书'], 1)] })
    const steps = buildLessonSteps(lesson, { items: (id) => items.get(id), grammar: (slug) => notes[slug], pool, canSpeak: true, random: seededRandom(1), meanings: dictionaryMeanings })
    expect(steps.map((s) => (s.kind === 'grammar' ? s.note.id : s.kind === 'lesson' && s.exercise.type === 'fill-blank' ? s.exercise.answer : s.kind))).toEqual(['g1', '大', 'g2', '爱', '书'])
  })

  it('a text part has the dialogue and its questions, no intro', () => {
    const steps = run(part('d', { ...full, sentences: [] }))
    expect(kinds(steps)).toContain('dialogue')
    expect(lessonTypes(steps)).toContain('comprehension')
    expect(kinds(steps)).not.toContain('intro')
  })

  it('a review part is TEST_OUT_QUESTIONS graded questions, all in the check section', () => {
    const steps = run(part('t', { ...full, words: ids(12) }))
    expect(steps).toHaveLength(TEST_OUT_QUESTIONS)
    expect(steps.every((s) => (s.kind === 'practice' || s.kind === 'lesson') && s.section === 'check')).toBe(true)
    expect(run(part('t', { ...full, words: ids(1), sentences: [], dialogue: null, questions: [] })).length).toBeLessThan(TEST_OUT_QUESTIONS)
  })

  it('a speaking part has up to 5 speak steps, and none when the device cannot record', () => {
    const many = { ...full, sentences: Array.from({ length: 7 }, () => sentence(['他', '大'])) }
    expect(run(part('s', many), true, 1, true).filter((s) => s.kind === 'speak')).toHaveLength(5)
    expect(run(part('s'), true, 1, true).filter((s) => s.kind === 'speak')).toHaveLength(3)
    expect(run(part('s'), true, 1, false)).toEqual([])
  })
})

describe('buildLessonSteps: speak step', () => {
  const speakSteps = (steps: LessonStep[]) => steps.filter((s) => s.kind === 'speak')

  it('adds one ungraded speak step on the first sentence with hanzi, when the device can record', () => {
    const lesson = { ...full, sentences: [sentence(['。']), ...full.sentences] }
    const steps = speakSteps(run(lesson, true, 1, true))
    expect(steps).toHaveLength(1)
    expect(steps[0]!.section).toBe('sentences')
    expect(steps[0]!.kind === 'speak' && steps[0]!.sentence).toBe(full.sentences[0])
  })

  it('adds none when the device cannot record, or the part has no sentence', () => {
    expect(speakSteps(run(full, true, 1, false))).toHaveLength(0)
    expect(speakSteps(run({ ...full, sentences: [] }, true, 1, true))).toHaveLength(0)
  })
})

describe('lecture steps', () => {
  const say = (n: number): LectureBlock => ({ type: 'say', text: { vi: `Đoạn ${n}` }, examples: [] })
  const ask = (listen?: string): LectureBlock => ({ type: 'ask', question: full.questions[0]!, ...(listen && { listen }) })
  const blocks = [say(1), ask(), ask('马'), say(2)]
  const empty = { ...full, words: [], grammar: [], sentences: [], dialogue: null, questions: [] }

  it.each(['l1~l', 'l1~b'])('%s gives every block in order, all 30 of them', (id) => {
    const lecture = Array.from({ length: 30 }, (_, i) => (i % 3 === 2 ? ask() : say(i)))
    expect(run({ ...empty, id, lecture })).toEqual(
      lecture.map((block) => ({ kind: block.type === 'say' ? 'lecture' : 'lecture-ask', block, section: 'lecture' })),
    )
  })
  it('leaves out the questions to hear without a Chinese voice', () => {
    const blocksOf = (canSpeak: boolean) => run({ ...empty, id: 'l1~b', lecture: blocks }, canSpeak).map((s) => 'block' in s && s.block)
    expect(blocksOf(true)).toEqual(blocks)
    expect(blocksOf(false)).toEqual([blocks[0], blocks[1], blocks[3]])
  })
  it('leaves out a question with two identical options', () => {
    const twice: LectureBlock = { type: 'ask', question: { prompt: { vi: 'q' }, options: [{ vi: 'a' }, { vi: 'a' }], answer: 0 } }
    expect(run({ ...empty, id: 'l1~b', lecture: [twice, say(1)] })).toHaveLength(1)
  })
  it('an unsplit lesson (preview) gets them first, then its usual steps unchanged', () => {
    const steps = run({ ...full, lecture: blocks })
    expect(steps.slice(0, 4).map((s) => s.section)).toEqual(Array(4).fill('lecture'))
    expect(steps.slice(4)).toEqual(run(full))
  })
  it('never reach a quiz', () => {
    const deps = { items: (id: StudyItemId) => items.get(id), grammar: () => note, pool, canSpeak: true, random: seededRandom(3), meanings: dictionaryMeanings }
    expect(quizSteps({ ...full, lecture: blocks }, deps, 100).some((s) => s.section === 'lecture')).toBe(false)
    expect(run({ ...full, id: 'l1~t', lecture: blocks }).some((s) => 'block' in s)).toBe(false)
  })
})

describe('quizSteps', () => {
  const deps = (seed: number) => ({ items: (id: StudyItemId) => items.get(id), grammar: () => note, pool, canSpeak: true, random: seededRandom(seed), meanings: dictionaryMeanings })
  it('keeps only question steps, at most count, deterministic per seed', () => {
    const steps = quizSteps(full, deps(3), 4)
    expect(steps.length).toBeLessThanOrEqual(4)
    expect(steps.length).toBeGreaterThan(0)
    expect(steps.every((s) => s.kind === 'practice' || s.kind === 'lesson')).toBe(true)
    expect(quizSteps(full, deps(3), 4)).toEqual(steps)
  })
  it('leaves the speak step out of the test-out quiz', () => {
    expect(quizSteps(full, { ...deps(3), canRecord: true }, 100).some((s) => s.kind === 'speak')).toBe(false)
  })
  it('builds from every kind of content whatever the part suffix', () => {
    expect(quizSteps({ ...full, id: 'l1~v1' }, deps(3), 100)).toEqual(quizSteps(full, deps(3), 100))
  })
  it('shows comprehension questions only with a dialogue to read', () => {
    expect(lessonTypes(run(full))).toContain('comprehension')
    expect(lessonTypes(run({ ...full, dialogue: null }))).not.toContain('comprehension')
  })
  it('canTestOut needs 5 items of content', () => {
    expect(canTestOut(full)).toBe(true)
    expect(canTestOut({ ...full, words: ids(1), sentences: [sentence(['他', '大'])], dialogue: null, questions: full.questions.concat(full.questions, full.questions) })).toBe(false)
    expect(canTestOut({ ...full, words: ids(1), sentences: [], questions: [] })).toBe(false)
  })
})

describe('quizSteps with many words', () => {
  const deps = () => ({ items: (id: StudyItemId) => items.get(id), grammar: () => note, pool, canSpeak: true, random: seededRandom(2), meanings: dictionaryMeanings })
  it('intros do not use up the question slots', () => {
    expect(quizSteps({ ...full, words: ids(12), grammar: [] }, deps(), 10).length).toBeGreaterThanOrEqual(10)
    expect(quizSteps({ ...full, words: ids(13), grammar: [] }, deps(), 10).length).toBeGreaterThan(0)
  })
  it('a lesson is still capped: its intros plus at least 9 other steps', () => {
    expect(buildLessonSteps({ ...full, words: ids(12), grammar: [] }, deps()).length).toBeLessThanOrEqual(12 + 9)
  })
})

describe('picture-choice steps', () => {
  const lone = { ...full, grammar: [], sentences: [], dialogue: null, questions: [] }
  const pictures = (steps: LessonStep[]) =>
    steps.flatMap((s) => (s.kind === 'lesson' && s.exercise.type === 'picture-choice' ? [s.exercise.item.entry.hanzi] : []))
  it('is built for every pictured word, and only for those', () => {
    const words = ['f', 'a', 'h', 'b', 'i', 'c'].map((id) => `word:${id}` as StudyItemId) // 书 他 茶 爱 狗 吃
    const shown = pictures(run({ ...lone, words }, false))
    expect(shown).toEqual(['书', '茶', '狗'])
  })
  it('is not built when fewer than 4 words have pictures', () => {
    expect(pictures(run({ ...lone, words: ids(5) }))).toEqual([])
  })
  it('does not change the number of steps', () => {
    expect(run({ ...full, words: ids(12) })).toHaveLength(12 + 9)
  })
})
