import { courseLanguage, type CourseContent, type LessonContent } from '../../../../src/features/content/course.ts'
import type { LocalizedText } from '../../../../src/features/content/types.ts'

const vi = (t: LocalizedText) => t.vi.trim()
const same = (a: LocalizedText, b: LocalizedText) => a.vi === b.vi && (a.en ?? '') === (b.en ?? '')

/** Where each lesson sits: its chapter and its rank among the lessons both versions share. */
function positions(course: CourseContent, shared: Set<string>) {
  const result = new Map<string, string>()
  for (const chapter of course.chapters) {
    chapter.lessons.filter((l) => shared.has(l.id)).forEach((l, rank) => result.set(l.id, `${chapter.id}:${rank}`))
  }
  return result
}

const lessonsOf = (course: CourseContent) => new Map(course.chapters.flatMap((c) => c.lessons).map((l) => [l.id, l]))
const contentOf = ({ title: _title, ...rest }: LessonContent) => JSON.stringify(rest)

/** What a draft changes in the published course, as short Vietnamese labels for the review page. */
export function diffCourse(published: CourseContent | null, draft: CourseContent): string[] {
  if (published === null) return ['Khoá học mới']
  const changes: string[] = []
  if (!same(published.title, draft.title)) changes.push('Tên khoá học đổi')
  if (!same(published.description, draft.description)) changes.push('Mô tả khoá học đổi')
  if (published.level !== draft.level) changes.push('Cấp độ đổi')
  if (!published.intro !== !draft.intro) changes.push('Đổi đánh dấu khoá nhập môn')
  if (published.requires !== draft.requires) changes.push('Đổi khoá phải học xong trước')
  if (courseLanguage(published) !== courseLanguage(draft)) changes.push('Đổi ngôn ngữ khoá học')

  const oldChapters = new Map(published.chapters.map((c) => [c.id, c]))
  const newChapters = new Map(draft.chapters.map((c) => [c.id, c]))
  for (const [id, chapter] of newChapters) {
    const old = oldChapters.get(id)
    if (!old) changes.push(`Thêm chương «${vi(chapter.title)}»`)
    else if (!same(old.title, chapter.title)) changes.push(`Chương «${vi(old.title)}» đổi tên thành «${vi(chapter.title)}»`)
  }
  for (const [id, chapter] of oldChapters) if (!newChapters.has(id)) changes.push(`Bỏ chương «${vi(chapter.title)}»`)

  const before = lessonsOf(published)
  const after = lessonsOf(draft)
  const shared = new Set([...after.keys()].filter((id) => before.has(id)))
  for (const [id, lesson] of after) if (!before.has(id)) changes.push(`Thêm bài «${vi(lesson.title)}»`)
  for (const [id, lesson] of before) if (!after.has(id)) changes.push(`Bỏ bài «${vi(lesson.title)}»`)
  const wasAt = positions(published, shared)
  const nowAt = positions(draft, shared)
  for (const id of shared) {
    const old = before.get(id)!
    const now = after.get(id)!
    if (!same(old.title, now.title)) changes.push(`Bài «${vi(old.title)}» đổi tên thành «${vi(now.title)}»`)
    if (wasAt.get(id) !== nowAt.get(id)) changes.push(`Bài «${vi(now.title)}» đổi vị trí`)
    if (contentOf(old) !== contentOf(now)) changes.push(`Bài «${vi(now.title)}» đổi nội dung`)
  }
  return changes
}
