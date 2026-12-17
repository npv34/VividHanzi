import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { ButtonLink } from '../../components/ui/ButtonLink.tsx'
import { Card } from '../../components/ui/Card.tsx'
import { Chevron, LinkRow, LinkRows } from '../../components/ui/LinkRow.tsx'
import { PageHeader } from '../../components/ui/PageHeader.tsx'
import { useReviewToday } from '../../features/courses/useReviewToday.ts'
import { useMyStudies } from '../../features/myStudies/myStudiesContext.ts'
import { isDue, isExcluded } from '../../features/progress/progress.ts'
import { useProgress } from '../../features/progress/progressContext.ts'
import { getDifficultItems } from '../../features/progress/stats.ts'
import type { StudyItemId } from '../../features/dictionary/studyItem.ts'
import { SetProgressBar } from '../../features/studySets/components/SetProgressBar.tsx'
import { getSetPath } from '../../features/studySets/setPaths.ts'
import { getSetProgress } from '../../features/studySets/setProgress.ts'
import { getStudySet } from '../../features/studySets/studySets.ts'
import { useStudySets } from '../../features/studySets/useStudySets.ts'
import { t } from '../../i18n/index.ts'

/** Study: today's review first, then one thing to practise, then the sets and what else to learn. */
export function StudyPage() {
  const { progress } = useProgress()
  const { questions, writingMistakes, focus } = useReviewToday()
  const now = new Date()
  const learned = (Object.keys(progress.items) as StudyItemId[]).filter((id) => !isExcluded(progress, id))
  const due = learned.filter((id) => isDue(progress.items[id], now)).length
  const hasLearned = learned.length > 0

  return (
    <>
      <PageHeader title={t('nav.study')} />
      <div className="flex flex-col gap-6">
        <Card className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold">{t('dashboard.today')}</h2>
          {!hasLearned && questions === 0 ? (
            <>
              <p className="text-ink-muted">{t('study.nothingLearned')}</p>
              <ButtonLink to="/courses" className="w-full sm:w-auto sm:self-start">
                {t('study.goToCourses')}
              </ButtonLink>
            </>
          ) : (
            <>
              <p>
                {[due > 0 && t('study.dueWords', { n: due }), questions > 0 && t('study.missedQuestions', { n: questions })].filter(Boolean).join(' · ') ||
                  t('study.nothingDue')}
              </p>
              {focus.length > 0 && <p className="text-sm text-ink-muted">{t('today.focus', { points: focus.join(' · ') })}</p>}
              <ButtonLink to="/study/practice?focus=review" className="w-full sm:w-auto sm:self-start">
                {t(due > 0 || questions > 0 ? 'study.startReview' : 'study.reviewMore')}
              </ButtonLink>
            </>
          )}
        </Card>

        {hasLearned && (
          <Section title={t('study.practiseOne')}>
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
              <Tile to="/study/practice?focus=writing" symbol="写" label={t('practice.writingTitle')} />
              {writingMistakes > 0 && <Tile to="/study/practice?focus=writing-mistakes" symbol="错" label={t('study.writingMistakes')} count={writingMistakes} />}
              <Tile to="/study/practice?focus=difficult" symbol="难" label={t('study.difficult')} count={getDifficultItems(progress).length} />
              <Tile to="/study/practice?type=tone-choice" symbol="声" label={t('exerciseType.tones')} />
              <Tile to="/study/practice?type=flashcard" symbol="卡" label={t('exerciseType.flashcard')} />
            </ul>
          </Section>
        )}

        <MySets now={now} />

        <Section title={t('study.learnMore')}>
          <LinkRows>
            <LinkRow to="/study/hsk" title={t('study.hskTitle')} />
            <LinkRow to="/study/topics" title={t('study.topics')} />
            <LinkRow to="/study/custom" title={t('study.custom')} />
            <LinkRow to="/readings" title={t('nav.readings')} />
          </LinkRows>
        </Section>
      </div>
    </>
  )
}

/** The sets the user is studying, with their progress; their actions are on the set's page. */
function MySets({ now }: { now: Date }) {
  const { myStudies } = useMyStudies()
  const studySets = useStudySets()
  const { progress } = useProgress()
  // A saved set that no longer exists (e.g. a retired topic) is simply not shown
  const sets = myStudies.sets.map(({ setId }) => getStudySet(studySets, setId)).filter((set) => set !== undefined)
  if (sets.length === 0) return null
  return (
    <Section title={t('study.myStudies')}>
      <LinkRows>
        {sets.map((set) => (
          <li key={set.id} className="relative flex items-center gap-3 px-4 py-3 hover:bg-accent-soft">
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <h3 className="font-medium">
                {/* The whole row is the link */}
                <Link to={getSetPath(set)} className="after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-accent">
                  {set.name}
                </Link>
              </h3>
              <SetProgressBar name={set.name} progress={getSetProgress(set, progress, now)} />
            </div>
            <Chevron />
          </li>
        ))}
      </LinkRows>
    </Section>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="flex flex-col gap-3">
      <h2 className="text-lg font-semibold">{title}</h2>
      {children}
    </section>
  )
}

/** `count`: shown when there are any. */
function Tile({ to, symbol, label, count = 0 }: { to: string; symbol: string; label: string; count?: number }) {
  return (
    // On a phone an odd last one takes the whole row: no gap
    <li className="flex max-sm:last:odd:col-span-2">
      <Link to={to} className="flex min-h-14 flex-1 items-center gap-3 rounded-2xl border border-line bg-surface px-3 py-3 font-medium shadow-sm hover:border-accent hover:bg-accent-soft">
        <span aria-hidden="true" lang="zh-Hans" className="font-hanzi text-2xl text-accent-strong">
          {symbol}
        </span>
        <span>
          {label}
          {count > 0 && ` (${count})`}
        </span>
      </Link>
    </li>
  )
}
