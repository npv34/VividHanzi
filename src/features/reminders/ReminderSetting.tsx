import { useState } from 'react'
import { CheckboxRow } from '../../components/ui/CheckboxRow.tsx'
import { t } from '../../i18n/index.ts'
import { IosInstallSteps } from '../install/components/IosInstallSteps.tsx'
import { hourLabel, reminders, reminderSupport } from './reminders.ts'
import { useReminderWords } from './useReminderWords.ts'

/** After school or work, when most have time. */
const USUAL_HOUR = 19
/** Nobody wants to be woken by it. */
const HOURS = Array.from({ length: 17 }, (_, i) => i + 6)

/** Settings section: one notification a day, at the hour chosen, on days not studied yet. */
export function ReminderSetting() {
  const { words, studiedOn } = useReminderWords()
  const [hour, setHour] = useState(() => reminders?.hour())
  const [working, setWorking] = useState(false)
  const [problem, setProblem] = useState<'denied' | 'failed'>()
  const support = reminderSupport()

  if (!reminders || support === 'unsupported') return <p>{t('reminder.unsupported')}</p>
  if (support === 'install')
    return (
      <div className="flex flex-col gap-4">
        <p>{t('reminder.installFirst')}</p>
        <IosInstallSteps />
      </div>
    )

  const turnOn = async (at: number) => {
    setWorking(true)
    setProblem(undefined)
    const result = await reminders!.turnOn(at, words, studiedOn)
    if (result === 'on') setHour(at)
    else setProblem(result)
    setWorking(false)
  }
  const turnOff = async () => {
    setWorking(true)
    setProblem(undefined)
    await reminders!.turnOff().catch(() => {})
    setHour(undefined)
    setWorking(false)
  }
  return (
    <div className="flex flex-col gap-4">
      <CheckboxRow checked={hour !== undefined} disabled={working} onChange={(on) => void (on ? turnOn(USUAL_HOUR) : turnOff())} label={t('reminder.label')} hint={t('reminder.hint')} />
      {hour !== undefined && (
        <label className="flex items-center gap-3">
          <span>{t('reminder.hour')}</span>
          <select className="min-h-11 rounded-xl border border-line bg-surface px-3" value={hour} disabled={working} onChange={(event) => void turnOn(Number(event.target.value))}>
            {HOURS.map((one) => (
              <option key={one} value={one}>
                {hourLabel(one)}
              </option>
            ))}
          </select>
        </label>
      )}
      <p role="status" className={problem ? 'text-danger' : 'sr-only'}>
        {problem === 'denied' ? t('reminder.denied') : problem === 'failed' ? t('reminder.failed') : hour !== undefined ? t('reminder.on', { hour: hourLabel(hour) }) : ''}
      </p>
      <p className="text-sm text-ink-muted">{t('reminder.privacy')}</p>
    </div>
  )
}
