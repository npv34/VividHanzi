import type { SupabaseClient } from '@supabase/supabase-js'
import type { CourseContent } from '../../../../src/features/content/course.ts'
import type { StudyItemId } from '../../../../src/features/dictionary/studyItem.ts'
import { AiFillError, aiErrorMessage, callAiFill, callContentReview, callQuestions } from '../../ai/aiApi.ts'
import { chunkItems, courseBlanks } from '../../ai/aiFill.ts'
import { runContentReview } from '../../ai/contentReview.ts'
import { labelFor, loadReviews, saveReviews } from '../../ai/grammarReview.ts'
import { text } from '../../text.ts'
import { contentTitle, listContent, saveContent, submitContent, type ContentRow } from '../contentApi.ts'
import { toFailure } from '../contentFailure.ts'
import type { CompletionPlan } from './aiComplete.ts'
import { notesToSubmit } from './aiComplete.ts'
import { updateLesson } from './courseEdits.ts'
import type { ReviewItem } from './pdfImport/buildLesson.ts'
import { appendQuestions, questionsRequest } from './questionsRequest.ts'
import { pinyinTargets } from './reviewFixes.ts'
import type { CompletionSteps, StepResult } from './runCompletion.ts'
import { courseLanguage } from '../../../../src/features/content/course.ts'

export interface StepDeps {
  client: SupabaseClient
  plan: CompletionPlan
  signal: AbortSignal
  course: () => CourseContent
  courseRow: () => ContentRow
  onCourseSent: (row: ContentRow) => void
  hanziOf: (id: StudyItemId) => string | undefined
  saveNow: (change: (course: CourseContent) => CourseContent) => Promise<void>
  applyAiFill: (results: { id: string; vi: string }[]) => Promise<number>
  fixPinyin: (items: ReviewItem[], onProgress: (done: number) => void, opts: { signal: AbortSignal; onAiError: (error: unknown) => void }) => Promise<boolean>
  /** The slug of the note it created, or false when saving the course failed. */
  writeNote: (items: ReviewItem[]) => Promise<string | false>
  /** Ids of the notes the person saw listed when ticking the rights box. */
  listed: ReadonlySet<string>
  courseSource: string
  noteSource: string
  onProgress: (done: number, total: number) => void
}

// An AI error on one item skips it; the daily limit, an AI that cannot run at all and save errors stop the run
const STOPPING = ['daily_limit', 'no_provider', 'missing_key', 'provider_not_allowed']
const skipOrThrow = (error: unknown, failed: StepResult['failed'], name: string) => {
  if (!(error instanceof AiFillError) || STOPPING.includes(error.code)) throw error
  failed.push({ name, reason: aiErrorMessage(error) })
}
/** Runs a step on a result it fills in; an error that stops the step carries the result so far. */
const track = async (work: (r: StepResult) => Promise<void>): Promise<StepResult> => {
  const r: StepResult = { done: 0, failed: [] }
  try {
    await work(r)
  } catch (error) {
    if (typeof error === 'object' && error) (error as { partial?: StepResult }).partial = r
    throw error
  }
  return r
}
// The slug when the note has no title to show
const noteName = (note: ContentRow) => {
  const title = contentTitle('grammar', note.draft)
  return title === contentTitle('grammar', null) ? note.slug : title
}
const reason = (error: unknown) => {
  const f = toFailure(error)
  return f.kind === 'conflict' ? text.bulk.publishConflict : f.message
}

/** The six steps of "AI completes the course"; each works from the course as it is when it starts. */
export function completionSteps(d: StepDeps): CompletionSteps {
  const { client, plan, signal } = d
  // Notes written by step 3 of this run count as listed: the person ticked for "the notes AI writes" too
  const created = new Set<string>()
  const notes = async () =>
    notesToSubmit(d.course(), await listContent(client, { kind: 'grammar' })).filter((r) => d.listed.has(r.id) || created.has(r.slug))
  return {
    fill: () =>
      track(async (r) => {
        const batches = chunkItems(courseBlanks(d.course(), d.hanziOf))
        for (const [i, batch] of batches.entries()) {
          if (signal.aborted) return void (r.stopped = true)
          let results
          try {
            results = await callAiFill(client, 'reading', batch, courseLanguage(d.course()))
          } catch (error) {
            skipOrThrow(error, r.failed, text.course.complete.fillBatch(i + 1))
            continue
          }
          r.done += await d.applyAiFill(results)
          d.onProgress(i + 1, batches.length)
        }
      }),
    pinyin: () =>
      track(async (r) => {
        const total = pinyinTargets(d.course(), plan.pinyinItems).asks.length
        const saved = await d.fixPinyin(plan.pinyinItems, (n) => d.onProgress((r.done = n), total), {
          signal,
          onAiError: (error) => skipOrThrow(error, r.failed, text.course.complete.pinyinBatch),
        })
        if (!saved) throw new Error(text.error) // saveNow showed why
        r.stopped = signal.aborted
      }),
    grammar: () =>
      track(async (r) => {
        for (const point of plan.grammarPoints) {
          if (signal.aborted) return void (r.stopped = true)
          try {
            const slug = await d.writeNote(point.items)
            if (!slug) throw new Error(text.error) // saveNow showed why
            created.add(slug)
            r.done++
          } catch (error) {
            skipOrThrow(error, r.failed, point.detail)
          }
          d.onProgress(r.done + r.failed.length, plan.grammarPoints.length)
        }
      }),
    questions: () =>
      track(async (r) => {
        for (const lessonId of plan.questionLessons) {
          if (signal.aborted) return void (r.stopped = true)
          const lesson = d.course().chapters.flatMap((c) => c.lessons).find((l) => l.id === lessonId)
          const request = lesson && questionsRequest(lesson)
          if (!lesson || !request) continue
          try {
            // A Korean dialogue is asked about as Korean
            const made = await callQuestions(client, courseLanguage(d.course()) === 'ko' ? { ...request, language: 'ko' } : request)
            await d.saveNow((course) => {
              const now = course.chapters.flatMap((c) => c.lessons).find((l) => l.id === lessonId)
              return now ? updateLesson(course, { ...now, questions: appendQuestions(now.questions, made) }) : course
            })
            r.done++
          } catch (error) {
            skipOrThrow(error, r.failed, lesson.title.vi)
          }
          d.onProgress(r.done + r.failed.length, plan.questionLessons.length)
        }
      }),
    review: () =>
      track(async (r) => {
        const stored = loadReviews()
        const pending = (await notes()).filter((n) => labelFor(n, stored).state === 'pending')
        const { error } = await runContentReview(pending, (batch) => callContentReview(client, batch), {
          signal,
          onBatch: (batch) => {
            saveReviews({ ...loadReviews(), ...batch })
            d.onProgress((r.done += Object.keys(batch).length), pending.length)
          },
        })
        if (error) skipOrThrow(error, r.failed, text.course.complete.reviewBatch)
        r.stopped = signal.aborted
      }),
    submit: () =>
      track(async (r) => {
        const course = d.courseRow()
        if (signal.aborted) return void (r.stopped = true)
        try {
          const saved = await saveContent(client, course, d.course(), d.courseSource, true)
          d.onCourseSent(saved)
          d.onCourseSent(await submitContent(client, saved))
          r.done++
        } catch (error) {
          r.failed.push({ name: course.slug, reason: reason(error) })
        }
        const rows = await notes()
        for (const note of rows) {
          if (signal.aborted) return void (r.stopped = true)
          try {
            const saved = await saveContent(client, note, note.draft, note.source.trim() || d.noteSource, true)
            const sent = await submitContent(client, saved)
            // Only the source changed: the AI review of this version still holds
            const reviews = loadReviews()
            const review = reviews[note.id]
            if (review?.updatedAt === note.updatedAt) saveReviews({ ...reviews, [note.id]: { ...review, updatedAt: sent.updatedAt } })
            r.done++
          } catch (error) {
            r.failed.push({ name: noteName(note), reason: reason(error) })
          }
          d.onProgress(r.done + r.failed.length, rows.length + 1)
        }
      }),
  }
}
