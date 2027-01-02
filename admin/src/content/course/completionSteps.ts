import type { SupabaseClient } from '@supabase/supabase-js'
import type { CourseContent } from '../../../../src/features/content/course.ts'
import type { StudyItemId } from '../../../../src/features/dictionary/studyItem.ts'
import { AiFillError, aiErrorMessage, callAiFill, callContentReview, callLecture, callQuestions } from '../../ai/aiApi.ts'
import type { LessonContent } from '../../../../src/features/content/course.ts'
import type { LectureDraftRequest } from '../../../../supabase/functions/ai-fill/lecture.ts'
import type { BookSource } from './bookSource.ts'
import { lectureRequest, toLectureBlocks } from './lectureDraft.ts'
import { addedNote, mergeMissing, type PartId } from './missingParts.ts'
import { chunkItems, courseBlanks } from '../../ai/aiFill.ts'
import { lessonOfIssue, packCalls, planCourseCheck, runContentReview } from '../../ai/contentReview.ts'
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
  /** The plan as it is now: runCompletion plans again after the missing parts are filled. */
  plan: () => CompletionPlan
  /** The course's PDF the teacher picked, if any. */
  book: BookSource | null
  /** A lesson written by the AI from what it has (no book); `id` is the lesson's. */
  composeLesson: (lesson: LessonContent, need: PartId[]) => Promise<{ lesson: LessonContent; review: ReviewItem[] }>
  /** A lesson built again from its pages in the book. */
  buildFromBook: (lesson: LessonContent, range: { from: number; to: number }) => Promise<{ lesson: LessonContent; review: ReviewItem[] }>
  /** Keeps review items for the teacher (the import reviews). */
  addReviews: (items: ReviewItem[]) => void
  /** Keeps what the AI found wrong in the course, in place of what it found before; gives how many the teacher has not ticked off. */
  setFound: (items: ReviewItem[]) => number
  /** What the AI is asked for the lesson's lecture. */
  lectureFor: (lesson: LessonContent) => LectureDraftRequest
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

/** The steps of "AI completes the course"; each works from the course as it is when it starts. */
export function completionSteps(d: StepDeps): CompletionSteps {
  const { client, signal } = d
  const lessonNow = (id: string) => d.course().chapters.flatMap((c) => c.lessons).find((l) => l.id === id)
  // Notes written by step 3 of this run count as listed: the person ticked for "the notes AI writes" too
  const created = new Set<string>()
  // Left by `check` for `submit`: a course with something to mend is not sent
  let found = 0
  const notes = async () =>
    notesToSubmit(d.course(), await listContent(client, { kind: 'grammar' })).filter((r) => d.listed.has(r.id) || created.has(r.slug))
  return {
    parts: () =>
      track(async (r) => {
        const todo = d.plan().partLessons
        for (const [i, { lessonId, need }] of todo.entries()) {
          if (signal.aborted) return void (r.stopped = true)
          const lesson = lessonNow(lessonId)
          if (!lesson) continue
          const range = d.book?.ranges.get(lessonId)
          // Merged into the lesson as it is at save time: whatever the teacher filled meanwhile stays
          const merge = async (made: { lesson: LessonContent; review: ReviewItem[] }, parts: PartId[], fromBook: boolean) => {
            let added: PartId[] = []
            await d.saveNow((course) => {
              const now = course.chapters.flatMap((c) => c.lessons).find((l) => l.id === lessonId)
              if (!now) return course
              const merged = mergeMissing(now, made.lesson, parts)
              added = merged.added
              return added.length > 0 ? updateLesson(course, merged.lesson) : course
            })
            if (added.length === 0) return added
            // Only notes about what was merged: grammar never is, and words only when they were added
            const kept = made.review
              .filter((item) => item.kind !== 'unmatched_grammar' && (item.kind !== 'missing_word' || added.includes('vocab')))
              .map((item) => ({ ...item, lessonId }))
            d.addReviews([...kept, { lessonId, kind: 'ai_problem', detail: addedNote(added, fromBook) }])
            return added
          }
          try {
            let added = range ? await merge(await d.buildFromBook(lesson, range), need, true) : []
            // What the book lacks (a grammar book has no dialogue), or a lesson not from the book: the AI writes it
            const rest = need.filter((part) => !added.includes(part))
            const latest = lessonNow(lessonId)
            if (rest.length > 0 && latest) added = [...added, ...(await merge(await d.composeLesson(latest, rest), rest, false))]
            if (added.length === 0) r.failed.push({ name: lesson.title.vi, reason: text.course.complete.nothingAdded })
            else r.done++
          } catch (error) {
            skipOrThrow(error, r.failed, lesson.title.vi)
          }
          d.onProgress(i + 1, todo.length)
        }
      }),
    lecture: () =>
      track(async (r) => {
        const todo = d.plan().lectureLessons
        for (const [i, lessonId] of todo.entries()) {
          if (signal.aborted) return void (r.stopped = true)
          const lesson = lessonNow(lessonId)
          if (lesson && !lesson.lecture?.length) {
            try {
              const blocks = toLectureBlocks(await callLecture(client, lectureRequest(d.lectureFor(lesson))))
              if (blocks.length === 0) r.failed.push({ name: lesson.title.vi, reason: text.course.complete.nothingAdded })
              let saved = false
              await d.saveNow((course) => {
                const now = course.chapters.flatMap((c) => c.lessons).find((l) => l.id === lessonId)
                if (!now || now.lecture?.length || blocks.length === 0) return course
                saved = true
                return updateLesson(course, { ...now, lecture: blocks })
              })
              if (saved) r.done++
            } catch (error) {
              skipOrThrow(error, r.failed, lesson.title.vi)
            }
          }
          d.onProgress(i + 1, todo.length)
        }
      }),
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
        const plan = d.plan()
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
        const { grammarPoints } = d.plan()
        for (const point of grammarPoints) {
          if (signal.aborted) return void (r.stopped = true)
          try {
            const slug = await d.writeNote(point.items)
            if (!slug) throw new Error(text.error) // saveNow showed why
            created.add(slug)
            r.done++
          } catch (error) {
            skipOrThrow(error, r.failed, point.detail)
          }
          d.onProgress(r.done + r.failed.length, grammarPoints.length)
        }
      }),
    questions: () =>
      track(async (r) => {
        const { questionLessons } = d.plan()
        for (const lessonId of questionLessons) {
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
          d.onProgress(r.done + r.failed.length, questionLessons.length)
        }
      }),
    check: () =>
      track(async (r) => {
        const course = d.course()
        const plan = planCourseCheck(d.courseRow().id, course)
        const units = new Map(plan.units.map((u) => [u.id, u]))
        const items: ReviewItem[] = plan.tooLong.map(({ lessonId, where }) => ({ lessonId, kind: 'ai_found', detail: text.aiReview.tooLong(where || text.course.complete.lesson) }))
        const calls = packCalls([plan])
        for (const [i, call] of calls.entries()) {
          if (signal.aborted) return void (r.stopped = true)
          try {
            const reply = new Map((await callContentReview(client, call)).map((result) => [result.id, result]))
            for (const { id } of call) {
              const unit = units.get(id)!
              const result = reply.get(id)
              if (!result) {
                const name = lessonNow(unit.lessonId)?.title.vi ?? ''
                r.failed.push({ name: unit.kind === 'course_flow' ? text.course.complete.wholeCourse : unit.where ? `${name} · ${unit.where}` : name, reason: text.aiReview.partMissing })
                continue
              }
              r.done++
              const issues = result.ok ? [] : result.issues.length > 0 ? result.issues : [text.aiReview.noReason]
              for (const issue of issues) items.push({ lessonId: lessonOfIssue(issue, unit, course), kind: 'ai_found', detail: unit.where ? `${unit.where}: ${issue}` : issue })
            }
          } catch (error) {
            skipOrThrow(error, r.failed, text.course.complete.checkBatch(i + 1))
          } finally {
            r.found = found = d.setFound(items)
          }
          d.onProgress(i + 1, calls.length)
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
        if (found > 0) r.failed.push({ name: contentTitle('course', d.course()), reason: text.course.complete.heldBack(found) })
        else try {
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
