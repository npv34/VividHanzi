import { courseLanguage, type CourseContent, type LessonContent } from '../../../../src/features/content/course.ts'
import type { StudyItemId } from '../../../../src/features/dictionary/studyItem.ts'
import { CALL_MAX_UNITS } from '../../../../supabase/functions/ai-fill/contentReview.ts'
import { PINYIN_MAX_ITEMS } from '../../../../supabase/functions/ai-fill/reviewFixes.ts'
import type { AiFillItem } from '../../../../supabase/functions/ai-fill/request.ts'
import { chunkItems, courseBlanks } from '../../ai/aiFill.ts'
import type { ContentRow } from '../contentApi.ts'
import { pendingGrammar } from './courseStatus.ts'
import type { ReviewItem } from './pdfImport/buildLesson.ts'
import { reviewKey } from './pdfImport/importRecord.ts'
import { missingParts, needsLecture, PART_IDS, type PartId } from './missingParts.ts'
import { questionsRequest } from './questionsRequest.ts'
import { pinyinTargets } from './reviewFixes.ts'

export interface CompletionPlan {
  blanks: AiFillItem[]
  pinyinItems: ReviewItem[]
  pinyinBatches: number
  grammarPoints: { detail: string; items: ReviewItem[] }[]
  questionLessons: string[]
  missingDialogue: { lessonId: string; title: string }[]
  /** Lessons with empty parts to fill (the ticked ones only). */
  partLessons: { lessonId: string; need: PartId[] }[]
  /** Lessons with no lecture, when lectures are ticked. */
  lectureLessons: string[]
}

/** What the teacher ticked in the dialog: the parts to fill, and whether to write lectures. */
export type PartsChoice = { parts: PartId[]; lecture: boolean }
export const ALL_PARTS: PartsChoice = { parts: PART_IDS, lecture: true }

const lessonsOf = (course: CourseContent): LessonContent[] => course.chapters.flatMap((c) => c.lessons)

/** What the AI can still fill in the course, and what it cannot (lessons with no dialogue, unless they only have a lecture). */
export function planCompletion(
  course: CourseContent,
  reviews: ReviewItem[],
  seen: ReadonlySet<string>,
  hanziOf: (id: StudyItemId) => string | undefined,
  choice: PartsChoice = ALL_PARTS,
): CompletionPlan {
  const lessons = lessonsOf(course)
  const korean = courseLanguage(course) === 'ko'
  const ids = new Set(lessons.map((l) => l.id))
  const pinyinItems = reviews.filter((r) => r.kind === 'uncertain_pinyin' && ids.has(r.lessonId) && !seen.has(reviewKey(r)))
  return {
    blanks: courseBlanks(course, hanziOf),
    pinyinItems,
    pinyinBatches: Math.ceil(pinyinTargets(course, pinyinItems).asks.length / PINYIN_MAX_ITEMS),
    grammarPoints: pendingGrammar(course, reviews, seen),
    questionLessons: lessons.filter((l) => questionsRequest(l) !== null).map((l) => l.id),
    missingDialogue: lessons.filter((l) => l.dialogue === null && !(l.lecture && l.words.length === 0)).map((l) => ({ lessonId: l.id, title: l.title.vi })),
    partLessons: lessons.flatMap((l) => {
      const need = missingParts(l, korean).filter((p) => choice.parts.includes(p))
      return need.length > 0 ? [{ lessonId: l.id, need }] : []
    }),
    lectureLessons: choice.lecture ? lessons.filter(needsLecture).map((l) => l.id) : [],
  }
}

/** Grammar notes of the course still to be sent for review. */
export function notesToSubmit(course: CourseContent, grammarRows: ContentRow[]): ContentRow[] {
  const slugs = new Set(lessonsOf(course).flatMap((l) => l.grammar))
  return grammarRows.filter((r) => r.kind === 'grammar' && (r.status === 'draft' || r.status === 'changes_requested') && slugs.has(r.slug))
}

/** `checkCalls`: to read the course for mistakes. */
export function estimateCalls(plan: CompletionPlan, notesToReview: number, checkCalls = 0): number {
  return (
    checkCalls +
    plan.partLessons.length +
    plan.lectureLessons.length +
    chunkItems(plan.blanks).length +
    plan.pinyinBatches +
    plan.grammarPoints.length +
    plan.questionLessons.length +
    Math.ceil((notesToReview + plan.grammarPoints.length) / CALL_MAX_UNITS)
  )
}
