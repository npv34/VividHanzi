import { isRecord } from '../../lib/guards.ts'
import { getLanguagePack, isLanguageCode, type LanguageCode } from '../../languages/index.ts'
import type { StudyItemId } from '../dictionary/studyItem.ts'
import { parseLecture, lectureErrors, type LectureBlock } from './lecture.ts'
import { isValidSlug, parseLocalizedText } from './localized.ts'
import { hasDuplicateOptions, parseQuestion, type LessonQuestion } from './question.ts'
import { parseReadingContent, parseWord, validateReading, type ReadingContent, type ReadingContentWord } from './reading.ts'
import type { LocalizedText } from './types.ts'

export { hasDuplicateOptions, type LessonQuestion }

export interface LessonSentence {
  words: ReadingContentWord[]
  translation: LocalizedText
  /** Index of the word used for fill-in-the-blank. */
  blank?: number
}

/** A Korean lesson's own vocabulary word (Chinese lessons point at the dictionary instead). */
export interface LessonWord {
  text: string
  meaning: LocalizedText
  example?: string
  hanja?: string
}

export interface LessonContent {
  id: string
  title: LocalizedText
  words: StudyItemId[]
  /** Korean lessons only. */
  vocab?: LessonWord[]
  meanings?: Partial<Record<StudyItemId, LocalizedText>>
  grammar: string[]
  sentences: LessonSentence[]
  dialogue: ReadingContent | null
  questions: LessonQuestion[]
  lecture?: LectureBlock[]
  /** Only on a part made by splitCourse: the group of letters to practise (see hangul/groups.ts). Never in saved content. */
  hangul?: string
}

export interface CourseChapter {
  id: string
  title: LocalizedText
  lessons: LessonContent[]
}

export interface CourseContent {
  title: LocalizedText
  description: LocalizedText
  level: number | null
  chapters: CourseChapter[]
  intro?: true
  /** Slug of the course to finish first (see courses/courseLock.ts). */
  requires?: string
  /** The language it teaches; unset is Chinese (courses made before there was a choice). */
  language?: LanguageCode
}

export const courseLanguage = (course: CourseContent): LanguageCode => course.language ?? 'zh'

export function emptyCourse(language?: LanguageCode): CourseContent {
  return { title: { vi: '' }, description: { vi: '' }, level: null, chapters: [], ...(language && { language }) }
}

/** Chapters and lessons share one id space: pass the union of both when generating an id. */
export function newLessonId(existing: ReadonlySet<string>): string {
  const alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789'
  for (;;) {
    const id = Array.from({ length: 8 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join('')
    if (!existing.has(id)) return id
  }
}

function isStudyItemId(value: unknown): value is StudyItemId {
  return typeof value === 'string' && (value.startsWith('word:') || value.startsWith('char:'))
}

function parseSentence(value: unknown): LessonSentence | null {
  if (!isRecord(value) || !Array.isArray(value.words)) return null
  const translation = parseLocalizedText(value.translation)
  if (!translation) return null
  const words = value.words.map(parseWord).filter((word): word is ReadingContentWord => word !== null)
  const { blank } = value
  // A dropped word would shift the index, so `blank` only survives when every word did.
  const hasBlank =
    words.length === value.words.length && typeof blank === 'number' && Number.isInteger(blank) && blank >= 0 && blank < words.length
  return { words, translation, ...(hasBlank && { blank }) }
}

function parseLessonWord(value: unknown): LessonWord | null {
  if (!isRecord(value) || typeof value.text !== 'string' || value.text.trim() === '') return null
  // A word with no meaning stays, so the teacher sees the error rather than losing the word
  const word: LessonWord = { text: value.text, meaning: parseLocalizedText(value.meaning) ?? { vi: '' } }
  if (typeof value.example === 'string' && value.example !== '') word.example = value.example
  if (typeof value.hanja === 'string' && value.hanja !== '') word.hanja = value.hanja
  return word
}

function parseLesson(value: unknown): LessonContent | null {
  if (!isRecord(value) || typeof value.id !== 'string') return null
  const title = parseLocalizedText(value.title)
  if (!title) return null
  const list = (items: unknown) => (Array.isArray(items) ? items : [])
  const dialogue = parseReadingContent(value.dialogue)
  const meanings: Partial<Record<StudyItemId, LocalizedText>> = {}
  let hasMeanings = false
  if (isRecord(value.meanings)) {
    for (const [id, text] of Object.entries(value.meanings)) {
      const meaning = parseLocalizedText(text)
      if (isStudyItemId(id) && meaning) {
        meanings[id] = meaning
        hasMeanings = true
      }
    }
  }
  const lecture = parseLecture(value.lecture)
  return {
    id: value.id,
    title,
    words: [...new Set(list(value.words).filter(isStudyItemId))],
    ...(hasMeanings && { meanings }),
    ...(Array.isArray(value.vocab) && { vocab: value.vocab.map(parseLessonWord).filter((w): w is LessonWord => w !== null) }),
    grammar: list(value.grammar).filter((slug): slug is string => typeof slug === 'string' && isValidSlug(slug)),
    sentences: list(value.sentences).map(parseSentence).filter((s): s is LessonSentence => s !== null),
    dialogue,
    questions: list(value.questions).map(parseQuestion).filter((q): q is LessonQuestion => q !== null),
    ...(lecture && { lecture }),
  }
}

function parseChapter(value: unknown, ids: Set<string>): CourseChapter | null {
  if (!isRecord(value) || typeof value.id !== 'string' || ids.has(value.id)) return null
  const title = parseLocalizedText(value.title)
  if (!title) return null
  ids.add(value.id)
  const lessons: LessonContent[] = []
  for (const raw of Array.isArray(value.lessons) ? value.lessons : []) {
    const lesson = parseLesson(raw)
    if (!lesson || ids.has(lesson.id)) continue
    ids.add(lesson.id)
    lessons.push(lesson)
  }
  return { id: value.id, title, lessons }
}

/** Structure only: never rejects content for a missing `vi`. Malformed or duplicate chapters, lessons and questions are dropped. */
export function parseCourseContent(data: unknown): CourseContent | null {
  if (!isRecord(data) || !Array.isArray(data.chapters)) return null
  // A language this app does not know: skip the course rather than show it as Chinese
  if (data.language !== undefined && !isLanguageCode(data.language)) return null
  const title = parseLocalizedText(data.title)
  if (!title) return null
  const ids = new Set<string>()
  const chapters: CourseChapter[] = []
  for (const raw of data.chapters) {
    const chapter = parseChapter(raw, ids)
    if (chapter) chapters.push(chapter)
  }
  const { level } = data
  return {
    title,
    description: parseLocalizedText(data.description) ?? { vi: '' },
    level: typeof level === 'number' && Number.isInteger(level) && level >= 1 && level <= 6 ? level : null,
    chapters,
    ...(data.intro === true && { intro: true as const }),
    ...(typeof data.requires === 'string' && isValidSlug(data.requires) && { requires: data.requires }),
    ...(isLanguageCode(data.language) && { language: data.language }),
  }
}

function noVi(text: LocalizedText | undefined): boolean {
  return text === undefined || text.vi.trim() === ''
}

/** A validation error and, when it belongs to one, its chapter and lesson (so the editor can point at them). */
export interface CourseIssue {
  message: string
  chapterId?: string
  lessonId?: string
}

/** Every rule of `validateCourse`, with each error located on its chapter and lesson. */
export function validateCourseLocated(content: CourseContent): { errors: CourseIssue[]; warnings: string[] } {
  const errors: CourseIssue[] = []
  const add = (message: string, chapterId?: string, lessonId?: string) => {
    errors.push({ message, ...(chapterId && { chapterId }), ...(lessonId && { lessonId }) })
  }
  let noMeaning = 0
  const pack = getLanguagePack(courseLanguage(content))
  const { wordProblem } = pack
  const korean = pack.code !== 'zh'
  if (noVi(content.title)) add('Thiếu tên khoá học tiếng Việt')
  if (content.chapters.length === 0) add('Cần ít nhất một chương')
  content.chapters.forEach((chapter, ci) => {
    const c = ci + 1
    if (noVi(chapter.title)) add(`Chương ${c} thiếu tên tiếng Việt`, chapter.id)
    if (chapter.lessons.length === 0) add(`Chương ${c} chưa có bài nào`, chapter.id)
    chapter.lessons.forEach((lesson, li) => {
      const at = `Chương ${c} bài ${li + 1}`
      const push = (message: string) => add(message, chapter.id, lesson.id)
      if (noVi(lesson.title)) push(`${at} thiếu tên tiếng Việt`)
      const vocab = lesson.vocab ?? []
      if ((korean ? vocab.length : lesson.words.length) === 0 && !lesson.lecture) push(`${at} chưa có từ mới nào`)
      if (korean) {
        const seen = new Set<string>()
        for (const word of vocab) {
          if (noVi(word.meaning)) push(`${at}: từ "${word.text}" thiếu nghĩa tiếng Việt`)
          // The learner app tells a Korean word by its Hangul (see languages/koreanWords.ts)
          if (!/\p{Script=Hangul}/u.test(word.text)) push(`${at}: từ "${word.text}" không có chữ Hàn`)
          const problem = wordProblem({ text: word.text })
          if (problem) push(`${at}: ${problem}`)
          if (seen.has(word.text)) push(`${at}: từ "${word.text}" bị lặp`)
          seen.add(word.text)
        }
      } else noMeaning += new Set(lesson.words.filter((id) => noVi(lesson.meanings?.[id]))).size
      const baseError = (word: ReadingContentWord) =>
        korean && word.base !== undefined && !vocab.some((w) => w.text === word.base) ? `"${word.text}" trỏ tới từ gốc "${word.base}" không có trong từ vựng` : null
      for (const error of lectureErrors(lesson.lecture ?? [], pack)) push(`${at} bài giảng ${error}`)
      lesson.sentences.forEach((sentence, si) => {
        if (noVi(sentence.translation)) push(`${at} câu mẫu ${si + 1} thiếu bản dịch tiếng Việt`)
        for (const word of sentence.words) {
          for (const problem of [wordProblem(word), baseError(word)]) if (problem) push(`${at} câu mẫu ${si + 1}: ${problem}`)
        }
      })
      lesson.questions.forEach((question, qi) => {
        if (noVi(question.prompt) || question.options.some(noVi)) push(`${at} câu hỏi ${qi + 1} thiếu nội dung tiếng Việt`)
        if (hasDuplicateOptions(question)) push(`${at} câu hỏi ${qi + 1}: hai lựa chọn trùng nhau`)
      })
      // The learner app shows them after the dialogue, and drops them without one
      if (lesson.questions.length > 0 && !lesson.dialogue) push(`${at} có câu hỏi đọc hiểu nhưng chưa có hội thoại`)
      if (lesson.dialogue) {
        const { dialogue } = lesson
        for (const error of validateReading(dialogue, pack).errors) push(`${at} hội thoại: ${error}`)
        const words = [...dialogue.title.words, ...dialogue.paragraphs.flatMap((p) => [...(p.speaker?.words ?? []), ...p.sentences.flatMap((x) => x.words)])]
        for (const word of words) {
          const problem = baseError(word)
          if (problem) push(`${at} hội thoại: ${problem}`)
        }
      }
    })
  })
  return { errors, warnings: noMeaning > 0 ? [`${noMeaning} từ chưa có nghĩa tiếng Việt`] : [] }
}

export function validateCourse(content: CourseContent): { errors: string[]; warnings: string[] } {
  const { errors, warnings } = validateCourseLocated(content)
  return { errors: errors.map((error) => error.message), warnings }
}
