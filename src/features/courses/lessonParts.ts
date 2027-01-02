import type { CourseContent, LessonContent } from '../content/course.ts'
import { GROUPS, groupsTaughtIn } from '../hangul/groups.ts'

/** Most words a vocabulary part teaches; a textbook lesson (20-30 words) has several. */
export const PART_SIZE = 8

export const MIN_QUIZ_QUESTIONS = 5

/** A cheap estimate to show the button; the quiz page still checks the real count. */
export const canTestOut = (lesson: LessonContent): boolean =>
  lesson.words.length + lesson.sentences.length + (lesson.dialogue ? lesson.questions.length : 0) >= MIN_QUIZ_QUESTIONS

export type PartKind = 'vocab' | 'grammar' | 'text' | 'review' | 'speak' | 'lecture' | 'letters'

const KINDS: Record<string, PartKind> = { v: 'vocab', g: 'grammar', d: 'text', t: 'review', s: 'speak', l: 'lecture', b: 'lecture', h: 'letters' }

/** The kind of a part id `<id>~v1`, `~g`, `~d`, `~t`, `~s`, `~l`, `~b`, `~h1`; null for an id without a suffix. */
export function partKind(id: string): PartKind | null {
  const i = id.indexOf('~')
  return i < 0 ? null : (KINDS[id[i + 1] ?? ''] ?? null)
}

export const lessonIdOf = (id: string): string => id.split('~')[0]!

/** Speaking and `~l` are optional. `~b` is the required lecture of a lesson with no words; a lesson needs one required part. */
export const isRequiredPart = (id: string): boolean => partKind(id) !== 'speak' && !id.endsWith('~l')

const NAMES = {
  vocab: (k: number) => ({ vi: `Từ vựng ${k}`, en: `Vocabulary ${k}` }),
  grammar: () => ({ vi: 'Ngữ pháp', en: 'Grammar' }),
  text: () => ({ vi: 'Bài khoá', en: 'Text' }),
  review: () => ({ vi: 'Kiểm tra', en: 'Review' }),
  lecture: () => ({ vi: 'Bài giảng', en: 'Lecture' }),
  speak: () => ({ vi: 'Luyện nói', en: 'Speaking' }),
}

const hanziOf = (id: string) => id.slice(id.indexOf(':') + 1)

/** Every part of a lesson, in order: lecture, letters to practise, vocabulary 1..n, grammar, text, review, speaking. */
export function splitLesson({ lecture, ...lesson }: LessonContent, letterGroups: readonly string[] = []): LessonContent[] {
  const total = lesson.words.length
  const n = Math.ceil(total / PART_SIZE)
  // Even sizes, the larger ones first: 23 → 8, 8, 7
  const sizes = Array.from({ length: n }, (_, k) => Math.floor(total / n) + (k < total % n ? 1 : 0))
  const start = (k: number) => sizes.slice(0, k).reduce((a, b) => a + b, 0)
  const words = sizes.map((_, k) => lesson.words.slice(start(k), start(k + 1)))
  // A model sentence goes with the last vocabulary part whose word it uses; none → the first
  const partOf = (sentence: LessonContent['sentences'][number]) => {
    const text = sentence.words.map((w) => w.text).join('')
    return Math.max(0, ...words.flatMap((ids, k) => (ids.some((id) => text.includes(hanziOf(id))) ? [k] : [])))
  }
  const make = (suffix: string, name: { vi: string; en: string }, patch: Partial<LessonContent>): LessonContent => ({
    ...lesson,
    id: `${lesson.id}~${suffix}`,
    title: { vi: `${lesson.title.vi} · ${name.vi}`, ...(lesson.title.en !== undefined ? { en: `${lesson.title.en} · ${name.en}` } : {}) },
    ...patch,
  })
  const none = { grammar: [], dialogue: null, questions: [] }
  const rest = [
    ...letterGroups.map((id, k) => {
      const { vi, en = vi } = GROUPS.find((group) => group.id === id)!.title
      return make(`h${k + 1}`, { vi: `Luyện chữ: ${vi}`, en: `Letters: ${en}` }, { ...none, words: [], sentences: [], hangul: id })
    }),
    ...words.map((ids, k) =>
      make(`v${k + 1}`, NAMES.vocab(k + 1), { ...none, words: ids, sentences: lesson.sentences.filter((s) => partOf(s) === k) }),
    ),
    ...(lesson.grammar.length > 0
      ? [make('g', NAMES.grammar(), { dialogue: null, questions: [], sentences: lesson.sentences.filter((s) => s.blank !== undefined) })]
      : []),
    ...(lesson.dialogue ? [make('d', NAMES.text(), { grammar: [], sentences: [] })] : []),
    ...(canTestOut(lesson) ? [make('t', NAMES.review(), {})] : []),
    ...(lesson.sentences.some((s) => s.words.some((w) => /\p{Script=Han}/u.test(w.text))) ? [make('s', NAMES.speak(), {})] : []),
  ]
  if (!lecture) return rest
  // `~b` only when nothing else is required, so adding a lecture never reopens a done lesson
  const suffix = rest.some((p) => isRequiredPart(p.id)) ? 'l' : 'b'
  return [make(suffix, NAMES.lecture(), { words: [], grammar: [], sentences: [], dialogue: null, questions: [], lecture }), ...rest]
}

/** What a lesson says it teaches: its title and its lecture. */
const taughtText = ({ title, lecture = [] }: LessonContent) => [title.vi, ...lecture.flatMap((block) => (block.type === 'say' ? [block.text.vi] : []))].join(' ')

/**
 * The course with every lesson replaced by its parts. In a Korean beginners' course, the first lesson whose lecture
 * goes through a group of letters gets the practice of that group too.
 */
export function splitCourse(course: CourseContent): CourseContent {
  const given = new Set<string>()
  const lettersFor = (lesson: LessonContent): string[] => {
    if (course.language !== 'ko' || !course.intro) return []
    const groups = groupsTaughtIn(taughtText(lesson)).filter((id) => !given.has(id))
    for (const id of groups) given.add(id)
    return groups
  }
  return { ...course, chapters: course.chapters.map((c) => ({ ...c, lessons: c.lessons.flatMap((lesson) => splitLesson(lesson, lettersFor(lesson))) })) }
}
