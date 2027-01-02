import { describe, expect, it } from 'vitest'
import type { CourseContent, LessonContent, LessonSentence } from '../content/course.ts'
import type { LectureBlock } from '../content/lecture.ts'
import type { StudyItemId } from '../dictionary/studyItem.ts'
import { groupParts, isGroupDone } from './coursePath.ts'
import { firstUndone, withLegacyParts } from './path.ts'
import { isRequiredPart, lessonIdOf, partKind, splitCourse, splitLesson } from './lessonParts.ts'

const HANZI = '一二三四五六七八九十百千万亿甲乙丙丁戊己庚辛壬癸'
const ids = (n: number) => Array.from(HANZI.slice(0, n), (h) => `word:${h}` as StudyItemId)
const sentence = (text: string, blank?: number): LessonSentence => ({
  words: Array.from(text, (h) => ({ text: h })),
  translation: { vi: text },
  ...(blank === undefined ? {} : { blank }),
})
const dialogue = { title: { words: [], translation: { vi: '' } }, level: null, tags: [], paragraphs: [], questions: [], vocabulary: [] }
const lesson = (n: number, patch: Partial<LessonContent> = {}): LessonContent => ({
  id: 'L',
  title: { vi: 'Chào', en: 'Hi' },
  words: ids(n),
  grammar: ['g1'],
  sentences: [],
  dialogue,
  questions: [{ prompt: { vi: 'q' }, options: [{ vi: 'a' }, { vi: 'b' }], answer: 0 }],
  ...patch,
})

const say = (vi: string): LectureBlock => ({ type: 'say', text: { vi }, examples: [] })
const lecture = [say('a'), say('b'), say('c')]

describe('lecture part', () => {
  const parts = splitLesson(lesson(5, { id: 'l1', lecture }))
  it('comes first, optional, when the lesson has words', () => {
    expect(parts.map((p) => p.id)).toEqual(['l1~l', 'l1~v1', 'l1~g', 'l1~d', 'l1~t'])
    expect(partKind('l1~l')).toBe('lecture')
    expect(isRequiredPart('l1~l')).toBe(false)
    expect(parts[0]!.title).toEqual({ vi: 'Chào · Bài giảng', en: 'Hi · Lecture' })
  })
  it('holds only the lecture', () => {
    expect(parts[0]).toMatchObject({ lecture, words: [], sentences: [], dialogue: null, questions: [], grammar: [] })
    expect(parts.slice(1).every((p) => p.lecture === undefined)).toBe(true)
  })
  it('is the one required part of a lesson without words', () => {
    const only = splitLesson(lesson(0, { id: 'l1', lecture, grammar: [], dialogue: null, questions: [] }))
    expect(only.map((p) => p.id)).toEqual(['l1~b'])
    expect(partKind('l1~b')).toBe('lecture')
    expect(isRequiredPart('l1~b')).toBe(true)
  })
  it('is ~l, not ~b, when a wordless lesson has a dialogue, so it never reopens', () => {
    expect(splitLesson(lesson(0, { id: 'l1', lecture })).map((p) => p.id)).toEqual(['l1~l', 'l1~g', 'l1~d'])
    expect(splitLesson(lesson(0, { id: 'l1', lecture, grammar: [], questions: [] })).map((p) => p.id)).toEqual(['l1~l', 'l1~d'])
  })
  it('leaves a lesson without a lecture as it was', () => {
    expect(splitLesson(lesson(5, { id: 'l1' })).map((p) => p.id)).toEqual(['l1~v1', 'l1~g', 'l1~d', 'l1~t'])
    expect(splitLesson(lesson(5, { id: 'l1' })).some((p) => 'lecture' in p)).toBe(false)
  })
})

describe('splitLesson', () => {
  const blank = sentence('一二', 0)
  const full = lesson(20, { sentences: [blank, sentence('甲。'), sentence('好'), sentence('一二')] , grammar: ['g1', 'g2'],
    questions: Array.from({ length: 5 }, () => ({ prompt: { vi: 'q' }, options: [{ vi: 'a' }, { vi: 'b' }], answer: 0 })) })
  const parts = splitLesson({ ...full, id: 'l' })
  const byId = (id: string) => parts.find((p) => p.id === id)!

  it('splits by type in order', () => {
    expect(parts.map((p) => p.id)).toEqual(['l~v1', 'l~v2', 'l~v3', 'l~g', 'l~d', 'l~t', 'l~s'])
    expect(['l~v1', 'l~v2', 'l~v3'].map((id) => byId(id).words.length)).toEqual([7, 7, 6])
    expect(parts.slice(0, 3).flatMap((p) => p.words)).toEqual(ids(20))
  })
  it('puts sentences in the right part', () => {
    expect(byId('l~v3').sentences.map((s) => s.translation.vi)).toEqual(['甲。'])
    // A sentence with a blank is still a model sentence: it is ordered with its words, and asked in the grammar part
    expect(byId('l~v1').sentences.map((s) => s.translation.vi)).toEqual(['一二', '好', '一二'])
    expect(byId('l~g').sentences).toEqual([blank])
    expect(byId('l~d').sentences).toEqual([])
  })
  it('gives each kind only its own content', () => {
    expect(byId('l~v1')).toMatchObject({ grammar: [], dialogue: null, questions: [] })
    expect(byId('l~g')).toMatchObject({ grammar: ['g1', 'g2'], dialogue: null, questions: [] })
    expect(byId('l~g').words).toEqual(ids(20))
    expect(byId('l~d')).toMatchObject({ grammar: [], dialogue, words: ids(20) })
    expect(byId('l~d').questions).toHaveLength(5)
    expect(byId('l~t')).toEqual({ ...full, id: 'l~t', title: byId('l~t').title })
    expect(byId('l~s')).toEqual({ ...full, id: 'l~s', title: byId('l~s').title })
  })
  // 3 words + 1 sentence is 4 items, under canTestOut's 5
  it('splits a short lesson too', () => {
    const p = splitLesson({ ...lesson(3, { grammar: [], dialogue: null, questions: [], sentences: [sentence('一二')] }), id: 's' })
    expect(p.map((x) => x.id)).toEqual(['s~v1', 's~s'])
  })
  it('keeps speaking when every sentence has a blank', () => {
    expect(splitLesson({ ...full, id: 'x', sentences: [blank] }).map((p) => p.id)).toContain('x~s')
  })
  it('has no ~d without dialogue, no ~s without Han sentences', () => {
    expect(splitLesson(lesson(9, { dialogue: null })).map((p) => p.id)).toEqual(['L~v1', 'L~v2', 'L~g', 'L~t'])
  })
  it('names parts', () => {
    expect(splitLesson(lesson(4))[0]!.title).toEqual({ vi: 'Chào · Từ vựng 1', en: 'Hi · Vocabulary 1' })
    const g = groupParts({ id: 'c', title: { vi: 'c' }, lessons: splitLesson(lesson(4)) })
    expect(g).toHaveLength(1)
    expect(g[0]!.title).toEqual({ vi: 'Chào', en: 'Hi' })
  })
  it('classifies ids', () => {
    expect(partKind('x~v2')).toBe('vocab')
    expect(partKind('x~g')).toBe('grammar')
    expect(partKind('x~d')).toBe('text')
    expect(partKind('x~t')).toBe('review')
    expect(partKind('x~s')).toBe('speak')
    expect(partKind('x')).toBeNull()
    expect(lessonIdOf('x~v2')).toBe('x')
    expect(isRequiredPart('x~s')).toBe(false)
    expect(isRequiredPart('x~g')).toBe(true)
  })
})

describe('splitCourse', () => {
  it('always splits every lesson in its chapter', () => {
    const c: CourseContent = {
      title: { vi: 'K' },
      description: { vi: '' },
      level: null,
      chapters: [{ id: 'c', title: { vi: 'C' }, lessons: [{ ...lesson(2, { grammar: [], dialogue: null }), id: 'S' }, lesson(9, { dialogue: null })] }],
    }
    expect(splitCourse(c).chapters[0]!.lessons.map((l) => l.id)).toEqual(['S~v1', 'L~v1', 'L~v2', 'L~g', 'L~t'])
  })
})

describe('letters to practise', () => {
  const say = (vi: string): LectureBlock => ({ type: 'say', text: { vi }, examples: [] })
  const course = (patch: Partial<CourseContent> = {}): CourseContent => ({
    title: { vi: 'K' }, description: { vi: '' }, level: null, language: 'ko', intro: true,
    chapters: [{ id: 'c', title: { vi: 'C' }, lessons: [
      { ...lesson(3, { lecture: [say('Học ㅑ ㅕ'), say('rồi ㅛ ㅠ')] }), id: 'A' },
      { ...lesson(3, { lecture: [say('Ôn ㅑ ㅕ ㅛ ㅠ, học ㅐ ㅔ ㅒ ㅖ')] }), id: 'B' },
    ] }],
    ...patch,
  })
  const idsOf = (c: CourseContent) => splitCourse(c).chapters[0]!.lessons.map((l) => `${l.id}${l.hangul ? `=${l.hangul}` : ''}`)

  it('come after the lecture of the first lesson that goes through a whole group', () => {
    expect(idsOf(course()).filter((id) => id.includes('~l') || id.includes('~h'))).toEqual(['A~l', 'A~h1=vowels-2', 'B~l', 'B~h1=vowels-3'])
    expect(idsOf(course({ language: 'zh' })).some((id) => id.includes('~h'))).toBe(false)
    expect(idsOf(course({ intro: undefined })).some((id) => id.includes('~h'))).toBe(false)
  })

  it('are on the way to study, but a lesson finished before they came stays finished', () => {
    const split = splitCourse(course())
    const group = groupParts(split.chapters[0]!)[0]!
    const done = { status: 'done' as const, at: '2027-01-01T00:00:00.000Z', score: 1 }
    const old = { lessons: Object.fromEntries(group.parts.filter((p) => !p.hangul).map((p) => [p.id, done])) }
    expect(isGroupDone(group, old)).toBe(true)
    expect(firstUndone(group, { lessons: { 'A~l': done } })?.id).toBe('A~h1')
    // Practised in the alphabet page: done here too
    expect(firstUndone(group, withLegacyParts(split, { lessons: { 'A~l': done } }, { lessons: { 'vowels-2': done } }))?.id).toBe('A~v1')
  })
})
