import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { Button } from '../../components/ui/Button.tsx'
import { CheckboxRow } from '../../components/ui/CheckboxRow.tsx'
import { clipsAvailable, subscribeClips } from '../../features/speech/clipPlayer.ts'
import { useAccount } from '../../features/account/accountContext.ts'
import { ExportData } from '../../features/export/components/ExportData.tsx'
import { ToneLegend } from '../../features/dictionary/components/ToneLegend.tsx'
import { useProgress } from '../../features/progress/progressContext.ts'
import { DAILY_GOAL_OPTIONS, SESSION_SIZE_OPTIONS } from '../../features/settings/settings.ts'
import { ExerciseTypesChoice } from '../../features/settings/components/ExerciseTypesChoice.tsx'
import { PenChoice } from '../../features/settings/components/PenChoice.tsx'
import { useSettings } from '../../features/settings/settingsContext.ts'
import { THEME_OPTIONS } from '../../features/settings/theme.ts'
import { t } from '../../i18n/index.ts'
import { LANGUAGE_OPTIONS, THEME_LABELS } from './options.ts'

const SOURCE_CODE_URL = 'https://github.com/npv34/VividHanzi'

const DATA_SOURCES = [
  {
    labelKey: 'settings.aboutMeanings',
    name: 'CC-CEDICT',
    url: 'https://cc-cedict.org/wiki/',
    license: 'CC BY-SA 4.0',
  },
  {
    labelKey: 'settings.aboutVietnameseMeanings',
    name: 'CVDICT',
    url: 'https://github.com/ph0ngp/CVDICT',
    license: 'CC BY-SA 4.0',
  },
  {
    labelKey: 'settings.aboutWordList',
    name: 'clem109/hsk-vocabulary',
    url: 'https://github.com/clem109/hsk-vocabulary',
    license: 'MIT',
  },
  {
    labelKey: 'settings.aboutCharacterData',
    name: 'Unicode Unihan',
    url: 'https://www.unicode.org/reports/tr38/',
    license: 'Unicode License v3',
  },
  {
    labelKey: 'settings.aboutEtymology',
    name: 'Make Me a Hanzi',
    url: 'https://github.com/skishore/makemeahanzi',
    license: 'LGPL 3.0+',
  },
  {
    labelKey: 'settings.aboutStrokeOrder',
    name: 'Hanzi Writer data',
    url: 'https://github.com/chanind/hanzi-writer-data',
    license: 'Arphic Public License',
  },
  {
    labelKey: 'settings.aboutExamples',
    name: 'Tatoeba',
    url: 'https://tatoeba.org',
    license: 'CC BY 2.0 FR',
  },
  {
    labelKey: 'settings.aboutWordImages',
    name: 'Twemoji',
    url: 'https://github.com/jdecked/twemoji',
    license: 'CC BY 4.0',
  },
] as const

export function LanguageSettings() {
  return (
    <div className="flex flex-col gap-4">
      <UiLanguageSetting />
      <MeaningLanguageSetting />
    </div>
  )
}

export function StudySettings() {
  return (
    <div className="flex flex-col gap-4">
      <SessionSizeSetting />
      <DailyGoalSetting />
      <ExerciseTypesSetting />
      <section className="border-t border-line pt-4">
        <h2 className="mb-3 text-lg font-semibold">{t('writing.pen.title')}</h2>
        <PenChoice />
      </section>
    </div>
  )
}

export function ToneSettings() {
  return (
    <div className="flex flex-col gap-4">
      <ToggleSetting setting="toneColors" label={t('settings.toneColors')} hint={t('settings.toneColorsHint')} />
      <ToggleSetting setting="toneNumbers" label={t('settings.toneNumbers')} hint={t('settings.toneNumbersHint')} />
      <ToneLegend className="border-t border-line pt-4" />
    </div>
  )
}

export function SoundSettings() {
  return (
    <div className="flex flex-col gap-4">
      <VoiceSourceSetting />
      <ToggleSetting setting="autoSpeak" label={t('settings.autoSpeak')} hint={t('settings.autoSpeakHint')} />
      <ToggleSetting setting="soundEffects" label={t('settings.soundEffects')} hint={t('settings.soundEffectsHint')} />
    </div>
  )
}

/** Cloud files or the browser's voices; only when the cloud voices are turned on (admin › Giọng đọc). */
function VoiceSourceSetting() {
  const { settings, updateSettings } = useSettings()
  const available = useSyncExternalStore(subscribeClips, clipsAvailable, () => false)
  if (!available) return null
  const value = settings.voiceSource ?? 'cloud'
  const options = [
    { id: 'cloud', label: t('settings.voiceCloud'), hint: t('settings.voiceCloudHint') },
    { id: 'device', label: t('settings.voiceDevice'), hint: t('settings.voiceDeviceHint') },
  ] as const
  return (
    <fieldset>
      <legend className="mb-2 text-ink-muted">{t('settings.voice')}</legend>
      <div className="flex flex-col gap-3">
        {options.map((option) => (
          <label key={option.id} className="flex cursor-pointer items-start gap-3">
            <input type="radio" name="voiceSource" className="mt-1 size-5 shrink-0 accent-accent" checked={value === option.id} onChange={() => updateSettings({ voiceSource: option.id })} />
            <span>
              <span className="font-medium">{option.label}</span>
              <span className="block text-sm text-ink-muted">{option.hint}</span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}

export function DataSettings() {
  return (
    <div className="flex flex-col gap-6">
      <section>
        <h2 className="mb-3 text-lg font-semibold">{t('export.title')}</h2>
        <ExportData />
      </section>
      <section className="border-t border-line pt-6">
        <h2 className="mb-3 text-lg font-semibold">{t('settings.usageTitle')}</h2>
        <ShareUsageSetting />
      </section>
      <section className="border-t border-line pt-6">
        <h2 className="mb-3 text-lg font-semibold">{t('settings.reset')}</h2>
        <ResetProgress />
      </section>
    </div>
  )
}

export function AboutSettings() {
  return (
    <>
      <ul className="flex flex-col gap-2">
        {DATA_SOURCES.map((source) => (
          <li key={source.name}>
            {t(source.labelKey)}:{' '}
            <a href={source.url} className="text-accent-strong underline underline-offset-2">
              {source.name}
            </a>{' '}
            ({source.license})
          </li>
        ))}
      </ul>
      <p className="mt-3 text-sm text-ink-muted">{t('settings.aboutLicense')}</p>
      <p className="mt-3 text-sm text-ink-muted">
        {t('settings.aboutSourceCode')}{' '}
        <a href={SOURCE_CODE_URL} className="text-accent-strong underline underline-offset-2">
          GitHub
        </a>
      </p>
    </>
  )
}

/** Radio button styled as a segmented control (the real input stays hidden but accessible). */
const SEGMENTED_OPTION_CLASSES =
  'cursor-pointer rounded-xl border-2 border-line px-5 py-2 font-medium has-checked:border-accent has-checked:bg-accent-soft has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent'

function SessionSizeSetting() {
  const { settings, updateSettings } = useSettings()
  return (
    <NumberChoiceSetting
      name="session-size"
      legend={t('settings.sessionSize')}
      options={SESSION_SIZE_OPTIONS}
      value={settings.sessionSize}
      onChange={(sessionSize) => updateSettings({ sessionSize })}
    />
  )
}

function DailyGoalSetting() {
  const { settings, updateSettings } = useSettings()
  return (
    <NumberChoiceSetting
      name="daily-goal"
      legend={t('settings.dailyGoal')}
      hint={t('settings.dailyGoalHint')}
      options={DAILY_GOAL_OPTIONS}
      value={settings.dailyGoal}
      onChange={(dailyGoal) => updateSettings({ dailyGoal })}
    />
  )
}

type NumberChoiceSettingProps<T extends number> = {
  name: string
  legend: string
  hint?: string
  options: readonly T[]
  value: T
  onChange: (value: T) => void
}

function NumberChoiceSetting<T extends number>({ name, legend, hint, options, value, onChange }: NumberChoiceSettingProps<T>) {
  return (
    <fieldset>
      <legend className="mb-2 text-ink-muted">{legend}</legend>
      <div className="flex gap-2">
        {options.map((option) => (
          <label key={option} className={`${SEGMENTED_OPTION_CLASSES} tabular-nums`}>
            <input
              type="radio"
              name={name}
              value={option}
              checked={value === option}
              onChange={() => onChange(option)}
              className="sr-only"
            />
            {option}
          </label>
        ))}
      </div>
      {hint && <p className="mt-2 text-sm text-ink-muted">{hint}</p>}
    </fieldset>
  )
}

export function ThemeSetting() {
  const { settings, updateSettings } = useSettings()
  return (
    <fieldset>
      <legend className="mb-2 text-ink-muted">{t('settings.theme')}</legend>
      <div className="flex flex-wrap gap-2">
        {THEME_OPTIONS.map((theme) => (
          <label key={theme} className={SEGMENTED_OPTION_CLASSES}>
            <input
              type="radio"
              name="theme"
              value={theme}
              checked={settings.theme === theme}
              onChange={() => updateSettings({ theme })}
              className="sr-only"
            />
            {t(THEME_LABELS[theme])}
          </label>
        ))}
      </div>
      <p className="mt-2 text-sm text-ink-muted">{t('settings.themeHint')}</p>
    </fieldset>
  )
}

/** Exercise types, plus where else they can be picked. */
function ExerciseTypesSetting() {
  return (
    <div>
      <ExerciseTypesChoice legend={t('settings.exerciseTypes')} />
      <p className="mt-3 text-sm text-ink-muted">{t('settings.exerciseTypesHint')}</p>
    </div>
  )
}

type ToggleSettingProps = {
  setting: 'toneColors' | 'toneNumbers' | 'autoSpeak' | 'soundEffects'
  label: string
  hint: string
}

/** A yes/no setting, with a native checkbox (accessible with keyboard and screen reader). */
function ToggleSetting({ setting, label, hint }: ToggleSettingProps) {
  const { settings, updateSettings } = useSettings()
  return (
    <CheckboxRow
      checked={settings[setting]}
      onChange={(checked) => updateSettings({ [setting]: checked })}
      label={label}
      hint={hint}
    />
  )
}

/** Anonymous usage counts, on unless turned off (see analytics/events.ts). */
function ShareUsageSetting() {
  const { settings, updateSettings } = useSettings()
  return (
    <CheckboxRow
      checked={settings.shareUsage !== false}
      onChange={(checked) => updateSettings({ shareUsage: checked ? undefined : false })}
      label={t('settings.shareUsage')}
      hint={t('settings.shareUsageHint')}
    />
  )
}

/** Resetting progress asks for confirmation in two steps, because it cannot be undone. */
function ResetProgress() {
  const { resetProgress } = useProgress()
  const { user } = useAccount()
  const [step, setStep] = useState<'idle' | 'confirming' | 'done'>('idle')
  const cancelRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (step === 'confirming') cancelRef.current?.focus()
  }, [step])

  return (
    <div className="flex flex-col items-start gap-3">
      <p className="text-ink-muted">{t(user ? 'settings.dataDescriptionSynced' : 'settings.dataDescription')}</p>
      {step === 'confirming' ? (
        <div className="flex flex-col gap-3 rounded-xl border border-danger/40 bg-danger/5 p-4">
          <p>{t('settings.resetConfirm')}</p>
          <div className="flex flex-wrap gap-3">
            {/* Focus goes to "Cancel": pressing Enter without looking must not delete anything */}
            <Button ref={cancelRef} variant="secondary" onClick={() => setStep('idle')}>
              {t('common.cancel')}
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                resetProgress()
                setStep('done')
              }}
            >
              {t('settings.resetConfirmButton')}
            </Button>
          </div>
        </div>
      ) : (
        <Button variant="secondary" onClick={() => setStep('confirming')}>
          {t('settings.reset')}
        </Button>
      )}
      <p role="status" className="text-success">
        {step === 'done' ? t('settings.resetDone') : ''}
      </p>
    </div>
  )
}

function UiLanguageSetting() {
  const { settings, updateSettings } = useSettings()
  return (
    <fieldset>
      <legend className="mb-2 text-ink-muted">{t('settings.uiLanguage')}</legend>
      <p className="mb-2 text-sm text-ink-muted">{t('settings.uiLanguageHint')}</p>
      <div className="flex flex-wrap gap-2">
        {LANGUAGE_OPTIONS.map(({ value, label }) => (
          <label key={value} className={SEGMENTED_OPTION_CLASSES}>
            <input
              type="radio"
              name="uiLanguage"
              value={value}
              checked={settings.uiLanguage === value}
              onChange={() => {
                updateSettings({ uiLanguage: value })
                window.location.reload()
              }}
              className="sr-only"
            />
            {label}
          </label>
        ))}
      </div>
    </fieldset>
  )
}

function MeaningLanguageSetting() {
  const { settings, updateSettings } = useSettings()
  return (
    <fieldset>
      <legend className="mb-2 text-ink-muted">{t('settings.meaningLanguage')}</legend>
      <div className="flex flex-wrap gap-2">
        {LANGUAGE_OPTIONS.map(({ value, label }) => (
          <label key={value} className={SEGMENTED_OPTION_CLASSES}>
            <input
              type="radio"
              name="meaningLanguage"
              value={value}
              checked={settings.meaningLanguage === value}
              onChange={() => updateSettings({ meaningLanguage: value })}
              className="sr-only"
            />
            {label}
          </label>
        ))}
      </div>
      <p className="mt-2 text-sm text-ink-muted">{t('settings.meaningLanguageHint')}</p>
    </fieldset>
  )
}
