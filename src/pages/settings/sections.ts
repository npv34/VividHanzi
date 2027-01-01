import type { ComponentType } from 'react'
import { InstallSetting } from '../../features/install/components/InstallSetting.tsx'
import { ReminderSetting } from '../../features/reminders/ReminderSetting.tsx'
import { hourLabel, reminders } from '../../features/reminders/reminders.ts'
import type { Settings } from '../../features/settings/settings.ts'
import { t, type MessageKey } from '../../i18n/index.ts'
import type { LanguageFeature } from '../../languages/index.ts'
import { StudyLanguageSetting } from '../../languages/StudyLanguageCard.tsx'
import { LANGUAGE_OPTIONS, THEME_LABELS } from './options.ts'
import { AboutSettings, DataSettings, LanguageSettings, SoundSettings, StudySettings, ThemeSetting, ToneSettings } from './SettingsSections.tsx'

export interface SettingsSection {
  /** Last part of its URL: /settings/language. */
  id: 'studyLanguage' | 'language' | 'study' | 'reminder' | 'tones' | 'sound' | 'appearance' | 'app' | 'data' | 'about'
  titleKey: MessageKey
  /** What is chosen now, shown on the list. */
  value?: (settings: Settings) => string
  /** Only for the languages with this feature. */
  feature?: LanguageFeature
  /** False where it cannot be used: not shown. */
  available?: boolean
  Content: ComponentType
}

export const SETTINGS_SECTIONS: readonly SettingsSection[] = [
  { id: 'studyLanguage', titleKey: 'studyLanguage.label', Content: StudyLanguageSetting },
  { id: 'language', titleKey: 'settings.language', value: (s) => LANGUAGE_OPTIONS.find((o) => o.value === s.uiLanguage)!.label, Content: LanguageSettings },
  { id: 'study', titleKey: 'settings.practice', value: (s) => t('settings.goalValue', { goal: s.dailyGoal }), Content: StudySettings },
  { id: 'reminder', titleKey: 'reminder.title', available: reminders !== undefined, value: () => (reminders?.hour() === undefined ? t('reminder.off') : hourLabel(reminders.hour()!)), Content: ReminderSetting },
  { id: 'tones', titleKey: 'settings.tones', feature: 'hskStats', Content: ToneSettings },
  { id: 'sound', titleKey: 'settings.sound', Content: SoundSettings },
  { id: 'appearance', titleKey: 'settings.appearance', value: (s) => t(THEME_LABELS[s.theme]), Content: ThemeSetting },
  { id: 'app', titleKey: 'settings.app', Content: InstallSetting },
  { id: 'data', titleKey: 'settings.data', Content: DataSettings },
  { id: 'about', titleKey: 'settings.about', Content: AboutSettings },
]
