import type { LessonQuestion, LessonSentence } from '../content/course.ts'
import type { ReadingContent } from '../content/reading.ts'
import type { StudyItem } from '../dictionary/studyItem.ts'

export type LessonExercise =
  | { type: 'listen-choice'; item: StudyItem; options: StudyItem[] }
  | { type: 'picture-choice'; item: StudyItem; options: StudyItem[] }
  | { type: 'sentence-order'; sentence: LessonSentence; tiles: string[]; listen: boolean }
  | { type: 'fill-blank'; sentence: LessonSentence; options: string[]; answer: string }
  /** `dialogue`: to read again, away from the lesson (the review). */
  | { type: 'comprehension'; question: LessonQuestion; dialogue?: ReadingContent }
