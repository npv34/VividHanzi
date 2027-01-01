import { toDateKey } from '../../../lib/dates.ts'
import { t } from '../../../i18n/index.ts'
import { useSettings } from '../../settings/settingsContext.ts'
import { useProgress } from '../progressContext.ts'

/** Today's answers against the daily goal, as a ring: the end of a session shows what it added. */
export function GoalRing({ now }: { now: Date }) {
  const { progress } = useProgress()
  const { dailyGoal } = useSettings().settings
  const answers = progress.activity[toDateKey(now)]?.answers ?? 0
  const shown = Math.min(answers, dailyGoal)
  const circle = { cx: 60, cy: 60, r: 52, pathLength: 100, fill: 'none', strokeWidth: 11, strokeLinecap: 'round' } as const
  return (
    <div className="flex flex-col items-center gap-2">
      <div
        role="progressbar"
        aria-label={`${t('goal.title')}: ${t('goal.progress', { answers, goal: dailyGoal })}`}
        aria-valuemin={0}
        aria-valuemax={dailyGoal}
        aria-valuenow={shown}
        className="relative size-40"
      >
        <svg aria-hidden="true" viewBox="0 0 120 120" className="size-full -rotate-90">
          <circle {...circle} className="stroke-line" />
          {shown > 0 && (
            <circle {...circle} data-testid="goal-arc" strokeDasharray={`${(shown / dailyGoal) * 100} 200`} className="anim-ring stroke-gold" />
          )}
        </svg>
        <p aria-hidden="true" className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-3xl font-bold tabular-nums">{`${answers}/${dailyGoal}`}</span>
          <span className="text-sm text-ink-muted">{t('goal.answersToday')}</span>
        </p>
      </div>
      <p className="text-ink-muted">{answers >= dailyGoal ? t('goal.met') : t('goal.remaining', { count: dailyGoal - answers })}</p>
    </div>
  )
}
