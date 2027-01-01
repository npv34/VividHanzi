import { useMemo, type ReactNode } from 'react'
import { Link } from 'react-router'
import { ButtonLink } from '../../components/ui/ButtonLink.tsx'
import { Chevron, LinkRow, LinkRows } from '../../components/ui/LinkRow.tsx'
import { PageHeader } from '../../components/ui/PageHeader.tsx'
import { ReviewCard } from '../../features/courses/components/ReviewCard.tsx'
import { useReviewToday } from '../../features/courses/useReviewToday.ts'
import { useCourseProgress } from '../../features/courses/courseProgressContext.ts'
import { usePublishedCourses } from '../../features/courses/usePublishedCourses.ts'
import { hasMeaning, speakable, studiedSentences } from '../../features/lessons/studiedSentences.ts'
import { canRecord } from '../../features/speech/recorder.ts'
import { useCanSpeak } from '../../features/speech/useCanSpeak.ts'
import { useMyStudies } from '../../features/myStudies/myStudiesContext.ts'
import { useProgress } from '../../features/progress/progressContext.ts'
import { getDifficultItems } from '../../features/progress/stats.ts'
import { SetProgressBar } from '../../features/studySets/components/SetProgressBar.tsx'
import { getSetPath } from '../../features/studySets/setPaths.ts'
import { getSetProgress } from '../../features/studySets/setProgress.ts'
import { getStudySet } from '../../features/studySets/studySets.ts'
import { useStudySets } from '../../features/studySets/useStudySets.ts'
import { usePublishedReadings } from '../../features/readings/usePublishedReadings.ts'
import { t } from '../../i18n/index.ts'
import { useLanguagePack } from '../../languages/LanguagePackContext.ts'
import { useStudyProgress } from '../../languages/useStudyProgress.ts'

/** Study: today's review first, then one thing to practise, then the sets and what else to learn. */
export function StudyPage() {
  const progress = useStudyProgress()
  const { code, features, exerciseTypes } = useLanguagePack()
  const { hasLearned, writingMistakes } = useReviewToday()
  const hasReadings = usePublishedReadings().readings.some((entry) => !entry.retired)
  const canListen = useCanSpeak()
  const { courses } = usePublishedCourses()
  const { progress: courseProgress } = useCourseProgress()
  const toSay = useMemo(() => (canRecord() ? speakable(studiedSentences(courses, courseProgress)) : []), [courses, courseProgress])
  const canSay = toSay.length > 0
  const canRecall = toSay.some(({ translation }) => hasMeaning(translation))
  const now = new Date()

  return (
    <>
      <PageHeader title={t('nav.study')} />
      <div className="flex flex-col gap-6">
        <ReviewCard
          title={t('dashboard.today')}
          empty={
            <>
              <p className="text-ink-muted">{t('study.nothingLearned')}</p>
              <ButtonLink to="/courses" className="w-full sm:w-auto sm:self-start">
                {t('study.goToCourses')}
              </ButtonLink>
            </>
          }
        />

        {/* Before any lesson: nothing can be read without it */}
        {features.has('hangul') && (
          <LinkRows>
            <LinkRow to="/study/hangul" title={t('hangul.title')} value="ㄱ ㄴ ㅏ" />
          </LinkRows>
        )}

        {hasLearned && (
          <Section title={t('study.practiseOne')}>
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
              {features.has('writing') && <Tile to="/study/practice?focus=writing" symbol={code === 'ko' ? '쓰' : '写'} label={t('practice.writingTitle')} />}
              {features.has('writing') && writingMistakes > 0 && <Tile to="/study/practice?focus=writing-mistakes" symbol={code === 'ko' ? '틀' : '错'} label={t('study.writingMistakes')} count={writingMistakes} />}
              {canListen && <Tile to="/study/practice?focus=listening" symbol={code === 'ko' ? '듣' : '听'} label={t('listening.title')} />}
              {canSay && <Tile to="/study/practice?focus=speaking" symbol={code === 'ko' ? '말' : '说'} label={t('speaking.title')} />}
              {canRecall && <Tile to="/study/practice?focus=recall" symbol={code === 'ko' ? '역' : '译'} label={t('recall.title')} />}
              <Tile to="/study/mistakes" symbol={code === 'ko' ? '기' : '记'} label={t('mistakes.title')} />
              <Tile to="/study/practice?focus=difficult" symbol={code === 'ko' ? '난' : '难'} label={t('study.difficult')} count={getDifficultItems(progress).length} />
              {exerciseTypes.includes('tone-choice') && <Tile to="/study/practice?type=tone-choice" symbol="声" label={t('exerciseType.tones')} />}
              <Tile to="/study/practice?type=flashcard" symbol={code === 'ko' ? '카' : '卡'} label={t('exerciseType.flashcard')} />
            </ul>
          </Section>
        )}

        {/* Sets, topics and readings are Chinese */}
        {features.has('dictionary') && <MySets now={now} />}

        {features.has('dictionary') && (
          <Section title={t('study.learnMore')}>
            <LinkRows>
              <LinkRow to="/study/hsk" title={t('study.hskTitle')} />
              <LinkRow to="/study/topics" title={t('study.topics')} />
              <LinkRow to="/study/custom" title={t('study.custom')} />
              {hasReadings && <LinkRow to="/readings" title={t('nav.readings')} />}
            </LinkRows>
          </Section>
        )}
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
