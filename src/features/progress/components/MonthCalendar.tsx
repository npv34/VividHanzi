import { useId, useState } from 'react'
import { Button } from '../../../components/ui/Button.tsx'
import { formatMonthYear, formatWeekday, t } from '../../../i18n/index.ts'
import { addDays, toDateKey, type DateKey } from '../../../lib/dates.ts'
import { getFirstMonth, getMonthWeeks } from '../checkIn.ts'
import type { DailyActivity } from '../types.ts'

const addMonths = (month: Date, months: number) => new Date(month.getFullYear(), month.getMonth() + months, 1)
const MONDAY = new Date(2026, 0, 5)

/** One month with the studied days filled in, from the first studied month to this one. */
export function MonthCalendar({ activity, today }: { activity: Record<DateKey, DailyActivity>; today: Date }) {
  const thisMonth = addMonths(today, 0)
  const firstMonth = getFirstMonth(activity, today)
  const [month, setMonth] = useState(thisMonth)
  const titleId = useId()
  const step = (months: number, label: string, path: string, disabled: boolean) => (
    <Button variant="secondary" className="min-h-11 min-w-11 px-3" aria-label={label} disabled={disabled} onClick={() => setMonth(addMonths(month, months))}>
      <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" className="size-5">
        <path d={path} />
      </svg>
    </Button>
  )
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2">
        {step(-1, t('streak.previousMonth'), 'm15 18-6-6 6-6', month <= firstMonth)}
        <h2 id={titleId} aria-live="polite" className="text-lg font-semibold first-letter:uppercase">
          {formatMonthYear(month)}
        </h2>
        {step(1, t('streak.nextMonth'), 'm9 18 6-6-6-6', month >= thisMonth)}
      </div>
      <table aria-labelledby={titleId} className="w-full table-fixed text-center tabular-nums">
        <thead>
          <tr>
            {Array.from({ length: 7 }, (_, i) => (
              <th key={i} scope="col" className="pb-2 text-sm font-normal text-ink-muted">
                {formatWeekday(addDays(MONDAY, i))}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {getMonthWeeks(activity, month, today).map((week, row) => (
            <tr key={row}>
              {week.map((day, column) =>
                day === null ? (
                  <td key={column} />
                ) : (
                  <td
                    key={toDateKey(day.date)}
                    aria-label={day.studied || day.rest ? `${day.date.getDate()}, ${t(day.studied ? 'checkIn.done' : 'streak.rest')}` : String(day.date.getDate())}
                    aria-current={day.today ? 'date' : undefined}
                    className="py-1"
                  >
                    <span
                      className={`mx-auto flex size-9 items-center justify-center rounded-full ${day.studied ? 'bg-accent font-semibold text-on-accent' : day.rest ? 'border-2 border-dashed border-gold bg-gold-soft' : ''} ${day.today ? 'outline-2 outline-offset-2 outline-accent' : ''}`}
                    >
                      {day.date.getDate()}
                    </span>
                  </td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
