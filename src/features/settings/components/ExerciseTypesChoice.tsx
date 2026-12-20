import type { ReactNode } from 'react'
import { CheckboxRow } from '../../../components/ui/CheckboxRow.tsx'
import { EXERCISE_TYPES } from '../../practice/exerciseDefinitions.ts'
import { exerciseHint, exerciseLabel } from '../../practice/exerciseLabels.ts'
import { useLanguagePack } from '../../../languages/LanguagePackContext.ts'
import { useSettings } from '../settingsContext.ts'
import { t } from '../../../i18n/index.ts'

/**
 * Which exercise types can come up in Study sessions, saved in the settings.
 * Used in Settings and before each session. The last one checked can't be
 * turned off: a session needs at least one type.
 */
export function ExerciseTypesChoice({ legend }: { legend: ReactNode }) {
  const { settings, updateSettings } = useSettings()
  const enabled = settings.exerciseTypes
  // The language's own types; the choices of the other language are kept as they are
  const { code, exerciseTypes } = useLanguagePack()
  const shown = EXERCISE_TYPES.filter((type) => exerciseTypes.includes(type))
  const checkedShown = shown.filter((type) => enabled.includes(type)).length
  return (
    <fieldset>
      <legend className="mb-2 text-ink-muted">{legend}</legend>
      <div className="flex flex-col gap-3">
        {shown.map((type) => {
          const checked = enabled.includes(type)
          return (
            <CheckboxRow
              key={type}
              checked={checked}
              disabled={checked && checkedShown === 1}
              onChange={(on) =>
                updateSettings({ exerciseTypes: EXERCISE_TYPES.filter((other) => (other === type ? on : enabled.includes(other))) })
              }
              label={t(exerciseLabel(type, code))}
              hint={t(exerciseHint(type, code))}
            />
          )
        })}
      </div>
    </fieldset>
  )
}
