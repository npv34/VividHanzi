import type { CourseContent, CourseChapter, LessonContent } from '../content/course.ts'
import type { ContentLanguage, LocalizedText } from '../content/types.ts'
import { pickLocalized } from '../content/localized.ts'
import { canTestOut, isRequiredPart, lessonIdOf, partKind } from './lessonParts.ts'
import type { CourseState } from './progress.ts'

export interface LessonGroup {
  id: string
  title: LocalizedText
  parts: LessonContent[]
}

const LAST_SEGMENT = / · [^·]*$/

/** Parts `<id>~k` back under `<id>`; a lesson without `~` is a group of one. */
export function groupParts(chapter: CourseChapter): LessonGroup[] {
  const groups: LessonGroup[] = []
  for (const lesson of chapter.lessons) {
    const id = lessonIdOf(lesson.id)
    const last = groups.at(-1)
    if (last?.id === id) last.parts.push(lesson)
    else groups.push({ id, title: lesson.title, parts: [lesson] })
  }
  for (const group of groups) {
    if (group.parts[0]!.id === group.id) continue
    const { vi, en } = group.title
    group.title = { vi: vi.replace(LAST_SEGMENT, ''), ...(en !== undefined ? { en: en.replace(LAST_SEGMENT, '') } : {}) }
  }
  return groups
}

export const requiredParts = (group: LessonGroup): LessonContent[] => group.parts.filter((p) => isRequiredPart(p.id))

export const isGroupDone = (group: LessonGroup, state: CourseState | undefined): boolean => {
  // The letters came to lessons some had already finished: they are on the way, but a lesson does not wait for them
  const required = requiredParts(group).filter((p) => partKind(p.id) !== 'letters')
  return required.length > 0 && required.every((p) => state?.lessons[p.id] !== undefined)
}

/** Lessons done: all their required parts are done. */
export function courseProgress(course: CourseContent, state: CourseState | undefined): { done: number; total: number } {
  const groups = course.chapters.flatMap(groupParts)
  return { done: groups.filter((g) => isGroupDone(g, state)).length, total: groups.length }
}

/** The part whose questions make a lesson's test-out quiz: its review, or the lesson itself when unsplit. */
export function testOutPart(group: LessonGroup): LessonContent | undefined {
  const part = group.parts.find((p) => partKind(p.id) === 'review') ?? (group.parts.length === 1 ? group.parts[0] : undefined)
  return part && canTestOut(part) ? part : undefined
}

/** A part's own name ("Từ vựng 2"), without the lesson title in front. */
export const partName = (part: LessonContent, language: ContentLanguage): string => pickLocalized(part.title, language).split(' · ').at(-1)!

/** What is finished of the chapter a part belongs to: nothing yet, the chapter, or the whole course with it. */
export function milestoneAt(course: CourseContent, state: CourseState | undefined, partId: string): 'chapter' | 'course' | undefined {
  const isDone = (chapter: CourseChapter) => groupParts(chapter).every((group) => isGroupDone(group, state))
  const chapter = course.chapters.find((one) => groupParts(one).some((group) => group.parts.some((part) => part.id === partId)))
  if (!chapter || !isDone(chapter)) return undefined
  return course.chapters.every(isDone) ? 'course' : 'chapter'
}
