import { useEffect, useId, useRef, useState } from 'react'
import { Button } from '../../../components/ui/Button.tsx'
import { Card } from '../../../components/ui/Card.tsx'
import { t, tCount } from '../../../i18n/index.ts'
import { hsk } from '../../dictionary/hskData.ts'
import { getStudyItemId } from '../../dictionary/studyItem.ts'
import type { HskLevel } from '../../dictionary/types.ts'
import { useSettings } from '../../settings/settingsContext.ts'
import { HSK_LEVELS } from '../../studySets/studySets.ts'
import { countHskLevelChanges, type LeveledItem } from '../progress.ts'
import { useProgress } from '../progressContext.ts'

/** All HSK words with their level (characters are learned through them). */
const leveledItems = (): LeveledItem[] =>
  hsk().hskWordItems.flatMap((item) =>
    item.entry.hskLevel === undefined ? [] : [{ itemId: getStudyItemId(item), hskLevel: item.entry.hskLevel }],
  )

/**
 * The user states their HSK level and progress adjusts (see applyHskLevel).
 * It marks hundreds of items at once, so it says what will change and asks first; Undo goes back to the previous level.
 */
export function HskLevelCard() {
  const { settings, updateSettings } = useSettings()
  const { progress, applyHskLevel } = useProgress()
  const [selected, setSelected] = useState(settings.hskLevel)
  const [step, setStep] = useState<'idle' | 'confirming' | 'saved' | 'undone'>('idle')
  const [previous, setPrevious] = useState(settings.hskLevel)
  const cancelRef = useRef<HTMLButtonElement>(null)
  const selectId = useId()

  useEffect(() => {
    if (step === 'confirming') cancelRef.current?.focus()
  }, [step])

  const apply = (level: HskLevel | null) => {
    applyHskLevel(leveledItems(), level)
    updateSettings({ hskLevel: level })
    setSelected(level)
  }
  const changes = step === 'confirming' ? describeChanges(countHskLevelChanges(progress, leveledItems(), selected, new Date())) : []

  return (
    <Card className="flex flex-col gap-3">
      <h2 className="text-lg font-semibold">{t('profile.hskLevel')}</h2>
      <p className="text-sm text-ink-muted">{t('profile.hskLevelDescription')}</p>
      <div className="flex flex-wrap items-center gap-3">
        <label htmlFor={selectId}>{t('profile.hskLevelLabel')}</label>
        <select
          id={selectId}
          value={selected ?? ''}
          onChange={(event) => {
            setSelected(parseLevel(event.target.value))
            setStep('idle')
          }}
          className="rounded-lg border border-line bg-surface px-3 py-2"
        >
          <option value="">{t('profile.hskLevelNone')}</option>
          {HSK_LEVELS.map((level) => (
            <option key={level} value={level}>
              {t('profile.hskLevelOption', { level })}
            </option>
          ))}
        </select>
        <Button onClick={() => setStep('confirming')} disabled={selected === settings.hskLevel || step === 'confirming'}>
          {t('profile.hskLevelApply')}
        </Button>
      </div>
      {step === 'confirming' && (
        <div className="flex flex-col gap-3 rounded-xl border border-line bg-paper p-4">
          <p className="font-medium">
            {selected === null ? t('profile.hskLevelConfirmNone') : t('profile.hskLevelConfirm', { level: selected })}
          </p>
          <ul className="list-disc pl-5 text-sm">
            {changes.length === 0 ? <li>{t('profile.hskLevelNoChange')}</li> : changes.map((line) => <li key={line}>{line}</li>)}
          </ul>
          <div className="flex flex-wrap gap-3">
            <Button ref={cancelRef} variant="secondary" onClick={() => setStep('idle')}>
              {t('common.cancel')}
            </Button>
            <Button
              onClick={() => {
                setPrevious(settings.hskLevel)
                apply(selected)
                setStep('saved')
              }}
            >
              {t('profile.hskLevelConfirmButton')}
            </Button>
          </div>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <p role="status" className="text-sm text-success">
          {step === 'undone'
            ? t('profile.hskLevelUndone')
            : step !== 'saved'
              ? ''
              : settings.hskLevel === null
                ? t('profile.hskLevelCleared')
                : t('profile.hskLevelSaved', { level: settings.hskLevel })}
        </p>
        {step === 'saved' && (
          <Button
            variant="secondary"
            onClick={() => {
              apply(previous)
              setStep('undone')
            }}
          >
            {t('session.undo')}
          </Button>
        )}
      </div>
    </Card>
  )
}

function describeChanges({ known, basic, basicStudied, again, removed }: ReturnType<typeof countHskLevelChanges>): string[] {
  return [
    known > 0 && tCount(known, 'profile.hskLevelKnownOne', 'profile.hskLevelKnown'),
    basic > 0 && tCount(basic, 'profile.hskLevelBasicOne', 'profile.hskLevelBasic'),
    basicStudied > 0 && tCount(basicStudied, 'profile.hskLevelBasicStudiedOne', 'profile.hskLevelBasicStudied'),
    again > 0 && tCount(again, 'profile.hskLevelAgainOne', 'profile.hskLevelAgain'),
    removed > 0 && tCount(removed, 'profile.hskLevelRemovedOne', 'profile.hskLevelRemoved'),
  ].filter((line) => line !== false)
}

function parseLevel(value: string): HskLevel | null {
  return HSK_LEVELS.find((level) => String(level) === value) ?? null
}
