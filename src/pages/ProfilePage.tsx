import { Link } from 'react-router'
import { Badges } from '../features/achievements/components/Badges.tsx'
import { AccountCard } from '../features/account/components/AccountCard.tsx'
import { ClassesCard } from '../features/classes/components/ClassesCard.tsx'
import { useAccount } from '../features/account/accountContext.ts'
import { ButtonLink } from '../components/ui/ButtonLink.tsx'
import { Card, CardGroup } from '../components/ui/Card.tsx'
import { StatCard } from '../components/ui/StatCard.tsx'
import { hsk as hskData } from '../features/dictionary/hskData.ts'
import { getRecentlyStudied } from '../features/myStudies/myStudies.ts'
import { useMyStudies } from '../features/myStudies/myStudiesContext.ts'
import { HskLevelCard } from '../features/progress/components/HskLevelCard.tsx'
import { useProgress } from '../features/progress/progressContext.ts'
import { getAnswerTotals, summarizeCharacters, summarizeItems } from '../features/progress/stats.ts'
import { getCurrentStreak } from '../features/progress/streak.ts'
import { useStudySets } from '../features/studySets/useStudySets.ts'
import { getSetPath } from '../features/studySets/setPaths.ts'
import { SetProgressBar } from '../features/studySets/components/SetProgressBar.tsx'
import { getSetProgress } from '../features/studySets/setProgress.ts'
import { getStudySet } from '../features/studySets/studySets.ts'
import { StudyLanguageCard } from '../languages/StudyLanguageCard.tsx'
import { useLanguagePack } from '../languages/LanguagePackContext.ts'
import { activityInLanguage } from '../languages/practice.ts'
import { useLanguageWords } from '../languages/useStudyProgress.ts'
import { formatDate, formatPercent, t } from '../i18n/index.ts'

/**
 * Profile: a summary of what is stored in this browser and, when accounts
 * are configured, sign-in to sync it. Everything comes from per-item progress
 * and My Studies.
 */
export function ProfilePage() {
  const { progress } = useProgress()
  const account = useAccount()
  const { code, features } = useLanguagePack()
  const hsk = features.has('hskStats')
  const { words } = useLanguageWords()
  const { myStudies } = useMyStudies()
  const studySets = useStudySets()
  const now = new Date()
  // HSK 1-4 in Chinese; in Korean, the words of its published courses
  const overall = summarizeItems(words, progress, now)
  const studyingSets = myStudies.sets
    .map(({ setId }) => getStudySet(studySets, setId))
    .filter((set) => set !== undefined)
  const recent = getRecentlyStudied(myStudies).flatMap(({ setId, studiedAt }) => {
    const set = getStudySet(studySets, setId)
    return set ? [{ set, studiedAt }] : []
  })

  return (
    <>
      <div className="flex flex-col gap-4 sm:gap-6">
        <section aria-labelledby="profile-overview">
          <h2 id="profile-overview" className="mb-3 text-lg font-semibold">
            {t('profile.overall')}
          </h2>
          <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {hsk && (
              <StatCard
                label={t('profile.charactersMastered')}
                value={summarizeCharacters(hskData().hskCharacterItems, hskData().hskWordItems, progress, now).mastered}
                detail={t('stats.studiedOf', { total: hskData().hskCharacterItems.length })}
              />
            )}
            <StatCard label={t('profile.wordsMastered')} value={overall.mastered} detail={t('stats.studiedOf', { total: words.length })} />
            <StatCard label={t('profile.reviews')} value={getAnswerTotals(activityInLanguage(progress.activity, code)).answers} />
            <StatCard label={t('stats.streak')} value={getCurrentStreak(progress.activity, now)} />
          </dl>
          {hsk && (
            <p className="mt-3 text-sm text-ink-muted">
              {t('profile.overallDetail', {
                percent: formatPercent(overall.total > 0 ? overall.mastered / overall.total : 0),
                studied: overall.studied,
                total: overall.total,
              })}
            </p>
          )}
        </section>

        <Badges />

        {/* About the learner rather than their study: one group, below the numbers */}
        <CardGroup>
          <StudyLanguageCard />
          <AccountCard />
          <ClassesCard />
          {/* HSK levels and sets are Chinese */}
          {hsk && <HskLevelCard />}
        </CardGroup>

        {hsk && (
          <>
            <Card>
              <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="text-lg font-semibold">{t('profile.studying')}</h2>
                <Link to="/study" className="text-accent-strong underline underline-offset-2">
                  {t('profile.manageSets')}
                </Link>
              </div>
              {studyingSets.length === 0 ? (
                <div className="flex flex-col items-start gap-3">
                  <p className="text-ink-muted">{t('myStudies.empty')}</p>
                  <ButtonLink to="/study/hsk">{t('myStudies.browseHsk')}</ButtonLink>
                </div>
              ) : (
                <ul className="flex flex-col gap-4">
                  {studyingSets.map((set) => (
                    <li key={set.id} className="flex flex-col gap-1.5">
                      <Link to={getSetPath(set)} className="font-medium hover:text-accent-strong hover:underline">
                        {set.name}
                      </Link>
                      <SetProgressBar name={set.name} progress={getSetProgress(set, progress, now)} />
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            <Card>
              <h2 className="mb-3 text-lg font-semibold">{t('profile.recent')}</h2>
              {recent.length === 0 ? (
                <p className="text-ink-muted">{t('profile.noRecent')}</p>
              ) : (
                <ul className="divide-y divide-line">
                  {recent.map(({ set, studiedAt }) => (
                    <li key={set.id} className="flex flex-wrap items-baseline justify-between gap-2 py-2">
                      <Link to={getSetPath(set)} className="font-medium hover:text-accent-strong hover:underline">
                        {set.name}
                      </Link>
                      <span className="text-sm text-ink-muted">{formatDate(new Date(studiedAt))}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </>
        )}

        {!account.enabled && <p className="text-sm text-ink-muted">{t('profile.localNote')}</p>}
      </div>
    </>
  )
}
