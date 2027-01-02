import { Link } from 'react-router'
import { GROUPS, HANGUL_PROGRESS, letterText } from '../../features/hangul/groups.ts'
import { Card } from '../../components/ui/Card.tsx'
import { ButtonLink } from '../../components/ui/ButtonLink.tsx'
import { ProgressBar } from '../../components/ui/ProgressBar.tsx'
import type { CourseContent, LessonContent } from '../../features/content/course.ts'
import { pickLocalized } from '../../features/content/localized.ts'
import { partName, requiredParts, testOutPart } from '../../features/courses/coursePath.ts'
import { useCourseProgress } from '../../features/courses/courseProgressContext.ts'
import { lessonIdOf, partKind } from '../../features/courses/lessonParts.ts'
import { lessonMinutes, partCount, partMinutes } from '../../features/courses/lessonStats.ts'
import { LessonRow } from '../../features/courses/components/LessonRow.tsx'
import { groupsOf, findGroup, firstUndone, groupStatus, withLegacyParts } from '../../features/courses/path.ts'
import { lessonWritingIds } from '../../features/practice/writing.ts'
import { useGrammarNotes } from '../../features/grammar/useGrammarNotes.ts'
import { canRecord } from '../../features/speech/recorder.ts'
import { useSettings } from '../../features/settings/settingsContext.ts'
import { t, tCount } from '../../i18n/index.ts'
import { NotFoundPage } from '../NotFoundPage.tsx'
import { CourseGate } from './CourseGate.tsx'

/** A lesson's page: its parts, each a way in; the lesson is open once the previous one is done. */
export function LessonOverviewPage({ lessonId }: { lessonId: string }) {
  return <CourseGate>{(slug, course) => <Overview slug={slug} course={course} lessonId={lessonId} />}</CourseGate>
}

function Overview({ slug, course, lessonId }: { slug: string; course: CourseContent; lessonId: string }) {
  const { progress } = useCourseProgress()
  const { settings } = useSettings()
  const notes = useGrammarNotes()
  const language = settings.meaningLanguage
  const state = withLegacyParts(course, progress[slug], progress[HANGUL_PROGRESS])
  const group = findGroup(course, lessonId)
  if (!group) return <NotFoundPage />
  const base = `/courses/${slug}`
  const number = groupsOf(course).findIndex((g) => g.id === group.id) + 1
  const title = pickLocalized(group.title, language)
  const locked = groupStatus(course, state, group.id) === 'locked'
  const required = requiredParts(group)
  const doneCount = required.filter((p) => state?.lessons[p.id]).length
  const next = firstUndone(group, state)
  const started = group.parts.some((p) => state?.lessons[p.id]) || (state?.current !== undefined && lessonIdOf(state.current.lessonId) === group.id)
  const test = testOutPart(group)
  const writingCount = lessonWritingIds(group).length
  const publishedGrammar = new Set(notes.map((n) => n.id))
  const minutes = lessonMinutes(group, publishedGrammar)
  const name = (p: LessonContent) => partName(p, language)
  const sub = (p: LessonContent) => {
    switch (partKind(p.id)) {
      case 'vocab':
        return p.words.map((w) => w.slice(w.indexOf(':') + 1)).join(', ')
      case 'grammar': {
        const first = p.grammar[0]
        return first && (notes.find((n) => n.id === first)?.title ?? first)
      }
      case 'lecture':
        return t('lessonOverview.lectureSub')
      case 'letters':
        return GROUPS.find(({ id }) => id === p.hangul)?.letters.map(letterText).join(' ')
      case 'text':
        return t('lessonOverview.textSub')
      case 'review':
        return t('lessonOverview.reviewSub')
      case 'speak':
        return t('lessonOverview.optional')
      default:
        return undefined
    }
  }
  return (
    <div className="flex flex-col gap-4">
      <title>{`${title} · ${t('app.name')}`}</title>
      <Link to={base} className="flex min-h-11 items-center self-start text-sm text-ink-muted hover:underline">
        {t('lessonOverview.back', { course: pickLocalized(course.title, language) })}
      </Link>
      <div>
        <h1 className="text-2xl font-semibold">{t('lessonOverview.title', { n: number, title })}</h1>
        <p className="text-sm text-ink-muted">{tCount(required.length, 'lessonOverview.estimateOne', 'lessonOverview.estimate', { minutes, parts: required.length })}</p>
      </div>
      <div className="flex items-center gap-3">
        <div className="flex-1">
          <ProgressBar value={doneCount} max={required.length} label={t('lessonOverview.progressLabel')} />
        </div>
        <span className="text-sm text-ink-muted">{tCount(required.length, 'lessonOverview.progressOne', 'lessonOverview.progress', { done: doneCount, total: required.length })}</span>
      </div>
      {locked ? (
        <p className="text-ink-muted">{t('lessonOverview.locked')}</p>
      ) : (
        <>
          {next && (
            <ButtonLink to={`${base}/lessons/${next.id}`} className="self-start">
              {started ? t('lessonOverview.continue', { part: name(next) }) : t('courses.start', { title: name(next) })}
            </ButtonLink>
          )}
          {test && (
            <Link to={`${base}/lessons/${group.id}/test`} className="flex min-h-11 items-center self-start text-sm text-ink-muted hover:underline">
              {t('courses.testOut')}
            </Link>
          )}
        </>
      )}
      <Card>
        <h2 id="in-this-lesson" className="mb-1 font-semibold">
          {t('lessonOverview.inThisLesson')}
        </h2>
        <ul aria-labelledby="in-this-lesson" className="flex flex-col divide-y divide-line">
          {group.parts.filter((p) => partKind(p.id) !== 'speak' || canRecord()).map((p) => {
            const result = state?.lessons[p.id]
            const rowStatus = locked ? 'locked' : result ? 'done' : p.id === next?.id ? 'current' : 'todo'
            const count = partCount(p, publishedGrammar)
            const kind = partKind(p.id)
            const countText =
              count === undefined || count === 0
                ? undefined
                : kind === 'vocab'
                  ? t('lessonOverview.count.vocab', { n: count })
                  : kind === 'letters'
                    ? t('lessonOverview.count.letters', { n: count })
                  : kind === 'grammar'
                    ? t('lessonOverview.count.grammar', { n: count })
                    : kind === 'lecture'
                      ? tCount(count, 'lessonOverview.count.blocksOne', 'lessonOverview.count.blocks', { n: count })
                      : t('lessonOverview.count.sentences', { n: count })
            return (
              <li key={p.id}>
                <LessonRow
                  status={rowStatus}
                  title={name(p)}
                  sub={sub(p)}
                  count={countText && !result ? t('lessonOverview.countMinutes', { count: countText, n: Math.ceil(partMinutes(p, publishedGrammar)) }) : countText}
                  score={result ? `${Math.round(result.score * 100)}%` : undefined}
                  to={locked ? undefined : `${base}/lessons/${p.id}`}
                />
              </li>
            )
          })}
        </ul>
      </Card>
      {writingCount > 0 && (
        <ButtonLink variant="secondary" to={`/study/practice?focus=writing&course=${encodeURIComponent(slug)}&lesson=${encodeURIComponent(group.id)}`} className="self-start">
          {t('lessonOverview.practiceWriting', { n: writingCount })}
        </ButtonLink>
      )}
    </div>
  )
}
