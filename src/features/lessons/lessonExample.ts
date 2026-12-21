import type { CourseContent, LessonSentence } from '../content/course.ts'
import type { StudyItem } from '../dictionary/studyItem.ts'
import { courseLessons } from '../courses/path.ts'

const LETTERS = /[\p{Script=Han}\p{Script=Hangul}]/gu
const lettersIn = (text: string) => text.match(LETTERS)?.length ?? 0
const textOf = (sentence: LessonSentence) => sentence.words.map((word) => word.text).join('')

/**
 * A sentence of the courses that uses the word, the first one taught: model sentences before dialogue lines.
 * Not one that is only the word itself ("你好！").
 */
export function lessonExample({ kind, entry: { hanzi } }: StudyItem, courses: readonly { course: CourseContent }[]): LessonSentence | undefined {
  const uses = (sentence: LessonSentence) =>
    (kind === 'character' ? textOf(sentence).includes(hanzi) : sentence.words.some((word) => word.text === hanzi || word.base === hanzi)) && lettersIn(textOf(sentence)) > lettersIn(hanzi)
  const lessons = courses.flatMap(({ course }) => courseLessons(course))
  return lessons.flatMap((lesson) => lesson.sentences).find(uses) ?? lessons.flatMap((lesson) => lesson.dialogue?.paragraphs ?? []).flatMap((paragraph) => paragraph.sentences).find(uses)
}
