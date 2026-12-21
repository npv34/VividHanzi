import type { CourseContent } from '../content/course.ts'
import type { StudyItemId } from '../dictionary/studyItem.ts'
import type { SetMeaning, StudySet } from '../studySets/types.ts'

/** A course as a topic set of its teacher-written meanings; a word taught twice keeps its first lesson's. */
export function courseMeanings({ slug, course }: { slug: string; course: CourseContent }): StudySet {
  const meanings: Partial<Record<StudyItemId, SetMeaning>> = {}
  for (const lesson of course.chapters.flatMap((c) => c.lessons)) {
    for (const [id, text] of Object.entries(lesson.meanings ?? {})) {
      if (text) meanings[id as StudyItemId] ??= { kind: 'localized', text }
    }
  }
  return { id: `course-${slug}`, type: 'topic', name: '', description: '', itemIds: [], meanings }
}
