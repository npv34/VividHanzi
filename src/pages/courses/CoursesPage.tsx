import { Link } from 'react-router'
import { HANGUL_PROGRESS } from '../../features/hangul/groups.ts'
import { ButtonLink } from '../../components/ui/ButtonLink.tsx'
import { Loading } from '../../components/ui/Loading.tsx'
import { Card } from '../../components/ui/Card.tsx'
import { PageHeader } from '../../components/ui/PageHeader.tsx'
import { ContentLanguageNote } from '../../features/courses/components/ContentLanguageNote.tsx'
import { useClassCourses } from '../../features/classes/useClassCourses.ts'
import { courseLanguage, type CourseContent } from '../../features/content/course.ts'
import { getLanguagePack } from '../../languages/index.ts'
import { pickLocalized } from '../../features/content/localized.ts'
import { CourseProgressLine } from '../../features/courses/components/CourseProgressLine.tsx'
import { LessonRow } from '../../features/courses/components/LessonRow.tsx'
import { LockedCourse } from '../../features/courses/components/LockedCourse.tsx'
import { useCourseLocks } from '../../features/courses/courseLock.ts'
import { courseProgress, partName } from '../../features/courses/coursePath.ts'
import { useCourseProgress } from '../../features/courses/courseProgressContext.ts'
import { lessonIdOf } from '../../features/courses/lessonParts.ts'
import { continueLesson, groupsOf, groupStatus, isStarted, withLegacyParts } from '../../features/courses/path.ts'
import { pickCourseAfterIntro, useActiveCourse } from '../../features/courses/useActiveCourse.ts'
import { usePublishedCourses } from '../../features/courses/usePublishedCourses.ts'
import { useSettings } from '../../features/settings/settingsContext.ts'
import { useLanguagePack } from '../../languages/LanguagePackContext.ts'
import { languageName, otherLanguage } from '../../languages/studyLanguage.ts'
import { SwitchLanguageButton } from '../../languages/SwitchLanguageButton.tsx'
import { t } from '../../i18n/index.ts'

/** How many lessons "Up next" lists under the current one. */
const UP_NEXT = 2

/** The course being studied first, as a big card; then the class courses and the rest as compact cards. */
export function CoursesPage() {
  const { courses: all, status } = usePublishedCourses()
  const courses = all.filter((c) => !c.retired)
  const fromClasses = useClassCourses()
  // Their class can also give courses of the other language: said, not mixed in
  const { code } = useLanguagePack()
  const otherOfClass = useClassCourses({ anyLanguage: true }).some((c) => courseLanguage(c.course) !== code)
  const { lockOf, isOpen } = useCourseLocks()
  const { progress } = useCourseProgress()
  const open = courses.filter((c) => isOpen(c.slug))
  const studied = useActiveCourse(open, { fallbackToFirst: true })
  // A finished course gives its place to the next one to learn, when there is one
  const finished = studied !== null && !continueLesson(studied.course, withLegacyParts(studied.course, progress[studied.slug], progress[HANGUL_PROGRESS]))
  const active = (finished && pickCourseAfterIntro(progress, open, fromClasses)) || studied
  const classNamesOf = (slug: string) => fromClasses.find((c) => c.slug === slug)?.classNames
  const classOthers = fromClasses.filter((c) => c.slug !== active?.slug)
  const others = courses.filter((c) => c.slug !== active?.slug && !fromClasses.some((k) => k.slug === c.slug))
  return (
    <>
      <PageHeader title={t('nav.courses')} description={t('courses.description')} />
      {courses[0] && <ContentLanguageNote text={courses[0].course.title} className="-mt-2 mb-4" />}
      <div className="flex flex-col gap-4 sm:gap-6">
        {courses.length === 0 && (status === 'ready' ? <p className="text-ink-muted">{t('courses.empty')}</p> : <Loading label={t('courses.loading')} shape="courses" />)}
        {active && <ActiveCourseCard slug={active.slug} course={active.course} classNames={classNamesOf(active.slug)} />}
        {classOthers.length > 0 && (
          <>
            <h2 className="text-xl font-semibold">{t('courses.classCourses')}</h2>
            {classOthers.map(({ slug, course, classNames }) => (
              <CourseCard key={slug} slug={slug} course={course} classNames={classNames} />
            ))}
            {others.length > 0 && <h2 className="text-xl font-semibold">{t('courses.allCourses')}</h2>}
          </>
        )}
        {/* Below the big card the other courses need their own heading, so they don't read as part of it */}
        {classOthers.length === 0 && active && others.length > 0 && <h2 className="text-xl font-semibold">{t('courses.allCourses')}</h2>}
        {others.map(({ slug, course }) => (
          <CourseCard key={slug} slug={slug} course={course} lockedBy={lockOf(slug)} />
        ))}
        {otherOfClass && (
          <Card className="flex flex-col items-start gap-3">
            <p>{t('courses.classOtherLanguage', { language: languageName(otherLanguage(code)) })}</p>
            <SwitchLanguageButton then="/courses">{t('studyLanguage.switchTo', { to: languageName(otherLanguage(code)) })}</SwitchLanguageButton>
          </Card>
        )}
      </div>
    </>
  )
}

/** "Class: A · HSK 1": who gave the course, and its level. */
function CourseMeta({ course, classNames }: { course: CourseContent; classNames?: string[] }) {
  const parts = [classNames && t('courses.fromClass', { names: classNames.join(', ') }), course.level !== null && t('courses.level', { level: course.level, exam: getLanguagePack(courseLanguage(course)).levelName })].filter(Boolean)
  return parts.length > 0 ? <p className="text-sm font-medium text-accent-strong">{parts.join(' · ')}</p> : null
}

/** The description, only when it says more than the title. */
function Description({ course, language }: { course: CourseContent; language: Parameters<typeof pickLocalized>[1] }) {
  const description = pickLocalized(course.description, language).trim()
  return description && description !== pickLocalized(course.title, language).trim() ? <p className="line-clamp-2 text-sm text-ink-muted">{description}</p> : null
}

function ActiveCourseCard({ slug, course, classNames }: { slug: string; course: CourseContent; classNames?: string[] }) {
  const { progress } = useCourseProgress()
  const language = useSettings().settings.meaningLanguage
  const state = withLegacyParts(course, progress[slug], progress[HANGUL_PROGRESS])
  const { done, total } = courseProgress(course, state)
  const groups = groupsOf(course)
  const next = continueLesson(course, state)
  const index = next ? groups.findIndex((g) => g.id === lessonIdOf(next.id)) : -1
  const group = groups[index]
  const base = `/courses/${slug}`
  const lessonTitle = (i: number) => t('courses.continueLesson', { n: i + 1, title: pickLocalized(groups[i]!.title, language) })
  const upNext = index < 0 ? [] : groups.slice(index + 1, index + 1 + UP_NEXT)
  return (
    <section className="flex flex-col gap-3">
      <Card className="flex flex-col gap-3">
        <CourseMeta course={course} classNames={classNames} />
        <h2 className="text-xl font-semibold">
          <Link to={base} className="hover:underline">
            {pickLocalized(course.title, language)}
          </Link>
        </h2>
        {group && (
          <Link to={`${base}/lessons/${group.id}`} className="flex min-h-11 items-center font-medium hover:underline">
            {lessonTitle(index)}
          </Link>
        )}
        <CourseProgressLine done={done} total={total} unit="lessons" />
        {next && group ? (
          <ButtonLink to={`${base}/lessons/${next.id}`} className="w-full">
            {isStarted(state) ? t('lessonOverview.continue', { part: partName(next, language) }) : t('courses.start', { title: pickLocalized(group.title, language) })}
          </ButtonLink>
        ) : (
          <ButtonLink to={base} variant="secondary" className="w-full">
            {t('courses.reviewCourse')}
          </ButtonLink>
        )}
      </Card>
      {upNext.length > 0 && (
        <div>
          <h3 className="mb-1 text-sm font-semibold text-ink-muted">{t('courses.upNext')}</h3>
          <ul>
            {upNext.map((g) => {
              const status = groupStatus(course, state, g.id)
              return (
                <li key={g.id}>
                  <LessonRow status={status === 'done' ? 'done' : status === 'locked' ? 'locked' : 'todo'} title={lessonTitle(groups.indexOf(g))} to={`${base}/lessons/${g.id}`} />
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </section>
  )
}

/** A compact course: meta, title (stretched over the card), progress. */
function CourseCard({ slug, course, classNames, lockedBy }: { slug: string; course: CourseContent; classNames?: string[]; lockedBy?: { slug: string; course: CourseContent } | null }) {
  const { progress } = useCourseProgress()
  const language = useSettings().settings.meaningLanguage
  const { done, total } = courseProgress(course, withLegacyParts(course, progress[slug], progress[HANGUL_PROGRESS]))
  return (
    <Card className="relative flex flex-col gap-2 hover:border-accent">
      <CourseMeta course={course} classNames={classNames} />
      <h3 className="flex items-center justify-between gap-2 text-lg font-semibold">
        {/* after:inset-0 stretches the link over the whole card */}
        <Link to={`/courses/${slug}`} className="after:absolute after:inset-0 after:rounded-[inherit] hover:underline">
          {pickLocalized(course.title, language)}
        </Link>
        <span aria-hidden="true" className="text-ink-muted">
          ›
        </span>
      </h3>
      <Description course={course} language={language} />
      {lockedBy ? <LockedCourse first={lockedBy} /> : <CourseProgressLine done={done} total={total} unit="lessons" />}
    </Card>
  )
}
