import type { LessonQuestion, LessonSentence } from '../content/course.ts'
import type { LocalizedText } from '../content/types.ts'
import type { GrammarNote } from '../grammar/types.ts'
import type { ReadingContent } from '../content/reading.ts'
import type { StudyItem } from '../dictionary/studyItem.ts'

export type LessonExercise =
  | { type: 'listen-choice'; item: StudyItem; options: StudyItem[] }
  /** Hear a two-syllable word, pick its tones: `answer` and `options` are tone pairs such as '3-4' (5 is neutral). */
  | { type: 'listen-tones'; item: StudyItem; options: string[]; answer: string }
  /** Hear a sentence, type it: its characters or, in Chinese, its pinyin. */
  | { type: 'dictation'; sentence: LessonSentence }
  /** Hear a sentence, pick what it means: the right option is the sentence's own translation. */
  | { type: 'listen-meaning'; sentence: LessonSentence; options: LocalizedText[] }
  | { type: 'picture-choice'; item: StudyItem; options: StudyItem[] }
  | { type: 'sentence-order'; sentence: LessonSentence; tiles: string[]; listen: boolean; note?: GrammarNote }
  /** `note`: the grammar it practises, to explain a wrong answer. */
  | { type: 'fill-blank'; sentence: LessonSentence; options: string[]; answer: string; note?: GrammarNote }
  /** `dialogue`: to read again, away from the lesson (the review). */
  | { type: 'comprehension'; question: LessonQuestion; dialogue?: ReadingContent }
