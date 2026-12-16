import { newLessonId, type CourseContent, type LessonContent } from '../../../../src/features/content/course.ts'

const allIds = (course: CourseContent) =>
  new Set(course.chapters.flatMap((chapter) => [chapter.id, ...chapter.lessons.map((lesson) => lesson.id)]))

export function swap<T>(items: T[], index: number, offset: -1 | 1): T[] {
  const target = index + offset
  if (target < 0 || target >= items.length) return items
  const next = [...items]
  ;[next[index], next[target]] = [next[target]!, next[index]!]
  return next
}

export function addChapter(course: CourseContent): CourseContent {
  const id = newLessonId(allIds(course))
  return { ...course, chapters: [...course.chapters, { id, title: { vi: '' }, lessons: [] }] }
}

export function renameChapter(course: CourseContent, chapterId: string, language: 'vi' | 'en', value: string): CourseContent {
  return {
    ...course,
    chapters: course.chapters.map((chapter) => {
      if (chapter.id !== chapterId) return chapter
      const title = { ...chapter.title, [language]: value }
      if (language === 'en' && value === '') delete title.en
      return { ...chapter, title }
    }),
  }
}

export function moveChapter(course: CourseContent, chapterId: string, offset: -1 | 1): CourseContent {
  const index = course.chapters.findIndex((chapter) => chapter.id === chapterId)
  return index < 0 ? course : { ...course, chapters: swap(course.chapters, index, offset) }
}

/** Only an empty chapter goes: dropping its lessons would lose their content. */
export function removeChapter(course: CourseContent, chapterId: string): CourseContent {
  const chapter = course.chapters.find((c) => c.id === chapterId)
  if (!chapter || chapter.lessons.length > 0) return course
  return { ...course, chapters: course.chapters.filter((c) => c !== chapter) }
}

export function addLesson(course: CourseContent, chapterId: string): CourseContent {
  const lesson: LessonContent = {
    id: newLessonId(allIds(course)),
    title: { vi: '' },
    words: [],
    grammar: [],
    sentences: [],
    dialogue: null,
    questions: [],
  }
  return {
    ...course,
    chapters: course.chapters.map((c) => (c.id === chapterId ? { ...c, lessons: [...c.lessons, lesson] } : c)),
  }
}

/** One step through the lessons in course order: past a chapter's edge, into the neighbouring chapter. */
export function moveLesson(course: CourseContent, lessonId: string, offset: -1 | 1): CourseContent {
  const ci = course.chapters.findIndex((c) => c.lessons.some((l) => l.id === lessonId))
  if (ci < 0) return course
  const chapter = course.chapters[ci]!
  const li = chapter.lessons.findIndex((l) => l.id === lessonId)
  const lesson = chapter.lessons[li]!
  const chapters = course.chapters.map((c) => ({ ...c, lessons: [...c.lessons] }))
  const inside = li + offset >= 0 && li + offset < chapter.lessons.length
  if (inside) {
    chapters[ci]!.lessons = swap(chapter.lessons, li, offset)
  } else {
    const next = chapters[ci + offset]
    if (!next) return course
    chapters[ci]!.lessons.splice(li, 1)
    if (offset === 1) next.lessons.unshift(lesson)
    else next.lessons.push(lesson)
  }
  return { ...course, chapters }
}

export function removeLesson(course: CourseContent, lessonId: string): CourseContent {
  return {
    ...course,
    chapters: course.chapters.map((c) => ({ ...c, lessons: c.lessons.filter((l) => l.id !== lessonId) })),
  }
}

export function updateLesson(course: CourseContent, lesson: LessonContent): CourseContent {
  return {
    ...course,
    chapters: course.chapters.map((c) => ({ ...c, lessons: c.lessons.map((l) => (l.id === lesson.id ? lesson : l)) })),
  }
}

/** Lessons already live: deleting one would drop learners' progress, so the editor blocks it. */
export function publishedLessonIds(published: CourseContent | null): Set<string> {
  return new Set(published?.chapters.flatMap((c) => c.lessons.map((l) => l.id)))
}
