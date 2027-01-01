import { describe, expect, it } from 'vitest'
import { seededRandom } from '../../lib/random.ts'
import type { CourseContent, LessonContent, LessonSentence } from '../content/course.ts'
import { splitCourse } from '../courses/lessonParts.ts'
import { courseLessons } from '../courses/path.ts'
import { hskDictionary, hskStudyItems } from '../dictionary/hskDictionary.ts'
import { getStudyItem, type StudyItemId } from '../dictionary/studyItem.ts'
import { createMeaningResolver, buildMeaningIndex } from '../meanings/resolveMeaning.ts'
import type { GrammarNote } from '../grammar/types.ts'
import { parseQuestionKey, questionKey } from '../progress/mistakes.ts'
import type { Mistakes } from '../progress/types.ts'
import { isSentenceOrderCorrect } from './exercises.ts'
import { askedAbout, describeQuestion, isListeningQuestion, isQuestionAvailable, keyOfStep, listeningQuestions, rebuildQuestion, weakPoints } from './questions.ts'
import { buildLessonSteps, type LessonStep } from './steps.ts'

const sentence = (text: string, blank?: number): LessonSentence => ({
  words: [...text.split(' ').map((w) => ({ text: w })), { text: '。' }],
  translation: { vi: `nghĩa ${text}` },
  ...(blank !== undefined && { blank }),
})
const question = (prompt: string, right = 'Đúng') => ({ prompt: { vi: prompt }, options: [{ vi: right }, { vi: 'Sai' }, { vi: 'Khác' }], answer: 0 })
const dialogue = { title: { words: [], translation: { vi: '' } }, level: null, tags: [], paragraphs: [{ sentences: [sentence('你 好')] }], questions: [], vocabulary: [] }
const lesson = (patch: Partial<LessonContent> = {}): LessonContent => ({
  id: 'l1',
  title: { vi: 'Bài 1' },
  words: ['word:朋友', 'word:老师', 'word:学生', 'word:谢谢', 'word:水'],
  grammar: ['le'],
  sentences: [sentence('我 是 学生'), sentence('他 喝 水 了', 3)],
  dialogue,
  questions: [question('Ai nói?')],
  lecture: [
    { type: 'ask', question: question('Nghe và chọn', 'mā'), listen: '妈' },
    { type: 'ask', question: question('Nghe và chọn', 'mǎ'), listen: '马' },
    { type: 'ask', question: question('Có mấy thanh?', '4') },
  ],
  ...patch,
})
const course = (...lessons: LessonContent[]): CourseContent => ({ title: { vi: 'K' }, description: { vi: '' }, level: 1, chapters: [{ id: 'c', title: { vi: 'C' }, lessons }] })
const published = (...lessons: LessonContent[]) => [{ slug: 'k', course: splitCourse(course(...lessons)) }]
const item = (id: StudyItemId) => getStudyItem(hskDictionary, id)
const deps = (courses = published(lesson()), canSpeak = true) => ({ courses, canSpeak, items: item, pool: hskStudyItems, learned: [], random: seededRandom(1) })
const at = (courses: ReturnType<typeof published> = [], canSpeak = true) => ({ courses, canSpeak, mayHaveEntry: () => true })
const stepsOf = (content: LessonContent) =>
  courseLessons(splitCourse(course(content))).flatMap((part) =>
    buildLessonSteps(part, { items: item, grammar: () => undefined, pool: hskStudyItems, canSpeak: true, random: seededRandom(2), meanings: createMeaningResolver({ language: 'vi', setId: null }, buildMeaningIndex([])) }).map((step) => ({ step, lessonId: part.id })),
  )
const keysOf = (content: LessonContent) => new Set(stepsOf(content).flatMap(({ step, lessonId }) => keyOfStep(step, 'k', lessonId) ?? []))

describe('keyOfStep', () => {
  it('names each graded question of the lesson, and no word exercise, talk or writing', () => {
    const kinds = new Set([...keysOf(lesson())].map((key) => parseQuestionKey(key)!.kind))
    expect([...kinds].toSorted()).toEqual(['comprehension', 'fill-blank', 'lecture-ask', 'lecture-listen', 'listen-choice', 'listen-order', 'picture-choice', 'sentence-order'])
    for (const { step, lessonId } of stepsOf(lesson())) {
      if (step.kind !== 'lesson' && step.kind !== 'lecture-ask') expect(keyOfStep(step, 'k', lessonId)).toBeUndefined()
    }
  })

  it('is the same after sentences are reordered and the lesson is split another way', () => {
    const before = keysOf(lesson())
    const after = keysOf(lesson({ sentences: lesson().sentences.toReversed() }))
    const aboutContent = (keys: Set<string>) => [...keys].filter((key) => parseQuestionKey(key)!.course).toSorted()
    expect(aboutContent(after)).toEqual(aboutContent(before))
    expect(aboutContent(before).every((key) => parseQuestionKey(key)!.lesson === 'l1')).toBe(true)
  })

  it('tells apart two lecture questions with the same prompt', () => {
    expect([...keysOf(lesson())].filter((key) => parseQuestionKey(key)!.kind === 'lecture-listen')).toHaveLength(2)
  })

  it('names a question about a word by the word alone', () => {
    const step = { kind: 'lesson', section: 'vocab', exercise: { type: 'listen-choice', item: item('word:水')!, options: [] } } satisfies LessonStep
    expect(keyOfStep(step, 'k', 'l1~v1')).toBe(keyOfStep(step, 'other', 'l9~v2'))
  })
})

describe('rebuildQuestion', () => {
  it('rebuilds every question of a lesson as the same question', () => {
    for (const key of keysOf(lesson())) {
      const step = rebuildQuestion(key, deps())
      expect(step, key).not.toBeNull()
      expect(keyOfStep(step!, 'k', 'l1')).toBe(key)
    }
  })

  it('a word to hear stands among the words of its lesson, then learned ones', () => {
    const optionsFor = (courses: ReturnType<typeof published>) => {
      const step = rebuildQuestion(questionKey({ kind: 'listen-choice', text: 'word:水' }), { ...deps(courses), learned: ['word:猫', 'word:狗', 'word:书'].map((id) => item(id as StudyItemId)!) })
      if (step?.kind !== 'lesson' || step.exercise.type !== 'listen-choice') throw new Error('not the question')
      return step.exercise.options.map((option) => option.entry.hanzi)
    }
    for (const option of optionsFor(published(lesson()))) expect(['朋友', '老师', '学生', '谢谢', '水']).toContain(option)
    expect(optionsFor([]).toSorted()).toEqual(['水', '猫', '狗', '书'].toSorted())
    const small = optionsFor(published(lesson({ words: ['word:水', 'word:朋友'] })))
    expect(small).toContain('朋友')
    expect(small.filter((option) => ['猫', '狗', '书'].includes(option))).toHaveLength(2)
  })

  it('a reading question brings the dialogue, with its options in another order', () => {
    const key = [...keysOf(lesson())].find((k) => parseQuestionKey(k)!.kind === 'comprehension')!
    const step = rebuildQuestion(key, deps())!
    if (step.kind !== 'lesson' || step.exercise.type !== 'comprehension') throw new Error('not the question')
    expect(step.exercise.dialogue).toEqual(dialogue)
    expect(step.exercise.question.answer).not.toBe(0)
    expect(step.exercise.question.options[step.exercise.question.answer]).toEqual({ vi: 'Đúng' })
  })

  it('a sentence to order can be ordered right', () => {
    const step = rebuildQuestion(questionKey({ kind: 'listen-order', text: '我是学生。', course: 'k', lesson: 'l1' }), deps())!
    if (step.kind !== 'lesson' || step.exercise.type !== 'sentence-order') throw new Error('not the question')
    expect(step.exercise.listen).toBe(true)
    expect(isSentenceOrderCorrect(step.exercise, ['我', '是', '学生'])).toBe(true)
    expect(step.exercise.tiles.toSorted()).toEqual(['我', '是', '学生'].toSorted())
  })

  it('asks the tones of a word and has a sentence typed, by ear', () => {
    const tones = questionKey({ kind: 'listen-tones', text: 'word:老师' })
    const tonesStep = rebuildQuestion(tones, deps())!
    if (tonesStep.kind !== 'lesson' || tonesStep.exercise.type !== 'listen-tones') throw new Error('not the question')
    expect(tonesStep.exercise.answer).toBe('3-1')
    expect(keyOfStep(tonesStep, 'other', 'l9')).toBe(tones)
    // Said 2-3: not asked
    expect(rebuildQuestion(questionKey({ kind: 'listen-tones', text: 'word:可以' }), deps())).toBeNull()

    const typed = questionKey({ kind: 'dictation', text: '我是学生。', course: 'k', lesson: 'l1' })
    const typedStep = rebuildQuestion(typed, deps())!
    if (typedStep.kind !== 'lesson' || typedStep.exercise.type !== 'dictation') throw new Error('not the question')
    expect(keyOfStep(typedStep, 'k', 'l1')).toBe(typed)
    expect(describeQuestion(typed, published(lesson()), 'vi')).toMatchObject({ kind: 'dictation', prompt: '我是学生。', translation: 'nghĩa 我 是 学生' })
    expect(describeQuestion(tones, [], 'vi')).toMatchObject({ kind: 'listen-tones', prompt: '老师' })

    for (const key of [tones, typed]) {
      expect(isListeningQuestion(key)).toBe(true)
      expect(rebuildQuestion(key, deps(undefined, false))).toBeNull()
    }
  })

  it('asks the meaning of a sentence by ear, with other sentences of the course to choose from', () => {
    const key = questionKey({ kind: 'listen-meaning', text: '我是学生。', course: 'k', lesson: 'l1' })
    const more = { ...lesson(), id: 'l2', sentences: [sentence('我 爱 你')] }
    const step = rebuildQuestion(key, deps(published(lesson(), more)))!
    if (step.kind !== 'lesson' || step.exercise.type !== 'listen-meaning') throw new Error('not the question')
    expect(step.exercise.options).toHaveLength(4)
    expect(keyOfStep(step, 'k', 'l1')).toBe(key)
    expect(isListeningQuestion(key)).toBe(true)
    expect(describeQuestion(key, published(lesson()), 'vi')).toMatchObject({ kind: 'listen-meaning', prompt: '我是学生。', translation: 'nghĩa 我 是 学生' })
    // Too few sentences to choose from
    expect(rebuildQuestion(key, deps())).toBeNull()
  })

  it('a sentence asked again brings the grammar note of its lesson', () => {
    const key = [...keysOf(lesson())].find((k) => parseQuestionKey(k)!.kind === 'fill-blank')!
    const step = rebuildQuestion(key, { ...deps(), grammar: (slug) => (slug === 'le' ? ({ id: 'le', word: '了', pinyin: 'le' } as GrammarNote) : undefined) })
    expect(step).toMatchObject({ exercise: { type: 'fill-blank', note: { id: 'le' } } })
  })

  it('offers each sentence and word to hear in every kind, about the same thing', () => {
    const heard = listeningQuestions([{ slug: 'k', lesson: 'l1', sentence: sentence('我 是 学生'), dialogue: false }], ['word:老师'])
    expect(heard.sentences.map((key) => parseQuestionKey(key)!.kind)).toEqual(['listen-order', 'dictation', 'listen-meaning'])
    expect(heard.words.map((key) => parseQuestionKey(key)!.kind)).toEqual(['listen-choice', 'listen-tones'])
    expect(new Set(heard.sentences.map(askedAbout)).size).toBe(1)
    expect(new Set(heard.words.map(askedAbout)).size).toBe(1)
  })

  it('leaves out what was edited, removed, is unknown here, or needs a missing voice', () => {
    const keys = [...keysOf(lesson())]
    const edited = published(lesson({ sentences: [], questions: [question('Ai nói?', 'Câu khác')], lecture: undefined }))
    for (const key of keys.filter((k) => parseQuestionKey(k)!.course)) {
      expect(rebuildQuestion(key, deps(edited))).toBeNull()
      expect(rebuildQuestion(key, deps([]))).toBeNull()
      expect(isQuestionAvailable(key, at())).toBe(false)
      expect(isQuestionAvailable(key, at(published(lesson())))).toBe(true)
    }
    for (const key of keys.filter((k) => /listen/.test(parseQuestionKey(k)!.kind))) {
      expect(rebuildQuestion(key, deps(undefined, false))).toBeNull()
      expect(isQuestionAvailable(key, at(published(lesson()), false))).toBe(false)
    }
    for (const bad of ['?', '["new-kind","x"]', '["new-kind","x","k","l1"]', '["listen-choice","word:không có"]']) expect(rebuildQuestion(bad, deps())).toBeNull()
  })
})

describe('isQuestionAvailable', () => {
  it('agrees with the review on a blank with too few words to choose from', () => {
    const few = published(lesson({ words: ['word:朋友', 'word:水'] }))
    const key = questionKey({ kind: 'fill-blank', text: '他喝水＿。\n了', course: 'k', lesson: 'l1' })
    expect(isQuestionAvailable(key, at(published(lesson())))).toBe(true)
    expect(rebuildQuestion(key, deps(few))).toBeNull()
    expect(isQuestionAvailable(key, at(few))).toBe(false)
  })

  it('says no to a word known to have no entry, or no picture', () => {
    const key = (kind: string, text: string) => questionKey({ kind, text })
    expect(isQuestionAvailable(key('listen-choice', 'word:水'), at())).toBe(true)
    expect(isQuestionAvailable(key('listen-choice', 'word:没'), { ...at(), mayHaveEntry: () => false })).toBe(false)
    expect(isQuestionAvailable(key('picture-choice', 'word:苹果'), at())).toBe(true)
    expect(isQuestionAvailable(key('picture-choice', 'word:谢谢'), at())).toBe(false)
  })
})

describe('weakPoints', () => {
  const now = new Date(2026, 11, 16, 10)
  const book = (...entries: [string, string, number?][]): Mistakes =>
    Object.fromEntries(entries.map(([kind, text, wrong = 1]) => [questionKey({ kind, text, course: 'k', lesson: 'l1' }), { wrong, wrongAt: '', changedAt: '' }]))

  it('names groups of two or more questions, the largest first, with the grammar word missed most', () => {
    const mistakes = book(
      ['fill-blank', '他＿\n了', 1], ['fill-blank', '我＿书\n的', 3], ['fill-blank', '水＿\n了', 1],
      ['listen-order', 'a'], ['lecture-listen', 'b'],
      ['comprehension', 'c'],
      ['lecture-ask', 'd'], ['lecture-ask', 'e'], ['picture-choice', 'f'], ['picture-choice', 'g'],
    )
    expect(weakPoints(mistakes, now)).toEqual([{ group: 'grammar', word: '的' }, { group: 'listening' }])
  })

  it('skips questions that left the book', () => {
    const mistakes = book(['sentence-order', 'a'], ['sentence-order', 'b'])
    expect(weakPoints(mistakes, now)).toEqual([{ group: 'order' }])
    Object.values(mistakes)[0]!.left = true
    expect(weakPoints(mistakes, now)).toEqual([])
  })

  it('skips questions right today, which the review will not ask', () => {
    const mistakes = book(['sentence-order', 'a'], ['sentence-order', 'b'])
    Object.values(mistakes)[0]!.rightOn = '2026-12-16'
    expect(weakPoints(mistakes, now)).toEqual([])
    expect(weakPoints(mistakes, new Date(2026, 11, 17))).toEqual([{ group: 'order' }])
  })
})
