import { courseLanguage, validateCourse, type CourseContent } from '../../../../src/features/content/course.ts'
import { getLanguagePack } from '../../../../src/languages/index.ts'
import { text } from '../../text.ts'
import { ValidationList } from '../ValidationList.tsx'
import { LecturePreview } from './LecturePreview.tsx'

/** The course as an outline: chapters, lessons, word counts and the lectures in full, with what still blocks it. */
export function CoursePreview({ content, errors: given }: { slug: string; content: CourseContent; errors?: string[] }) {
  const { errors: own, warnings } = validateCourse(content)
  const errors = given ?? own
  return (
    <section className="flex flex-col gap-4">
      <h2 className="text-lg font-semibold">{content.title.vi}</h2>
      {content.level !== null && <p className="text-sm text-ink-muted">{text.course.level(content.level, getLanguagePack(courseLanguage(content)).levelName)}</p>}
      {content.intro && <p className="text-sm text-ink-muted">{text.course.intro}</p>}
      {content.requires && <p className="text-sm text-ink-muted">{text.course.requiresSlug(content.requires)}</p>}
      <ol className="flex flex-col gap-3">
        {content.chapters.map((chapter) => (
          <li key={chapter.id}>
            <h3 className="font-medium">{chapter.title.vi}</h3>
            <ul className="list-disc pl-5">
              {chapter.lessons.map((lesson) => (
                <li key={lesson.id}>
                  {lesson.title.vi} <span className="text-ink-muted">· {text.course.wordCount(lesson.words.length + (lesson.vocab?.length ?? 0))}{lesson.lecture && ` · ${text.course.lectureCount(lesson.lecture.length)}`}</span>
                  {lesson.lecture && (
                    <details className="my-2">
                      <summary className="cursor-pointer" aria-label={`${text.course.lecturePreview.open}: ${lesson.title.vi}`}>{text.course.lecturePreview.open}</summary>
                      <LecturePreview blocks={lesson.lecture} />
                    </details>
                  )}
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ol>
      <ValidationList errors={errors} warnings={warnings} />
    </section>
  )
}
