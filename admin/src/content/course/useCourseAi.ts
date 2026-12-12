import { useEffect, useRef, useState, type Dispatch, type RefObject, type SetStateAction } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { CourseContent } from '../../../../src/features/content/course.ts'
import { grammarPoints } from '../../../../src/data/grammar.ts'
import type { useDictionary } from '../../../../src/features/dictionary/dictionaryContext.ts'
import { getStudyItem } from '../../../../src/features/dictionary/studyItem.ts'
import { PINYIN_MAX_ITEMS } from '../../../../supabase/functions/ai-fill/reviewFixes.ts'
import { applyCourseFill } from '../../ai/aiFill.ts'
import { AiFillError, aiErrorMessage, callGrammarNote, callPinyin, getAiDailyLimit } from '../../ai/aiApi.ts'
import { labelFor, loadReviews } from '../../ai/grammarReview.ts'
import type { useToast } from '../../components/toastContext.ts'
import { AdminApiError } from '../../lib/apiError.ts'
import { text } from '../../text.ts'
import { createContent, listContent, type ContentRow } from '../contentApi.ts'
import { estimateCalls, notesToSubmit, planCompletion, type CompletionPlan } from './aiComplete.ts'
import type { CompletePhase } from './AiCompleteDialog.tsx'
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
export function useCourseAi({ client, latest, rowRef, saveNow, attach, markSeen, reviews, seen, dictionary, grammarNotes, setGrammarNotes, toast, onCourseSent }: CourseAiDeps) {
  // The run lives here, not in the checks: hiding the last point unmounts that section
  const [aiGrammarProgress, setAiGrammarProgress] = useState<string | null>(null)
  const writing = aiGrammarProgress !== null
  const [pinyinRunning, setPinyinRunning] = useState(false)
  const [fillRunning, setFillRunning] = useState(false)
  const [complete, setComplete] = useState<{ plan: CompletionPlan; notes: ContentRow[]; estimate: number; pendingReviews: number; limit: number | null; phase: CompletePhase } | null>(null)
  const completing = complete?.phase.state === 'running'
  const stopComplete = useRef<AbortController | null>(null)
  // Leaving the page (in-app navigation) must not leave a hidden run saving and submitting
  useEffect(() => () => stopComplete.current?.abort(), [])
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
  const openComplete = async () => {
    try {
      const plan = planCompletion(latest.current, reviews, seen, hanziOf)
      const notes = notesToSubmit(latest.current, await listContent(client, { kind: 'grammar' }))
      const limit = await getAiDailyLimit(client).catch(() => null) // admins only: others see the estimate alone
      const stored = loadReviews()
      const pendingNotes = notes.filter((n) => labelFor(n, stored).state === 'pending').length
      const estimate = estimateCalls(plan, pendingNotes)
      setComplete({ plan, notes, estimate, pendingReviews: pendingNotes + plan.grammarPoints.length, limit, phase: { state: 'confirm' } })
    } catch {
      toast.error(text.error)
    }
  }
  const setPhase = (phase: CompletePhase) => setComplete((c) => c && { ...c, phase })
  const startComplete = async (plan: CompletionPlan, listed: ContentRow[], courseSource: string, noteSource: string) => {
    if (stopComplete.current) return // a second click before the re-render
    const controller = new AbortController()
    stopComplete.current = controller
    setPhase({ state: 'running', step: null, progress: null })
    const steps = completionSteps({
      client, plan, signal: controller.signal, listed: new Set(listed.map((n) => n.id)), hanziOf, saveNow, applyAiFill, fixPinyin, writeNote, courseSource, noteSource,
      course: () => latest.current,
      courseRow: () => rowRef.current,
      onCourseSent,
      onProgress: (done, total) => setComplete((c) => c && (c.phase.state === 'running' ? { ...c, phase: { ...c.phase, progress: [done, total] } } : c)),
    })
    const report = await runCompletion(steps, plan, {
      signal: controller.signal,
      onStep: (step) => setPhase({ state: 'running', step, progress: null }),
      missingDialogue: plan.missingDialogue,
    })
    stopComplete.current = null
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
    closeComplete: () => setComplete(null),
  }
}
