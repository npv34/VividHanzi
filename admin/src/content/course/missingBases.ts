/**
 * A Korean lesson's sentences and dialogue point their words at a base word of the lesson's vocab ("주말에" → "주말").
 * A base the vocab lacks blocks the review; adding it to the vocab (meaning left for the AI fill) clears that.
 */
import { courseLanguage, type CourseContent, type LessonContent, type LessonWord } from '../../../../src/features/content/course.ts'
import type { ReadingContentSentence } from '../../../../src/features/content/reading.ts'

const sentencesOf = (lesson: LessonContent): ReadingContentSentence[] => [
  ...lesson.sentences,
  ...(lesson.dialogue ? [lesson.dialogue.title, ...lesson.dialogue.paragraphs.flatMap((p) => [...(p.speaker ? [p.speaker] : []), ...p.sentences])] : []),
]

/** Each base word the lesson points at that its vocab lacks, once, in the order met. */
export function missingBases(lesson: LessonContent): string[] {
  const known = new Set((lesson.vocab ?? []).map((w) => w.text))
  const bases = sentencesOf(lesson).flatMap((s) => s.words.flatMap((w) => (w.base !== undefined && !known.has(w.base) ? [w.base] : [])))
  return [...new Set(bases)]
}

/** The lesson with its missing base words added to the vocab, meanings from `known` where it has them. */
export function withMissingBases(lesson: LessonContent, known: readonly LessonWord[] = []): LessonContent {
  const missing = missingBases(lesson)
  if (missing.length === 0) return lesson
  const added = missing.map((text) => known.find((w) => w.text === text) ?? { text, meaning: { vi: '' } })
  return { ...lesson, vocab: [...(lesson.vocab ?? []), ...added] }
}

/** Every Korean lesson of the course given its missing base words; `added` counts them. */
export function addMissingBases(course: CourseContent): { course: CourseContent; added: number } {
  if (courseLanguage(course) !== 'ko') return { course, added: 0 }
  let added = 0
  const chapters = course.chapters.map((chapter) => ({
    ...chapter,
    lessons: chapter.lessons.map((lesson) => {
      added += missingBases(lesson).length
      return withMissingBases(lesson)
    }),
  }))
  return { course: added > 0 ? { ...course, chapters } : course, added }
}
