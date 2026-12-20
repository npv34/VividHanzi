import { courseLanguage, type CourseContent, type LessonContent } from '../features/content/course.ts'
import type { LocalizedText } from '../features/content/types.ts'
import type { Word } from '../features/dictionary/types.ts'
import type { StudyItemId } from '../features/dictionary/studyItem.ts'
import { HANGUL } from './script.ts'
import type { LanguageCode } from './types.ts'

const idOf = (text: string): StudyItemId => `word:${text}`

/** A Korean course's vocabulary as dictionary words (Hangul, no pinyin), each once: lessons point at them like at HSK words. */
export function koreanStudyWords(course: CourseContent): Word[] {
  if (courseLanguage(course) !== 'ko') return []
  const words = new Map<string, Word>()
  for (const lesson of course.chapters.flatMap((c) => c.lessons)) {
    for (const { text, meaning } of lesson.vocab ?? []) {
      if (!words.has(text)) words.set(text, { id: text, hanzi: text, pinyin: '', meanings: { en: [meaning.en ?? meaning.vi], vi: [meaning.vi] } })
    }
  }
  return [...words.values()]
}

function asStudyLesson(lesson: LessonContent): LessonContent {
  const vocab = lesson.vocab ?? []
  const meanings: Partial<Record<StudyItemId, LocalizedText>> = { ...lesson.meanings }
  for (const { text, meaning } of vocab) meanings[idOf(text)] ??= meaning
  return { ...lesson, words: [...new Set(vocab.map((w) => idOf(w.text)))], meanings }
}

/** A Korean course with each lesson's vocabulary as its words and meanings; a Chinese course as it is. */
export function asStudyCourse(course: CourseContent): CourseContent {
  if (courseLanguage(course) !== 'ko') return course
  return { ...course, chapters: course.chapters.map((c) => ({ ...c, lessons: c.lessons.map(asStudyLesson) })) }
}

/** The language of a studied item: Korean words are Hangul (course validation wants it), everything else is Chinese. */
export const itemLanguage = (id: StudyItemId): LanguageCode => (HANGUL.test(id) ? 'ko' : 'zh')
