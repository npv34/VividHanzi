import { Card } from '../../../components/ui/Card.tsx'
import { formatWeekday, t } from '../../../i18n/index.ts'
import { fromDateKey } from '../../../lib/dates.ts'
import { useSettings } from '../../settings/settingsContext.ts'
import { useProgress } from '../progressContext.ts'
import { getActivityCalendar, getGoalLevel } from '../stats.ts'
import { DailyGoal } from './DailyGoal.tsx'

/** Minutes offered to a new learner and the daily goal (answers, ~30 s each) each stands for. */
const GOAL_MINUTES = [
  { minutes: 5, dailyGoal: 10 },
  { minutes: 10, dailyGoal: 20 },
  { minutes: 15, dailyGoal: 30 },
] as const

/** Home: today against the goal, and how the days of this week went. Before any answer, how long to study a day. */
export function GoalCard({ now }: { now: Date }) {
  const { progress } = useProgress()
  const hasStudied = Object.keys(progress.activity).length > 0
  return <Card>{hasStudied ? <><DailyGoal now={now} withStreak={false} /><Week now={now} /></> : <GoalChoice />}</Card>
}

function GoalChoice() {
  const { settings, updateSettings } = useSettings()
  return (
    <fieldset>
      <legend className="mb-3 text-lg font-semibold">{t('goal.choose')}</legend>
      <div className="grid grid-cols-3 gap-2">
        {GOAL_MINUTES.map(({ minutes, dailyGoal }) => (
          <label
            key={minutes}
            className="flex min-h-11 cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-line px-2 py-2 font-medium has-checked:border-accent has-checked:bg-accent-soft has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent"
          >
            <input type="radio" name="goal-minutes" checked={settings.dailyGoal === dailyGoal} onChange={() => updateSettings({ dailyGoal })} className="sr-only" />
            {t('today.goalMinutes', { minutes })}{' '}
            <span className="text-xs font-normal text-ink-muted">{t('today.goalAnswers', { count: dailyGoal })}</span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}

/** Monday to Sunday: a tick where the goal was met, a half disc where less was done. */
function Week({ now }: { now: Date }) {
  const { progress } = useProgress()
  const { dailyGoal } = useSettings().settings
  const days = getActivityCalendar(progress.activity, now, 1)[0]!
  const today = days.findLast((day) => !day.future)
  return (
    <ol aria-label={t('goal.week')} className="mt-4 grid grid-cols-7 gap-1">
      {days.map((day) => {
        const met = getGoalLevel(day.answers, dailyGoal) >= 3
        const state = met ? 'goal.dayMet' : day.answers > 0 ? 'goal.dayStudied' : undefined
        return (
          <li key={day.date} aria-current={day === today ? 'date' : undefined} className={`flex flex-col items-center gap-1 text-xs ${day === today ? 'font-semibold text-accent-strong' : 'text-ink-muted'}`}>
            <span>{formatWeekday(fromDateKey(day.date))}</span>
            <span
              aria-hidden="true"
              className={`flex size-8 items-center justify-center rounded-full border-2 ${met ? 'border-success bg-success text-on-accent' : day.answers > 0 ? 'border-success' : 'border-dashed border-line'}`}
            >
              {met ? (
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" className="size-4">
                  <path d="m5 13 4 4L19 7" />
                </svg>
              ) : (
                day.answers > 0 && (
                  <svg viewBox="0 0 24 24" fill="currentColor" className="size-5 text-success">
                    <path d="M12 2a10 10 0 0 0 0 20z" />
                  </svg>
                )
              )}
            </span>
            {state && <span className="sr-only">{t(state)}</span>}
          </li>
        )
      })}
    </ol>
  )
}
