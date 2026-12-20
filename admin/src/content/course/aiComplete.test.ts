import { describe, expect, it } from 'vitest'
import type { CourseContent, LessonContent, LessonQuestion } from '../../../../src/features/content/course.ts'
import type { ReadingContent } from '../../../../src/features/content/reading.ts'
import type { ContentRow } from '../contentApi.ts'
import { chunkItems } from '../../ai/aiFill.ts'
import { estimateCalls, notesToSubmit, planCompletion } from './aiComplete.ts'
import { questionsRequest } from './questionsRequest.ts'
import { reviewKey } from './pdfImport/importRecord.ts'

const word = (t: string) => ({ text: t })
const dialogue = (translation: string): ReadingContent => ({
  title: { words: [word('T')], translation: { vi: 't' } },
  level: null,
  tags: [],
  questions: [],
  vocabulary: [],
  paragraphs: [{ speaker: { words: [word('A')], translation: { vi: 'a' } }, sentences: [{ words: [word('你好')], translation: { vi: translation } }] }],
} as unknown as ReadingContent)
const question = (n: number): LessonQuestion => ({ prompt: { vi: `q${n}` }, options: [{ vi: 'a' }, { vi: 'b' }], answer: 0 })
const lesson = (id: string, over: Partial<LessonContent> = {}): LessonContent => ({ id, title: { vi: id }, words: [], grammar: [], sentences: [], dialogue: null, questions: [], ...over })
const course = (...lessons: LessonContent[]): CourseContent => ({ title: { vi: 'C' }, description: { vi: '' }, level: null, chapters: [{ id: 'ch', title: { vi: 'Ch' }, lessons }] })
const hanziOf = () => '好'

describe('planCompletion', () => {
  const c = course(
    lesson('A', { dialogue: dialogue('Xin chào'), questions: [question(1), question(2)] }),
    lesson('B', { words: ['w1' as never] }),
  )
  const pinyin = (detail: string) => ({ lessonId: 'A', kind: 'uncertain_pinyin' as const, detail })
  const reviews = [pinyin('p1'), pinyin('p2'), { lessonId: 'B', kind: 'unmatched_grammar' as const, detail: 'g' }]
  const plan = planCompletion(c, reviews, new Set([reviewKey(pinyin('p2'))]), hanziOf)

  it('counts each kind of gap', () => {
    expect(plan.pinyinItems).toEqual([pinyin('p1')])
    expect(plan.grammarPoints).toEqual([{ detail: 'g', items: [reviews[2]] }])
    expect(plan.questionLessons).toEqual(['A'])
    expect(plan.missingDialogue).toEqual([{ lessonId: 'B', title: 'B' }])
    expect(plan.blanks.length).toBeGreaterThan(0)
  })
  it('does not ask for a dialogue in a lesson that only has a lecture', () => {
    const lecture = [{ type: 'say' as const, text: { vi: 'x' }, examples: [] }]
    const p = planCompletion(course(lesson('A', { lecture }), lesson('B', { lecture, words: ['w1' as never] })), [], new Set(), hanziOf)
    expect(p.missingDialogue.map((m) => m.lessonId)).toEqual(['B'])
  })
  it('estimates calls by the formula', () => {
    expect(estimateCalls(plan, 9)).toBe(plan.partLessons.length + plan.lectureLessons.length + chunkItems(plan.blanks).length + plan.pinyinBatches + 1 + 1 + 1)
  })
  it('has nothing to do for a full course', () => {
    const full = planCompletion(course(lesson('A', { dialogue: dialogue('x'), questions: [1, 2, 3, 4].map(question) })), [], new Set(), hanziOf, { parts: [], lecture: false })
    expect(full).toMatchObject({ blanks: [], pinyinItems: [], pinyinBatches: 0, grammarPoints: [], questionLessons: [], missingDialogue: [] })
    expect(estimateCalls(full, 25)).toBe(3)
  })
})

describe('notesToSubmit', () => {
  const row = (slug: string, status: ContentRow['status'], kind: ContentRow['kind'] = 'grammar') => ({ slug, status, kind }) as ContentRow
  it('keeps draft and changes_requested notes of the course only', () => {
    const c = course(lesson('A', { grammar: ['in', 'cr', 'pub', 'rev'] }))
    const rows = [row('in', 'draft'), row('cr', 'changes_requested'), row('pub', 'published'), row('rev', 'in_review'), row('loose', 'draft'), row('in', 'draft', 'reading')]
    expect(notesToSubmit(c, rows).map((r) => r.slug)).toEqual(['in', 'cr'])
  })
})

describe('questionsRequest', () => {
  it('is null with 4 questions or no dialogue', () => {
    expect(questionsRequest(lesson('A', { dialogue: dialogue('x'), questions: [1, 2, 3, 4].map(question) }))).toBeNull()
    expect(questionsRequest(lesson('A'))).toBeNull()
  })
  it('asks for the missing ones', () => {
    expect(questionsRequest(lesson('A', { dialogue: dialogue('x'), questions: [question(1)] }))).toMatchObject({ count: 3, existing: ['q1'] })
  })
})

describe('planCompletion: missing parts and lectures', () => {
  const lecture = [{ type: 'say', text: { vi: 'x' }, examples: [] }] as never
  const c = course(lesson('A'), lesson('B', { words: ['w1' as never], sentences: [{ words: [word('好')], translation: { vi: 'tốt' } }] }), lesson('L', { lecture }))
  it('lists what each lesson lacks, and the lessons with no lecture', () => {
    const p = planCompletion(c, [], new Set(), hanziOf)
    expect(p.partLessons).toEqual([{ lessonId: 'A', need: ['vocab', 'sentences', 'dialogue'] }, { lessonId: 'B', need: ['dialogue'] }])
    expect(p.lectureLessons).toEqual(['A', 'B'])
    expect(estimateCalls(p, 0)).toBe(estimateCalls({ ...p, partLessons: [], lectureLessons: [] }, 0) + 4)
  })
  it('keeps only the ticked parts', () => {
    const p = planCompletion(c, [], new Set(), hanziOf, { parts: ['vocab'], lecture: false })
    expect(p.partLessons).toEqual([{ lessonId: 'A', need: ['vocab'] }])
    expect(p.lectureLessons).toEqual([])
  })
})
