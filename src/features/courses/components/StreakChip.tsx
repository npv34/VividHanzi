import { Link } from 'react-router'
import { t, tCount } from '../../../i18n/index.ts'

/** The days in a row; opens the streak page. */
export function StreakChip({ days }: { days: number }) {
  const label = tCount(days, 'courses.streakOne', 'courses.streak')
  return (
    <Link
      to="/streak"
      aria-label={`${label}. ${t('streak.open')}`}
      className="inline-flex min-h-11 items-center gap-1 self-start rounded-full bg-accent-soft px-4 py-1 text-sm font-semibold text-accent-strong hover:underline"
    >
      <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" className="size-4">
        <path d="M12 3c1 4 5 5 5 10a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-3-1-5 1-9Z" />
      </svg>
      {label}
    </Link>
  )
}
