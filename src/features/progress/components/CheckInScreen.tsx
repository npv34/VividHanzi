import { useEffect, useRef } from 'react'
import { Button } from '../../../components/ui/Button.tsx'
import { Card } from '../../../components/ui/Card.tsx'
import { Mascot } from '../../../components/ui/Mascot.tsx'
import { t } from '../../../i18n/index.ts'
import { ActionBar } from '../../practice/components/ActionBar.tsx'
import { CHALLENGE_DAYS, getChallenge } from '../checkIn.ts'
import { useProgress } from '../progressContext.ts'
import { ChallengeDays } from './ChallengeDays.tsx'
import { FlameIcon } from './FlameIcon.tsx'

/** "Checked in!": today counts for the five-day challenge. */
export function CheckInScreen({ today, onContinue }: { today: Date; onContinue: () => void }) {
  const { activity } = useProgress().progress
  const { count, days } = getChallenge(activity, today)
  // The button just pressed is gone: start from the title, so it is read out
  const title = useRef<HTMLHeadingElement>(null)
  useEffect(() => title.current?.focus(), [])
  return (
    <Card className="mx-auto flex min-h-[65dvh] max-w-xl flex-col justify-center gap-6 text-center">
      <div className="flex flex-col items-center gap-2">
        <div className="flex items-end justify-center gap-3">
          <Mascot pose="party" className="w-24" />
          <FlameIcon className="size-24" />
        </div>
        <p>
          <span aria-hidden>
            <span className="text-5xl font-bold text-accent">{count}</span>
            <span className="text-2xl font-semibold text-ink-muted">/{CHALLENGE_DAYS}</span>
          </span>
          <span className="sr-only">{t('checkIn.count', { count, total: CHALLENGE_DAYS })}</span>
        </p>
        <h1 ref={title} tabIndex={-1} className="text-3xl font-bold tracking-tight outline-none">
          {t('checkIn.title')}
        </h1>
        {count === CHALLENGE_DAYS && <p className="text-ink-muted">{t('checkIn.roundDone')}</p>}
      </div>
      <ChallengeDays days={days} />
      <ActionBar>
        <Button className="w-full" onClick={onContinue}>
          {t('checkIn.continue')}
        </Button>
      </ActionBar>
    </Card>
  )
}
