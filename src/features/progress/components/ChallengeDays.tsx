import { formatDayMonth, formatNumericDay, t } from '../../../i18n/index.ts'
import { toDateKey } from '../../../lib/dates.ts'
import type { ChallengeDay } from '../checkIn.ts'

/** The five days of the round: a tick on those studied, today by name. */
export function ChallengeDays({ days }: { days: readonly ChallengeDay[] }) {
  return (
    <ol className="grid grid-cols-5 gap-2">
      {days.map(({ date, done, today }) => (
        <li
          key={toDateKey(date)}
          className={`flex flex-col items-center gap-2 rounded-xl px-1 py-3 text-xs sm:text-sm ${today ? 'bg-accent-soft font-semibold text-accent-strong' : 'bg-paper text-ink-muted'}`}
        >
          <span aria-hidden className={`flex size-9 items-center justify-center rounded-full ${done ? 'bg-accent text-on-accent' : 'border-2 border-dashed border-line'}`}>
            {done && (
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" className="size-5">
                <path d="m5 13 4 4L19 7" />
              </svg>
            )}
          </span>
          <span aria-hidden className="text-center">{today ? t('checkIn.today') : formatNumericDay(date)}</span>
          <span className="sr-only">
            {today ? t('checkIn.today') : formatDayMonth(date)}
            {done && `, ${t('checkIn.done')}`}
          </span>
        </li>
      ))}
    </ol>
  )
}
