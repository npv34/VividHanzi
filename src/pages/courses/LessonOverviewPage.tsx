import { Link } from 'react-router'
import { Card } from '../../components/ui/Card.tsx'
import { ButtonLink } from '../../components/ui/ButtonLink.tsx'
import { ProgressBar } from '../../components/ui/ProgressBar.tsx'
import type { CourseContent, LessonContent } from '../../features/content/course.ts'
import { pickLocalized } from '../../features/content/localized.ts'
import { partName, requiredParts, testOutPart } from '../../features/courses/coursePath.ts'
import { useCourseProgress } from '../../features/courses/courseProgressContext.ts'
import { partKind } from '../../features/courses/lessonParts.ts'
import { groupsOf, findGroup, firstUndone, groupStatus, withLegacyParts } from '../../features/courses/path.ts'
import { lessonWritingIds } from '../../features/practice/writing.ts'
import { useGrammarNotes } from '../../features/grammar/useGrammarNotes.ts'
import { canRecord } from '../../features/speech/recorder.ts'
import { useSettings } from '../../features/settings/settingsContext.ts'
import { t } from '../../i18n/index.ts'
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
  const state = withLegacyParts(course, progress[slug])
  const group = findGroup(course, lessonId)
  if (!group) return <NotFoundPage />
  const base = `/courses/${slug}`
  const number = groupsOf(course).findIndex((g) => g.id === group.id) + 1
  const title = pickLocalized(group.title, language)
  const locked = groupStatus(course, state, group.id) === 'locked'
  const required = requiredParts(group)
  const doneCount = required.filter((p) => state?.lessons[p.id]).length
  const next = firstUndone(group, state)
  const test = testOutPart(group)
  const writingCount = lessonWritingIds(group).length
  const name = (p: LessonContent) => partName(p, language)
  const sub = (p: LessonContent) => {
    switch (partKind(p.id)) {
      case 'vocab':
        return p.words.map((w) => w.slice(w.indexOf(':') + 1)).join(', ')
      case 'grammar': {
        const first = p.grammar[0]
        return first && (notes.find((n) => n.id === first)?.title ?? first)
      }
      case 'text':
        return t('lessonOverview.textSub', { count: p.dialogue?.paragraphs.reduce((n, para) => n + para.sentences.length, 0) ?? 0 })
      case 'review':
        return t('lessonOverview.reviewSub')
      case 'speak':
        return t('lessonOverview.speakSub')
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
      <h1 className="text-2xl font-semibold">{t('lessonOverview.title', { n: number, title })}</h1>
      <div className="flex items-center gap-3">
        <div className="flex-1">
          <ProgressBar value={doneCount} max={required.length} label={t('lessonOverview.progressLabel')} />
        </div>
        <span className="text-sm text-ink-muted">{t('lessonOverview.progress', { done: doneCount, total: required.length })}</span>
      </div>
      {locked ? (
        <p className="text-ink-muted">{t('lessonOverview.locked')}</p>
      ) : (
        <>
          {next && (
            <ButtonLink to={`${base}/lessons/${next.id}`} className="self-start">
              {t('lessonOverview.continue', { part: name(next) })}
            </ButtonLink>
          )}
          {test && (
            <Link to={`${base}/lessons/${group.id}/test`} className="flex min-h-11 items-center self-start text-sm text-ink-muted hover:underline">
              {t('courses.testOut')}
            </Link>
          )}
        </>
      )}
      {writingCount > 0 && (
        <ButtonLink variant="secondary" to={`/study/practice?focus=writing&course=${encodeURIComponent(slug)}&lesson=${encodeURIComponent(group.id)}`} className="self-start">
          {t('lessonOverview.practiceWriting', { n: writingCount })}
        </ButtonLink>
      )}
      <Card>
        <ul className="flex flex-col divide-y divide-line">
          {group.parts.filter((p) => partKind(p.id) !== 'speak' || canRecord()).map((p) => {
            const result = state?.lessons[p.id]
            const status = result ? t('lessonOverview.partDone', { percent: Math.round(result.score * 100) }) : t('lessonOverview.partTodo')
            const body = (
              <>
                <span className="flex-1">
                  <span className="block font-medium">{name(p)}</span>
                  <span className="block text-sm text-ink-muted">{sub(p)}</span>
                </span>
                <span className="text-sm text-ink-muted">{result ? `✓ ${Math.round(result.score * 100)}%` : '—'}</span>
              </>
            )
            return (
              <li key={p.id}>
                {locked ? (
                  <div className="flex min-h-11 items-center gap-3 py-2 text-ink-muted">{body}</div>
                ) : (
                  <Link
                    to={`${base}/lessons/${p.id}`}
                    aria-label={t('lessonOverview.partLabel', { name: name(p), status })}
                    className="flex min-h-11 items-center gap-3 py-2 hover:underline"
                  >
                    {body}
                  </Link>
                )}
              </li>
            )
          })}
        </ul>
      </Card>
    </div>
  )
}
