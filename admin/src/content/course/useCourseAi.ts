import { useEffect, useRef, useState, type Dispatch, type RefObject, type SetStateAction } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { courseLanguage, type CourseContent, type LessonContent } from '../../../../src/features/content/course.ts'
import { useDictionaryStore } from '../../../../src/features/dictionary/dictionaryContext.ts'
import { grammarPoints } from '../../../../src/data/grammar.ts'
import type { useDictionary } from '../../../../src/features/dictionary/dictionaryContext.ts'
import { getStudyItem } from '../../../../src/features/dictionary/studyItem.ts'
import { PINYIN_MAX_ITEMS } from '../../../../supabase/functions/ai-fill/reviewFixes.ts'
import { applyCourseFill } from '../../ai/aiFill.ts'
import { AiFillError, aiErrorMessage, callCourseLesson, callGrammarNote, callPinyin, getAiDailyLimit } from '../../ai/aiApi.ts'
import { packCalls, planCourseCheck } from '../../ai/contentReview.ts'
import { labelFor, loadReviews } from '../../ai/grammarReview.ts'
import type { useToast } from '../../components/toastContext.ts'
import { AdminApiError } from '../../lib/apiError.ts'
import { text } from '../../text.ts'
import { createContent, listContent, type ContentRow } from '../contentApi.ts'
import { loadAnnotate } from '../reading/pinyinEngine.ts'
import { ALL_PARTS, estimateCalls, notesToSubmit, planCompletion, type CompletionPlan, type PartsChoice } from './aiComplete.ts'
import type { BookInfo, CompletePhase } from './AiCompleteDialog.tsx'
import { openBookSource, type BookSource } from './bookSource.ts'
import { composeBrief, PART_IDS, type PartId } from './missingParts.ts'
import { assembleKoreanLesson, assembleLesson } from './pdfImport/buildLesson.ts'
import { listRecords, saveRecord, type ImportRecord } from './pdfImport/importRecord.ts'
import { buildOneLesson } from './pdfImport/useLessonBuilder.ts'
import { completionSteps } from './completionSteps.ts'
import type { ReviewItem } from './pdfImport/buildLesson.ts'
import { reviewKey } from './pdfImport/importRecord.ts'
import { applyPinyin, grammarDraft, grammarNoteRequest, pinyinTargets } from './reviewFixes.ts'
import { runCompletion } from './runCompletion.ts'

// A failed create of a note: not an AI error, so the run stops and says so
class RunStopped extends Error {}

export type GrammarNoteChoice = { slug: string; title: string }

export interface CourseAiDeps {
  client: SupabaseClient
  /** The course as edited right now (also during a run) */
  latest: RefObject<CourseContent>
  rowRef: RefObject<ContentRow>
  /** Applies a change to the latest course and saves it at once; throws (after showing why) when the save fails */
  saveNow: (append: (course: CourseContent) => CourseContent) => Promise<void>
  /** Adds a grammar slug to the items' lessons and saves; false when the save failed */
  attach: (slug: string, items: ReviewItem[]) => Promise<boolean>
  markSeen: (items: ReviewItem[]) => void
  /** Reads the import reviews again (the run adds some). */
  refreshReviews: () => void
  reviews: ReviewItem[]
  seen: ReadonlySet<string>
  dictionary: ReturnType<typeof useDictionary>
  grammarNotes: GrammarNoteChoice[]
  setGrammarNotes: Dispatch<SetStateAction<GrammarNoteChoice[]>>
  toast: ReturnType<typeof useToast>
  /** The course was saved with the confirmed source and sent for review */
  onCourseSent: (saved: ContentRow) => void
}

/** The course page's AI runs: notes for grammar points, pinyin fixes, blank filling and "AI completes the course". One at a time (`aiBusy`). */
// Review items of lessons the run supplemented, kept with the PDF imports' (see useImportReviews)
const AI_RECORD = 'ai-complete'
/** What the AI found wrong in the course the last time it read it. */
const CHECK_RECORD = 'ai-check'
const emptyRecord = (fingerprint: string): ImportRecord => ({ fingerprint, outline: { chapters: [], skipped: [], pageCount: 0 }, built: {}, chapters: {}, review: [], seen: [] })
const checkCalls = (course: CourseContent) => packCalls([planCourseCheck('', course)]).length

type Complete = {
  plan: CompletionPlan
  notes: ContentRow[]
  estimate: number
  pendingReviews: number
  pendingNotes: number
  limit: number | null
  choice: PartsChoice
  missing: Record<PartId | 'lecture', number>
  phase: CompletePhase
}

export function useCourseAi({ client, latest, rowRef, saveNow, attach, markSeen, refreshReviews, reviews, seen, dictionary, grammarNotes, setGrammarNotes, toast, onCourseSent }: CourseAiDeps) {
  const store = useDictionaryStore()
  // The run lives here, not in the checks: hiding the last point unmounts that section
  const [aiGrammarProgress, setAiGrammarProgress] = useState<string | null>(null)
  const writing = aiGrammarProgress !== null
  const [pinyinRunning, setPinyinRunning] = useState(false)
  const [fillRunning, setFillRunning] = useState(false)
  const [complete, setComplete] = useState<Complete | null>(null)
  const book = useRef<BookSource | null>(null)
  // Only the latest pick counts: a file still being read when another is picked or the dialog closes is closed on arrival
  const bookPick = useRef(0)
  const closeBook = () => {
    bookPick.current++
    void book.current?.close()
    book.current = null
  }
  const completing = complete?.phase.state === 'running'
  const stopComplete = useRef<AbortController | null>(null)
  // Leaving the page (in-app navigation) must not leave a hidden run saving and submitting
  useEffect(
    () => () => {
      stopComplete.current?.abort()
      closeBook()
    },
    [], // eslint-disable-line react-hooks/exhaustive-deps -- unmount only
  )
  const aiBusy = writing || pinyinRunning || fillRunning || completing
  const warnOnLeave = writing || completing
  useEffect(() => {
    if (!warnOnLeave) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [warnOnLeave])
  const notesRef = useRef(grammarNotes)
  useEffect(() => {
    notesRef.current = grammarNotes
  })
  const writeNote = async (items: ReviewItem[]) => {
    const reply = await callGrammarNote(client, grammarNoteRequest(latest.current, items))
    const draft = grammarDraft(reply)
    const taken = (slug: string) => grammarPoints.some((g) => g.id === slug) || notesRef.current.some((n) => n.slug === slug)
    for (let n = 1; ; n++) {
      const slug = n === 1 ? reply.slug : `${reply.slug}-${n}`
      if (n > 5) throw new RunStopped(text.error)
      if (taken(slug)) continue
      try {
        await createContent(client, 'grammar', slug, draft, '')
      } catch (error) {
        if (error instanceof AdminApiError && error.kind === 'duplicate') continue
        throw new RunStopped(text.error)
      }
      setGrammarNotes((notes) => [{ slug, title: reply.title }, ...notes.filter((x) => x.slug !== slug)])
      return (await attach(slug, items)) && slug
    }
  }
  // One point at a time; stops on the daily limit, a failed create or a failed save, skips a point on other AI errors
  const writeNotes = async (points: { detail: string; items: ReviewItem[] }[]) => {
    let done = 0
    let message = ''
    setAiGrammarProgress(text.course.checks.aiGrammarWorking(0, points.length))
    for (const { items } of points) {
      try {
        if (!(await writeNote(items))) break // saveNow showed why
        done++
        setAiGrammarProgress(text.course.checks.aiGrammarWorking(done, points.length))
      } catch (error) {
        if (error instanceof RunStopped) {
          message = error.message
          break
        }
        message = aiErrorMessage(error)
        if (error instanceof AiFillError && error.code === 'daily_limit') break
      }
    }
    setAiGrammarProgress(null)
    if (done > 0) toast.success(text.course.checks.aiGrammarDone(done))
    if (message !== '') toast.error(message)
  }

  // Applied to the content as it is when the reply arrives, so text typed meanwhile survives; saved batch by batch
  const applyAiFill = async (results: { id: string; vi: string }[]) => {
    let filled = 0
    await saveNow((course) => {
      const applied = applyCourseFill(course, results)
      filled = applied.filled
      return applied.content
    })
    return filled
  }

  // Batches of at most PINYIN_MAX_ITEMS (the server refuses more); each is saved, then its review items are marked seen.
  // False when a save failed. With `onAiError`, an AI error skips its batch instead of escaping
  const fixPinyin = async (
    items: ReviewItem[],
    onProgress: (done: number) => void,
    opts: { signal?: AbortSignal; onAiError?: (error: unknown) => void } = {},
  ) => {
    const { asks, byItem } = pinyinTargets(latest.current, items)
    const asked = new Map(asks.map((a) => [a.id, a.zh]))
    const finished = new Set<string>()
    for (let i = 0; i < asks.length; i += PINYIN_MAX_ITEMS) {
      if (opts.signal?.aborted) break
      let results
      try {
        results = await callPinyin(client, asks.slice(i, i + PINYIN_MAX_ITEMS))
      } catch (error) {
        if (!opts.onAiError) throw error
        opts.onAiError(error)
        continue
      }
      try {
        await saveNow((course) => {
          const applied = applyPinyin(course, results, asked)
          applied.done.forEach((id) => finished.add(id))
          return applied.course
        })
      } catch {
        return false // saveNow already shows why
      }
      markSeen(items.filter((item) => byItem.get(reviewKey(item))?.every((id) => finished.has(id))))
      onProgress(finished.size)
    }
    return true
  }

  const hanziOf = (itemId: Parameters<typeof getStudyItem>[1]) => getStudyItem(dictionary, itemId)?.entry.hanzi
  // The reviews as saved now: the run adds some, and the hook's copy is from the last render
  const freshPlan = (choice: PartsChoice) => {
    const records = listRecords(rowRef.current.id)
    return planCompletion(latest.current, records.flatMap((r) => r.review), new Set(records.flatMap((r) => r.seen)), hanziOf, choice)
  }
  const openComplete = async () => {
    try {
      const plan = planCompletion(latest.current, reviews, seen, hanziOf)
      const notes = notesToSubmit(latest.current, await listContent(client, { kind: 'grammar' }))
      const limit = await getAiDailyLimit(client).catch(() => null) // admins only: others see the estimate alone
      const stored = loadReviews()
      const pendingNotes = notes.filter((n) => labelFor(n, stored).state === 'pending').length
      const estimate = estimateCalls(plan, pendingNotes, checkCalls(latest.current))
      const missing = {
        ...Object.fromEntries(PART_IDS.map((part) => [part, plan.partLessons.filter((l) => l.need.includes(part)).length])),
        lecture: plan.lectureLessons.length,
      } as Record<PartId | 'lecture', number>
      closeBook()
      setComplete({ plan, notes, estimate, pendingReviews: pendingNotes + plan.grammarPoints.length, pendingNotes, limit, choice: ALL_PARTS, missing, phase: { state: 'confirm' } })
    } catch {
      toast.error(text.error)
    }
  }
  const chooseParts = (choice: PartsChoice) =>
    setComplete((c) => {
      if (!c) return c
      const plan = planCompletion(latest.current, reviews, seen, hanziOf, choice)
      return { ...c, choice, plan, estimate: estimateCalls(plan, c.pendingNotes, checkCalls(latest.current)) }
    })
  const korean = () => courseLanguage(latest.current) === 'ko'
  const chooseBook = async (file: File | null): Promise<BookInfo> => {
    closeBook()
    const pick = bookPick.current
    if (!file) return { bookLessons: [], scannedPages: 0, known: true }
    try {
      const source = await openBookSource(file, rowRef.current.id, korean() ? 'ko' : 'zh')
      if (pick !== bookPick.current) {
        void source.close()
        return { error: text.pdfImport.unreadable }
      }
      book.current = source
      return { bookLessons: [...source.ranges.keys()], scannedPages: source.scanned ? source.unreadPages : 0, known: source.ranges.size > 0 }
    } catch (error) {
      console.error('Could not read the PDF', error)
      return { error: text.pdfImport.unreadable }
    }
  }
  const lessonWords = (lesson: LessonContent) => (korean() ? (lesson.vocab ?? []).map((w) => w.text) : lesson.words.flatMap((id) => hanziOf(id) ?? []))
  const composeLesson = async (lesson: LessonContent, need: PartId[]) => {
    const course = latest.current
    const language = korean() ? 'ko' : 'zh'
    const reply = await callCourseLesson(client, composeBrief(lesson, { level: course.level, need, words: lessonWords(lesson) }), lesson.title.vi, [], language, { compose: true })
    // A Korean sentence is linked to the lesson's words: those it has count too when the AI wrote none
    const vocabulary = language === 'ko' && reply.vocabulary.length === 0 ? (lesson.vocab ?? []).map((w) => ({ zh: w.text, vi: w.meaning.vi })) : reply.vocabulary
    const asked = { ...reply, vocabulary, title: { ...reply.title, vi: lesson.title.vi } }
    return language === 'ko' ? assembleKoreanLesson(asked, lesson.id) : assembleLesson(asked, { id: lesson.id, store, annotate: await loadAnnotate() })
  }
  const buildFromBook = async (lesson: LessonContent, { from, to }: { from: number; to: number }) => {
    const source = book.current!
    const language = korean() ? 'ko' : 'zh'
    return buildOneLesson(client, {
      cleaned: await source.pagesFor(from, to), from, to, title: lesson.title.vi, grammar: [], id: lesson.id, store, language,
      ...(language === 'zh' && { annotate: await loadAnnotate() }),
      ...(source.koreanOnly && { koreanOnly: source.koreanOnly }),
    })
  }
  const addReviews = (items: ReviewItem[]) => {
    const contentId = rowRef.current.id
    const own = listRecords(contentId).find((r) => r.fingerprint === AI_RECORD) ?? emptyRecord(AI_RECORD)
    saveRecord(contentId, { ...own, review: [...own.review, ...items] })
  }
  const setFound = (items: ReviewItem[]) => {
    const contentId = rowRef.current.id
    const before = listRecords(contentId).find((r) => r.fingerprint === CHECK_RECORD) ?? emptyRecord(CHECK_RECORD)
    const review = [...new Map(items.map((item) => [reviewKey(item), item])).values()]
    // A remark the teacher ticked off stays so when the AI makes it again
    const ticked = new Set(before.seen)
    saveRecord(contentId, { ...before, review })
    return review.filter((item) => !ticked.has(reviewKey(item))).length
  }
  const lectureFor = (lesson: LessonContent) => ({
    title: lesson.title.vi,
    brief: `Giảng từ mới và ngữ pháp của bài "${lesson.title.vi}"`,
    words: lessonWords(lesson),
    grammar: lesson.grammar.map((slug) => notesRef.current.find((n) => n.slug === slug)?.title || slug),
    ...(korean() && { language: 'ko' as const }),
  })
  const setPhase = (phase: CompletePhase) => setComplete((c) => c && { ...c, phase })
  const startComplete = async (plan: CompletionPlan, listed: ContentRow[], courseSource: string, noteSource: string) => {
    if (stopComplete.current) return // a second click before the re-render
    const controller = new AbortController()
    stopComplete.current = controller
    setPhase({ state: 'running', step: null, progress: null })
    const choice = complete?.choice ?? ALL_PARTS
    let current = plan
    const steps = completionSteps({
      client, plan: () => current, signal: controller.signal, listed: new Set(listed.map((n) => n.id)), hanziOf, saveNow, applyAiFill, fixPinyin, writeNote, courseSource, noteSource,
      book: book.current, composeLesson, buildFromBook, addReviews, setFound, lectureFor,
      course: () => latest.current,
      courseRow: () => rowRef.current,
      onCourseSent,
      onProgress: (done, total) => setComplete((c) => c && (c.phase.state === 'running' ? { ...c, phase: { ...c.phase, progress: [done, total] } } : c)),
    })
    const report = await runCompletion(steps, plan, {
      signal: controller.signal,
      onStep: (step) => setPhase({ state: 'running', step, progress: null }),
      missingDialogue: plan.missingDialogue,
      replan: () => (current = freshPlan(choice)),
    })
    stopComplete.current = null
    closeBook()
    refreshReviews()
    setPhase({ state: 'done', report })
  }

  return {
    aiBusy,
    writing,
    pinyinRunning,
    setPinyinRunning,
    setFillRunning,
    aiGrammarProgress,
    writeNotes,
    applyAiFill,
    fixPinyin,
    complete,
    openComplete,
    startComplete,
    stopComplete: () => stopComplete.current?.abort(),
    closeComplete: () => {
      closeBook()
      setComplete(null)
    },
    chooseParts,
    chooseBook,
  }
}
