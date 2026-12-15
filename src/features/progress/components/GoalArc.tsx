import { t } from '../../../i18n/index.ts'
import { FlameIcon } from './FlameIcon.tsx'

/** Today's answers against the daily goal, as a half circle around the flame. */
export function GoalArc({ value, goal }: { value: number; goal: number }) {
  const label = t('streak.today', { answers: value, goal })
  const arc = 'M 14 100 A 86 86 0 0 1 186 100'
  const line = { d: arc, pathLength: 100, fill: 'none', strokeWidth: 14, strokeLinecap: 'round' } as const
  const share = Math.min(value / goal, 1) * 100
  return (
    <div className="flex flex-col items-center gap-2">
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={goal}
        aria-valuenow={Math.min(value, goal)}
        className="relative w-full max-w-72"
      >
        <svg aria-hidden viewBox="0 0 200 110" className="w-full">
          <path {...line} className="stroke-line" />
          {share > 0 && <path {...line} className="stroke-accent" strokeDasharray={`${share} 200`} />}
        </svg>
        <FlameIcon className="absolute bottom-0 left-1/2 size-24 -translate-x-1/2" />
      </div>
      <p aria-hidden className="text-ink-muted tabular-nums">
        {label}
      </p>
    </div>
  )
}
