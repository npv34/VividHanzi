import { Button } from '../../../components/ui/Button.tsx'
import { Card } from '../../../components/ui/Card.tsx'
import { Confetti } from '../../../components/ui/Confetti.tsx'
import { Mascot } from '../../../components/ui/Mascot.tsx'
import { t } from '../../../i18n/index.ts'
import { pickLocalized } from '../../content/localized.ts'
import { useNextPart } from '../../courses/useNextPart.ts'
import { formatPinyin, getMeanings } from '../../dictionary/dictionary.ts'
import type { StudyItem } from '../../dictionary/studyItem.ts'
import type { SessionSummary as Summary } from '../session.ts'
import { PinyinText } from '../../dictionary/components/PinyinText.tsx'
import { ToneHanzi } from '../../dictionary/components/ToneHanzi.tsx'
import { useMeaning } from '../../meanings/meaningContext.ts'
import { setMeaningOf } from '../../meanings/resolveMeaning.ts'
import { SessionGains } from '../../achievements/components/SessionGains.tsx'
import { useMeaningLanguage } from '../../settings/settingsContext.ts'
import { useFeedbackSound } from '../../sounds/useFeedbackSound.ts'
import { ActionBar } from './ActionBar.tsx'

type SessionSummaryProps = {
  summary: Summary
  /** Items the user did not know, to review them at a glance. */
  missedItems: readonly StudyItem[]
  /** What the session did, under the score (the daily session). */
  recap?: string
  onRestart: () => void
  onLeave: (to: string) => void
}

export function SessionSummary({ summary, missedItems, recap, onRestart, onLeave }: SessionSummaryProps) {
  const meanings = useMeaning()
  const language = useMeaningLanguage()
  const next = useNextPart()
  useFeedbackSound('finish')
  return (
    <Card className="mx-auto flex min-h-[65dvh] max-w-xl flex-col justify-center gap-4 sm:gap-6">
      <Confetti />
      <div className="text-center">
        <Mascot pose="party" className="mx-auto mb-3 w-24" />
        <h2 className="text-3xl font-bold tracking-tight">{t('practice.summary.title')}</h2>
        <p className="mt-2 text-lg text-ink-muted">
          {t('practice.summary.score', { correct: summary.correct, total: summary.total })}
        </p>
        {recap && <p className="mt-1">{t('daily.recap', { recap })}</p>}
      </div>
      <SessionGains now={new Date()} />

      {missedItems.length > 0 ? (
        <section>
          <h3 className="mb-3 font-medium">{t('practice.summary.toReview')}</h3>
          <ul className="divide-y divide-line">
            {missedItems.map((item) => (
              <li key={`${item.kind}:${item.entry.id}`} className="flex items-baseline gap-4 py-2">
                <ToneHanzi entry={item.entry} className="text-2xl" />
                <PinyinText pinyin={formatPinyin(item.entry)} className="text-accent-strong" />
                <span className="text-ink-muted">{setMeaningOf(item, meanings) ?? getMeanings(item.entry.meanings, language)[0]}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : (
        // A missed lesson question is about no word to list
        summary.wrong === 0 && <p className="text-center text-success">{t('practice.summary.allKnown')}</p>
      )}

      <ActionBar>
        <div className="grid grid-cols-2 gap-3">
          {/* What was learned is reviewed: on to the lesson, instead of leaving the learner to look for it */}
          {next && (
            <Button className="col-span-2" onClick={() => onLeave(next.to)}>
              {t('practice.nextLesson', { lesson: pickLocalized(next.next.title, language) })}
            </Button>
          )}
          <Button variant="secondary" onClick={() => onLeave('/')}>
            {t('notFound.backHome')}
          </Button>
          <Button variant={next ? 'secondary' : 'primary'} onClick={onRestart}>
            {t('practice.again')}
          </Button>
        </div>
      </ActionBar>
    </Card>
  )
}
