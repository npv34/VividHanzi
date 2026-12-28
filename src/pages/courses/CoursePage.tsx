import { ContentLanguageNote } from '../../features/courses/components/ContentLanguageNote.tsx'
import { LockIcon } from '../../components/ui/icons.tsx'
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { ButtonLink } from '../../components/ui/ButtonLink.tsx'
import { Loading } from '../../components/ui/Loading.tsx'
import { ProgressBar } from '../../components/ui/ProgressBar.tsx'
import { courseLanguage } from '../../features/content/course.ts'
import { pickLocalized } from '../../features/content/localized.ts'
import { getLanguagePack } from '../../languages/index.ts'
import { courseProgress, groupParts, isGroupDone, partName, requiredParts, testOutPart } from '../../features/courses/coursePath.ts'
import { useCourseProgress } from '../../features/courses/courseProgressContext.ts'
import { continueLesson, courseLessons, groupStatus, isStarted, placementChunks, withLegacyParts } from '../../features/courses/path.ts'
import { useProgress } from '../../features/progress/progressContext.ts'
import { StreakChip } from '../../features/courses/components/StreakChip.tsx'
import { DailyGoal } from '../../features/progress/components/DailyGoal.tsx'
import { getCurrentStreak } from '../../features/progress/streak.ts'
import { useSettings } from '../../features/settings/settingsContext.ts'
import { t, tCount } from '../../i18n/index.ts'
import { CourseGate } from './CourseGate.tsx'

export function CoursePage() {
  return <CourseGate loading={<Loading label={t('courses.loading')} shape="course" />}>{(slug, course) => <CourseView slug={slug} course={course} />}</CourseGate>
}

const icon = { 'aria-hidden': true, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 3, strokeLinecap: 'round', strokeLinejoin: 'round' } as const
const CheckIcon = () => (
  <svg {...icon} className="size-7">
    <path d="m5 12 5 5 9-10" />
  </svg>
)

function CourseView({ slug, course }: { slug: string; course: Parameters<typeof courseLessons>[0] }) {
  const { progress } = useCourseProgress()
  const { progress: studyProgress } = useProgress()
  const { settings } = useSettings()
  const language = settings.meaningLanguage
  const state = withLegacyParts(course, progress[slug])
  const next = continueLesson(course, state)
  const base = `/courses/${slug}`
  const { done, total } = courseProgress(course, state)
  const rawDescription = pickLocalized(course.description, language).trim()
  // A description that only repeats the title says nothing
  const description = rawDescription !== pickLocalized(course.title, language).trim() ? rawDescription : ''
  const streak = getCurrentStreak(studyProgress.activity, new Date())
  const noProgress = courseLessons(course).every((l) => state?.lessons[l.id] === undefined) && Object.keys(progress[slug]?.lessons ?? {}).length === 0
  return (
    <>
      <header className="mb-4 rounded-2xl border border-line bg-surface p-4 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <title>{`${pickLocalized(course.title, language)} · ${t('app.name')}`}</title>
            <h1 className="text-2xl font-semibold">{pickLocalized(course.title, language)}</h1>
            <ContentLanguageNote text={course.title} />
            <p className="text-sm text-ink-muted">
              {course.level === null
                ? t('courses.summaryNoLevel', { lessons: total, chapters: course.chapters.length })
                : t('courses.summary', { level: course.level, exam: getLanguagePack(courseLanguage(course)).levelName, lessons: total, chapters: course.chapters.length })}
            </p>
            {description && <p className="mt-1 text-sm text-ink-muted">{description}</p>}
          </div>
          {streak > 0 && (
            <StreakChip days={streak} />
          )}
        </div>
        <div className="mt-4 flex items-center gap-3">
          <div className="flex-1">
            <ProgressBar value={done} max={total} label={t('courses.progressLabel')} />
          </div>
          <span className="text-sm text-ink-muted">{t('courses.lessonsDone', { done, total })}</span>
        </div>
        <div className="mt-4 border-t border-line pt-4">
          <DailyGoal now={new Date()} />
        </div>
        {!next && <p className="mt-3">{t('courses.finished')}</p>}
        {noProgress && !course.intro && placementChunks(course).length > 0 && (
          <ButtonLink variant="secondary" to={`${base}/placement`} className="mt-3">
            {t('courses.placement')}
          </ButtonLink>
        )}
      </header>
      <div className="flex flex-col gap-4">
        {course.chapters.map((chapter, chapterIndex) => {
          const groups = groupParts(chapter)
          // Lessons are numbered across the whole course, as in the book
          const before = course.chapters.slice(0, chapterIndex).reduce((n, c) => n + groupParts(c).length, 0)
          const isCurrentChapter = groups.some((g) => g.parts.some((p) => p.id === next?.id))
          const chapterDone = groups.filter((g) => isGroupDone(g, state)).length
          // Only the chapter being studied and the next one stay open: finished ones before and later ones fold. Nothing folds once the course is done
          const currentIndex = next ? course.chapters.findIndex((c) => groupParts(c).some((g) => g.parts.some((p) => p.id === next.id))) : -1
          const finished = chapterDone === groups.length
          const folded = currentIndex >= 0 && ((chapterIndex < currentIndex && finished) || chapterIndex > currentIndex + 1)
          return (
            <section key={chapter.id} aria-labelledby={`chapter-${chapter.id}`} className="rounded-2xl border border-line bg-surface p-4 sm:p-6">
              <h2
                id={`chapter-${chapter.id}`}
                className={`-mx-2 mb-4 rounded-xl px-3 py-2 text-lg font-semibold ${isCurrentChapter ? 'bg-accent text-on-accent' : 'bg-paper'}`}
              >
                <span className="flex items-baseline justify-between gap-2">
                  <span>{pickLocalized(chapter.title, language)}</span>
                  <span className="shrink-0 text-sm font-normal opacity-90">{t('courses.lessonsDone', { done: chapterDone, total: groups.length })}</span>
                </span>
              </h2>
              <Fold folded={folded} label={finished ? t('courses.showChapter') : tCount(groups.length, 'courses.showLaterChapterOne', 'courses.showLaterChapter')}>
              <ol className="flex flex-col items-center gap-6">
                {groups.map((group) => {
                  const title = pickLocalized(group.title, language)
                  const isCurrent = group.parts.some((p) => p.id === next?.id)
                  const status = groupStatus(course, state, group.id)
                  const first = group.parts[0]!
                  const nodeClass = `flex items-center justify-center rounded-full ${
                    status === 'done'
                      ? 'size-16 bg-success text-on-accent'
                      : isCurrent
                        ? 'size-[72px] bg-accent text-on-accent ring-4 ring-accent-soft'
                        : status === 'locked'
                          ? 'size-16 bg-line text-ink-muted'
                          : 'size-16 border-2 border-accent bg-surface text-accent-strong'
                  }`
                  const label = isCurrent ? [...first.title.vi].find((ch) => /\p{Script=Han}/u.test(ch)) : undefined
                  const required = requiredParts(group)
                  const inner =
                    status === 'done' ? <CheckIcon /> : status === 'locked' ? <LockIcon className="size-6" /> : <span className="text-2xl font-bold">{label ?? before + groups.indexOf(group) + 1}</span>
                  return (
                    <li key={group.id} className="flex w-full max-w-sm flex-col items-center gap-2">
                      {isCurrent && next && (
                        <p className="rounded-full bg-accent-soft px-3 py-1 text-sm font-semibold text-accent-strong">{t('courses.hereNow')}</p>
                      )}
                      {isCurrent && next && (
                        <div className="w-full rounded-2xl border border-line bg-surface p-4 shadow-md">
                          <p className="font-semibold">{title}</p>
                          <div className="my-2 flex gap-1" aria-hidden="true">
                            {required.map((p) => (
                              <span key={p.id} className={`h-1.5 flex-1 rounded-full ${state?.lessons[p.id] ? 'bg-success' : 'bg-line'}`} />
                            ))}
                          </div>
                          <p className="mb-3 text-sm text-ink-muted">
                            {`${partName(next, language)} · ${tCount(required.length, 'lessonOverview.progressOne', 'lessonOverview.progress', { done: required.filter((p) => state?.lessons[p.id]).length, total: required.length })}`}
                          </p>
                          <ButtonLink to={`${base}/lessons/${next.id}`} className="w-full">
                            {t(isStarted(state) ? 'courses.continue' : 'courses.begin')}
                          </ButtonLink>
                          {testOutPart(group) && (
                            <Link to={`${base}/lessons/${group.id}/test`} className="mt-1 flex min-h-11 items-center justify-center text-sm text-ink-muted hover:underline">
                              {t('courses.testOut')}
                            </Link>
                          )}
                        </div>
                      )}
                      {status === 'locked' ? (
                        <Link to={`${base}/lessons/${group.id}`} className="flex min-h-11 flex-col items-center gap-2 text-center text-ink-muted">
                          <span className={nodeClass}>{inner}</span>
                          <span className="font-medium">{title}</span>
                          <span className="sr-only">{t('courses.locked')}</span>
                        </Link>
                      ) : (
                        <Link to={`${base}/lessons/${group.id}`} className="flex min-h-11 flex-col items-center gap-2 text-center">
                          <span className={nodeClass}>{inner}</span>
                          <span className="font-medium">{title}</span>
                          {status === 'done' && <span className="sr-only">{t('courses.done')}</span>}
                        </Link>
                      )}
                    </li>
                  )
                })}
              </ol>
              </Fold>
            </section>
          )
        })}
      </div>
    </>
  )
}

/** Folds a chapter behind a "show" toggle; renders it as is otherwise. */
function Fold({ folded, label, children }: { folded: boolean; label: string; children: ReactNode }) {
  if (!folded) return <>{children}</>
  return (
    <details>
      <summary className="min-h-11 cursor-pointer py-3 text-sm text-ink-muted hover:underline">{label}</summary>
      <div className="mt-4">{children}</div>
    </details>
  )
}
