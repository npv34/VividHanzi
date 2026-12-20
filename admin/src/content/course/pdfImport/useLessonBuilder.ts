import { useEffect, useRef, useState, type RefObject } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { newLessonId, type CourseContent } from '../../../../../src/features/content/course.ts'
import { useDictionaryStore } from '../../../../../src/features/dictionary/dictionaryContext.ts'
import { AiFillError, callCourseLesson } from '../../../ai/aiApi.ts'
import { contentTitle, listContent } from '../../contentApi.ts'
import { text } from '../../../text.ts'
import { useAnnotate } from '../../reading/pinyinEngine.ts'
import { assembleKoreanLesson, assembleLesson, grammarCatalog, LESSON_TEXT_LIMIT, lessonText } from './buildLesson.ts'
import { appendImported, type ImportRecord } from './importRecord.ts'
import { selectedLessons, type DraftOutline } from './outlineEdits.ts'
import { cleanPages, type PdfBook } from './pdfPages.ts'
import { OCR_LANGUAGES, ocrConcurrency, openOcr, type Ocr } from './ocr.ts'

export type BuildStatus = {
  running: boolean
  index: number
  total: number
  title: string
  built: number
  failed: string[]
  finished: boolean
  message: string | null
}
const idle: BuildStatus = { running: false, index: 0, total: 0, title: '', built: 0, failed: [], finished: false, message: null }
// Stop the whole build; any other code only spoils one lesson
const STOPPING = ['daily_limit', 'no_provider', 'missing_key', 'provider_not_allowed']

/** The grammar notes the AI may pick from: the built-in ones and the ones teachers wrote. */
export async function loadGrammarCatalog(client: SupabaseClient) {
  let extra: { slug: string; title: string }[] = []
  try {
    extra = (await listContent(client, { kind: 'grammar' })).map((row) => ({ slug: row.slug, title: contentTitle(row.kind, row.draft) }))
  } catch {
    // Only the built-in grammar notes then
  }
  return grammarCatalog(extra)
}

type Built = Awaited<ReturnType<typeof assembleLesson>>
type Annotate = NonNullable<ReturnType<typeof useAnnotate>['annotate']>

/** One AI call turning pages `from`..`to` into a lesson called `title` (the title the teacher sees wins). */
export async function buildOneLesson(
  client: SupabaseClient,
  { cleaned, from, to, title, grammar, id, store, annotate, language = 'zh', koreanOnly }: {
    cleaned: ReturnType<typeof cleanPages>
    from: number
    to: number
    title: string
    grammar: ReturnType<typeof grammarCatalog>
    id: string
    /** Chinese only: Korean needs neither the dictionary nor the pinyin engine. */
    store?: ReturnType<typeof useDictionaryStore>
    /** A scanned Korean book: the lesson's pages read again for Korean alone (OCR, second reading). */
    koreanOnly?: (from: number, to: number) => Promise<string>
    annotate?: Annotate | null
    language?: 'zh' | 'ko'
  },
): Promise<Built> {
  const first = lessonText(cleaned, from, to)
  // The second reading goes after the first, each in half the limit; the AI takes the Korean from it (see the Korean lesson prompt)
  const half = Math.floor(LESSON_TEXT_LIMIT / 2) - 50
  const second = koreanOnly ? await koreanOnly(from, to) : ''
  const source = koreanOnly
    ? {
        text: `${first.text.slice(0, half)}\n\n=== Chỉ chữ Hàn (nhận dạng lượt 2) ===\n${second.slice(0, half)}`,
        truncated: first.truncated || first.text.length > half || second.length > half,
      }
    : first
  const korean = language === 'ko'
  // Grammar notes are Chinese: a Korean lesson is offered none
  const asked = korean ? await callCourseLesson(client, source.text, title, [], 'ko') : await callCourseLesson(client, source.text, title, grammar)
  // The dialogue title translation follows the title
  const reply = { ...asked, title: { ...asked.title, vi: title.trim() || asked.title.vi } }
  const made = korean ? assembleKoreanLesson(reply, id) : await assembleLesson(reply, { id, store: store!, annotate: annotate! })
  const scanNote = koreanOnly ? [{ lessonId: id, kind: 'ai_problem' as const, detail: 'Dựng từ bản scan (OCR): kiểm tra kỹ chữ Hàn, nghĩa và câu hỏi' }] : []
  const review = [...made.review, ...scanNote, ...(source.truncated ? [{ lessonId: id, kind: 'truncated' as const, detail: title }] : [])]
  return { ...made, review }
}

type Deps = {
  client: SupabaseClient
  recordRef: RefObject<ImportRecord | null>
  commit: (record: ImportRecord) => void
  onSourceSuggestion: (source: string) => void
  onLessonBuilt: (append: (course: CourseContent) => CourseContent) => Promise<void>
  language?: 'zh' | 'ko'
  /** The PDF itself: a scanned Korean book is read again, Korean only, lesson by lesson. */
  file?: File | null
}

/** Builds the selected, not yet built lessons one after another, saving each through onLessonBuilt. */
export function useLessonBuilder({ client, recordRef, commit, onSourceSuggestion, onLessonBuilt, language = 'zh', file }: Deps) {
  const store = useDictionaryStore()
  const { annotate } = useAnnotate()
  const [status, setStatus] = useState<BuildStatus>(idle)
  const stopRef = useRef(false)
  const runningRef = useRef(false)

  // Closing the dialog keeps the build going (Dừng stops it); only unmounting stops it
  useEffect(
    () => () => {
      stopRef.current = true
    },
    [],
  )

  const build = async (book: PdfBook, draft: DraftOutline) => {
    const first = recordRef.current
    if (!first || runningRef.current) return
    if (!annotate && language === 'zh') return setStatus({ ...idle, message: text.pdfImport.noPinyin })
    runningRef.current = true
    stopRef.current = false
    const todo = selectedLessons(draft).filter(({ lesson }) => !(lesson.key in first.built))
    if (Object.keys(first.built).length === 0) {
      const title = book.title || book.fileName
      onSourceSuggestion(book.author ? `${title} — ${book.author}` : title)
    }
    const state: BuildStatus = { ...idle, running: true, total: todo.length }
    const show = (change: Partial<BuildStatus>) => setStatus({ ...Object.assign(state, change) })
    show({})
    const grammar = await loadGrammarCatalog(client)
    // A scanned Korean book: one Korean-only reader for the whole run, closed at the end
    let reader: Ocr | undefined
    const koreanOnly =
      book.scanned && language === 'ko' && file
        ? async (from: number, to: number) => {
            reader ??= await openOcr(file, OCR_LANGUAGES.ko.alone, ocrConcurrency())
            const numbers = Array.from({ length: to - from + 1 }, (_, i) => from + i)
            const pages = await Promise.all(numbers.map((n) => reader!.pageLines(n)))
            return pages.map((lines, i) => `[p${numbers[i]}]\n${lines.join('\n')}`).join('\n\n')
          }
        : undefined
    const cleaned = cleanPages(book.pages)
    let message: string | null = null
    // Two lessons failing in a row means the AI itself is failing: stop before more calls are charged
    let failedInARow = 0
    for (let i = 0; i < todo.length && !stopRef.current; i++) {
      const { chapter, lesson } = todo[i]!
      show({ index: i, title: lesson.title })
      let made: Built
      try {
        made = await buildOneLesson(client, { cleaned, from: lesson.from, to: lesson.to, title: lesson.title, grammar, id: '', store, annotate, language, koreanOnly })
      } catch (error) {
        const code = error instanceof AiFillError ? error.code : 'other'
        if (STOPPING.includes(code)) {
          message = (text.ai.errors as Record<string, string>)[code] ?? text.ai.errors.other
          break
        }
        show({ failed: [...state.failed, lesson.title] })
        if (++failedInARow >= 2) {
          message = text.pdfImport.failingInARow
          break
        }
        continue
      }
      failedInARow = 0
      let next: ImportRecord | undefined
      try {
        await onLessonBuilt((course) => {
          // The id is chosen against the course as it is now, so it cannot collide with the latest content
          const id = newLessonId(new Set(course.chapters.flatMap((c) => [c.id, ...c.lessons.map((l) => l.id)])))
          const result = appendImported(course, recordRef.current!, chapter, { ...made.lesson, id }, lesson.key, made.review.map((r) => ({ ...r, lessonId: id })))
          next = result.record
          return result.course
        })
      } catch {
        message = text.pdfImport.saveFailed
        break
      }
      if (next) commit(next)
      show({ built: state.built + 1 })
    }
    await (reader as Ocr | undefined)?.close()
    runningRef.current = false
    show({ running: false, message, finished: message === null })
  }

  return { status, build, reset: () => !runningRef.current && setStatus(idle), stop: () => (stopRef.current = true) }
}
