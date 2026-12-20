import { useState, type ReactNode } from 'react'
import { Button } from '../../../../src/components/ui/Button.tsx'
import { courseLanguage, type CourseContent, type LessonContent } from '../../../../src/features/content/course.ts'
import { getLanguagePack } from '../../../../src/languages/index.ts'
import { text } from '../../text.ts'
import { courseSummary, type LessonState, type LessonStatus } from './courseStatus.ts'

const t = text.course.overview
type Filter = 'all' | LessonState

const TONES: Record<LessonState, string> = {
  ready: 'bg-status-published text-status-published-ink',
  error: 'bg-status-changes text-status-changes-ink',
  review: 'bg-status-review text-status-review-ink',
}

const stateLabel = (status: LessonStatus) =>
  status.state === 'error'
    ? t.state.error(status.errors)
    : status.state === 'review'
      ? t.state.review(status.reviews.length)
      : t.state.ready

const firstLine = (lesson: LessonContent) => lesson.dialogue?.paragraphs[0]?.sentences[0]?.words.map((w) => w.text).join('') ?? ''

type Props = {
  course: CourseContent
  source: string
  statuses: Map<string, LessonStatus>
  /** The existing course-info fields: always mounted, so half-typed text survives closing the form. */
  infoForm: ReactNode
  onOpenLesson: (lessonId: string) => void
}

export function CourseOverview({ course, source, statuses, infoForm, onOpenLesson }: Props) {
  const [editing, setEditing] = useState(() => course.title.vi.trim() === '')
  const [filter, setFilter] = useState<Filter>('all')
  const noTitle = course.title.vi.trim() === ''
  const open = editing
  const summary = courseSummary(statuses)
  const stats = [
    t.stats.lessons(summary.lessons, course.chapters.length),
    t.stats.ready(summary.ready),
    t.stats.error(summary.error),
    t.stats.reviewItems(summary.reviewItems),
  ]
  const filters: [Filter, string][] = [
    ['all', t.filters.all(summary.lessons)],
    ['error', t.filters.error(summary.error)],
    ['review', t.filters.review(summary.review)],
    ['ready', t.filters.ready(summary.ready)],
  ]

  return (
    <div className="flex flex-col gap-4">
      <div className="rounded-xl border border-line bg-surface p-4">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <div className="min-w-0 flex-1">
            <p className="font-medium">
              {course.title.vi || text.course.untitled}
              {course.title.en && <span className="text-ink-muted"> · {course.title.en}</span>}
            </p>
            <p className="truncate text-sm text-ink-muted">
              {t.level}: {course.level ? text.course.level(course.level, getLanguagePack(courseLanguage(course)).levelName) : text.course.noLevel} · {t.source}:{' '}
              {source || text.course.noLevel}
            </p>
          </div>
          {(!open || !noTitle) && (
            <Button variant="secondary" aria-expanded={open} onClick={() => setEditing(!editing)}>
              {open ? t.doneInfo : t.editInfo}
            </Button>
          )}
        </div>
        <div hidden={!open} className="mt-4">
          {infoForm}
        </div>
      </div>

      {course.chapters.length === 0 ? (
        <p className="text-ink-muted">{courseLanguage(course) === 'zh' ? t.empty : t.emptyNoPdf}</p>
      ) : (
        <>
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {stats.map((stat) => (
              <li key={stat} className="rounded-xl border border-line bg-surface p-3 text-sm">
                {stat}
              </li>
            ))}
          </ul>
          <div role="group" aria-label={t.filterLabel} className="flex flex-wrap gap-2">
            {filters.map(([value, label]) => (
              <Button
                key={value}
                variant="secondary"
                aria-pressed={filter === value}
                onClick={() => setFilter(value)}
                className={filter === value ? 'border-accent! bg-accent-soft!' : ''}
              >
                {label}
              </Button>
            ))}
          </div>
          {filter !== 'all' && summary[filter] === 0 && <p className="text-ink-muted">{t.noMatch}</p>}
          {course.chapters.map((chapter, index) => {
            const rows = chapter.lessons.map((lesson, li) => ({
              lesson,
              number: li + 1,
              status: statuses.get(lesson.id)!,
            }))
            const shown = rows.filter((r) => filter === 'all' || r.status.state === filter)
            if (shown.length === 0) return null
            return (
              <section key={chapter.id} className="flex flex-col gap-2">
                <h2 className="font-medium">
                  <span className="mr-2 text-sm text-ink-muted">{t.chapter(index + 1)}</span>
                  {chapter.title.vi || text.course.untitled}
                </h2>
                {shown.map(({ lesson, number, status }) => {
                  const name = lesson.title.vi || text.course.untitled
                  const first = firstLine(lesson)
                  return (
                    <button
                      key={lesson.id}
                      type="button"
                      aria-label={t.openLesson(number, name, stateLabel(status))}
                      onClick={() => onOpenLesson(lesson.id)}
                      className="flex items-center gap-3 rounded-xl border border-line bg-surface p-3 text-left hover:bg-paper"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{text.course.lessonItem(number, name)}</span>
                        <span className="block truncate text-sm text-ink-muted">
                          {lesson.lecture && `${text.course.lectureCount(lesson.lecture.length)} · `}
                          {t.counts(
                            lesson.words.length,
                            lesson.sentences.length,
                            lesson.dialogue?.paragraphs.length ?? 0,
                            lesson.questions.length,
                          )}
                          {first && ` · ${first}`}
                        </span>
                      </span>
                      <span className={`rounded-full px-2 py-0.5 text-sm font-medium ${TONES[status.state]}`}>{stateLabel(status)}</span>
                    </button>
                  )
                })}
              </section>
            )
          })}
        </>
      )}
    </div>
  )
}
