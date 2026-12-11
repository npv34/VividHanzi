import type { SupabaseClient } from '@supabase/supabase-js'
import type { CourseContent } from '../../../../src/features/content/course.ts'
import type { StudyItemId } from '../../../../src/features/dictionary/studyItem.ts'
import { AiFillError, aiErrorMessage, callAiFill, callGrammarReview, callQuestions } from '../../ai/aiApi.ts'
import { chunkItems, courseBlanks } from '../../ai/aiFill.ts'
import { labelFor, loadReviews, runReview, saveReviews } from '../../ai/grammarReview.ts'
import { text } from '../../text.ts'
import { listContent, saveContent, submitContent, type ContentRow } from '../contentApi.ts'
import { toFailure } from '../contentFailure.ts'
import type { CompletionPlan } from './aiComplete.ts'
import { notesToSubmit } from './aiComplete.ts'
import { updateLesson } from './courseEdits.ts'
import type { ReviewItem } from './pdfImport/buildLesson.ts'
import { appendQuestions, questionsRequest } from './questionsRequest.ts'
import { pinyinTargets } from './reviewFixes.ts'
import type { CompletionSteps, StepResult } from './runCompletion.ts'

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
const STOPPING = ['daily_limit', 'no_provider', 'missing_key']
const skipOrThrow = (error: unknown, failed: StepResult['failed'], name: string) => {
  if (!(error instanceof AiFillError) || STOPPING.includes(error.code)) throw error
  failed.push({ name, reason: aiErrorMessage(error) })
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
    async fill() {
      const batches = chunkItems(courseBlanks(d.course(), d.hanziOf))
      let done = 0
      const failed: StepResult['failed'] = []
      for (const [i, batch] of batches.entries()) {
        if (signal.aborted) break
        let results
        try {
          results = await callAiFill(client, 'reading', batch)
        } catch (error) {
          skipOrThrow(error, failed, text.course.complete.fillBatch(i + 1))
          continue
        }
        done += await d.applyAiFill(results)
        d.onProgress(i + 1, batches.length)
      }
      return { done, failed }
    },
    async pinyin() {
      const total = pinyinTargets(d.course(), plan.pinyinItems).asks.length
      let done = 0
      const failed: StepResult['failed'] = []
      const saved = await d.fixPinyin(plan.pinyinItems, (n) => d.onProgress((done = n), total), {
        signal,
        onAiError: (error) => skipOrThrow(error, failed, text.course.complete.pinyinBatch),
      })
      if (!saved) throw new Error(text.error) // saveNow showed why
      return { done, failed }
    },
    async grammar() {
      const failed: StepResult['failed'] = []
      let done = 0
      for (const point of plan.grammarPoints) {
        if (signal.aborted) break
        try {
          const slug = await d.writeNote(point.items)
          if (!slug) throw new Error(text.error) // saveNow showed why
          created.add(slug)
          done++
        } catch (error) {
          skipOrThrow(error, failed, point.detail)
        }
        d.onProgress(done + failed.length, plan.grammarPoints.length)
      }
      return { done, failed }
    },
    async questions() {
      const failed: StepResult['failed'] = []
      let done = 0
      for (const lessonId of plan.questionLessons) {
        if (signal.aborted) break
        const lesson = d.course().chapters.flatMap((c) => c.lessons).find((l) => l.id === lessonId)
        const request = lesson && questionsRequest(lesson)
        if (!lesson || !request) continue
        try {
          const made = await callQuestions(client, request)
          await d.saveNow((course) => {
            const now = course.chapters.flatMap((c) => c.lessons).find((l) => l.id === lessonId)
            return now ? updateLesson(course, { ...now, questions: appendQuestions(now.questions, made) }) : course
          })
          done++
        } catch (error) {
          skipOrThrow(error, failed, lesson.title.vi)
        }
        d.onProgress(done + failed.length, plan.questionLessons.length)
      }
      return { done, failed }
    },
    async review() {
      const stored = loadReviews()
      const pending = (await notes()).filter((r) => labelFor(r, stored).state === 'pending')
      let done = 0
      const failed: StepResult['failed'] = []
      const { error } = await runReview(pending, (batch) => callGrammarReview(client, batch), {
        signal,
        onBatch: (batch, n) => {
          saveReviews({ ...loadReviews(), ...batch })
          d.onProgress((done = n), pending.length)
        },
      })
      if (error) skipOrThrow(error, failed, text.course.complete.reviewBatch)
      return { done, failed }
    },
    async submit() {
      const failed: StepResult['failed'] = []
      let done = 0
      const course = d.courseRow()
      try {
        const saved = await saveContent(client, course, d.course(), d.courseSource, true)
        d.onCourseSent(saved)
        d.onCourseSent(await submitContent(client, saved))
        done++
      } catch (error) {
        failed.push({ name: course.slug, reason: reason(error) })
      }
      const rows = await notes()
      for (const note of rows) {
        try {
          const saved = await saveContent(client, note, note.draft, note.source.trim() || d.noteSource, true)
          const sent = await submitContent(client, saved)
          // Only the source changed: the AI review of this version still holds
          const reviews = loadReviews()
          const review = reviews[note.id]
          if (review?.updatedAt === note.updatedAt) saveReviews({ ...reviews, [note.id]: { ...review, updatedAt: sent.updatedAt } })
          done++
        } catch (error) {
          failed.push({ name: note.slug, reason: reason(error) })
        }
        d.onProgress(done + failed.length, rows.length + 1)
      }
      return { done, failed }
    },
  }
}
