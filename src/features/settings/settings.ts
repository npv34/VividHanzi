import { isRecord, readJson, writeJson, type KeyValueStorage } from '../../lib/storage.ts'
import type { UiLocale } from '../../i18n/index.ts'
import type { ContentLanguage } from '../content/types.ts'
import type { HskLevel } from '../dictionary/types.ts'
import { EXERCISE_TYPES } from '../practice/exerciseDefinitions.ts'
import { DEFAULT_SESSION_SIZE } from '../practice/session.ts'
import type { ExerciseType } from '../practice/types.ts'
import { HSK_LEVELS } from '../studySets/studySets.ts'
import { isThemePreference, type ThemePreference } from './theme.ts'
import { isLanguageCode, type LanguageCode } from '../../languages/index.ts'

/** Session sizes that can be chosen in Settings. */
export const SESSION_SIZE_OPTIONS = [5, 10, 20] as const

export type SessionSize = (typeof SESSION_SIZE_OPTIONS)[number]

/** Daily goals (answers per day) that can be chosen in Settings. */
export const DAILY_GOAL_OPTIONS = [10, 20, 30, 50] as const

export type DailyGoal = (typeof DAILY_GOAL_OPTIONS)[number]

/** The pen of the writing pad. The width is in the units of a character, whose box is 900 wide: it keeps its look on any pad. */
export const PEN_SIZES = ['thin', 'medium', 'bold'] as const
export type PenSize = (typeof PEN_SIZES)[number]
export const PEN_WIDTHS: Record<PenSize, number> = { thin: 4, medium: 24, bold: 48 }

/** No red: the accent shows the next stroke. */
export const PEN_COLORS = ['ink', 'blue', 'green', 'orange', 'purple'] as const
export type PenColor = (typeof PEN_COLORS)[number]
export const PEN_COLOR_VARS: Record<PenColor, string> = {
  ink: 'var(--color-ink)',
  blue: 'var(--color-tone-4)',
  green: 'var(--color-tone-3)',
  orange: 'var(--color-pen-orange)',
  purple: 'var(--color-hsk-5)',
}

/** Language of the meanings shown in flashcards, quizzes and word lists. */
export type MeaningLanguage = ContentLanguage

export interface Settings {
  sessionSize: SessionSize
  /** Answers per day the user aims for. */
  dailyGoal: DailyGoal
  /** Color characters by the tone of their pronunciation. */
  toneColors: boolean
  /** Also show pinyin with tone numbers ("ni3 hao3"). */
  toneNumbers: boolean
  /** Lessons read a new word aloud once when it appears. */
  autoSpeak: boolean
  /** Lectures are read aloud in Vietnamese; unset follows `autoSpeak`. */
  lectureVoice?: boolean
  /** A short sound when an answer is shown right or wrong, and when a lesson or session ends. */
  soundEffects: boolean
  /** Where voices come from: the files made in the cloud (unset), or the browser's own voices. */
  voiceSource?: 'cloud' | 'device'
  /**
   * Exercise types that can come up in Study sessions, always at least one.
   * Next to other types, writing only comes up when an item's writing is
   * due; on its own, the session is writing only (see isWritingOnly).
   */
  exerciseTypes: readonly ExerciseType[]
  penSize: PenSize
  penColor: PenColor
  /** Color theme: system, light or dark. */
  theme: ThemePreference
  /** HSK level the user says they have (see applyHskLevel), or `null` if they haven't given one. */
  hskLevel: HskLevel | null
  /** Language of the teachers' meanings; the dictionary stays in English. */
  meaningLanguage: MeaningLanguage
  /** Language of the app's interface texts; changing it reloads the page. */
  uiLanguage: UiLocale
  /** The language being studied; unset until the learner chooses (see StudyLanguageGate). */
  studyLanguage?: LanguageCode
  /** `false`: no anonymous usage counts are sent (see analytics/events.ts); unset is on. */
  shareUsage?: false
}

export const DEFAULT_SETTINGS: Settings = {
  sessionSize: DEFAULT_SESSION_SIZE,
  dailyGoal: 20,
  toneColors: true,
  toneNumbers: false,
  autoSpeak: true,
  soundEffects: true,
  exerciseTypes: EXERCISE_TYPES,
  penSize: 'medium',
  penColor: 'ink',
  theme: 'system',
  hskLevel: null,
  meaningLanguage: 'en',
  uiLanguage: 'en',
}

/** The index.html script reads the theme from this same key before the app loads. */
export const SETTINGS_STORAGE_KEY = 'hanzivocab.settings'
const CURRENT_VERSION = 1

export function saveSettings(settings: Settings, storage?: KeyValueStorage): boolean {
  return writeJson(SETTINGS_STORAGE_KEY, { version: CURRENT_VERSION, ...settings }, storage)
}

/**
 * Loads settings; any missing or invalid value takes its default. That way
 * settings saved before an option existed keep working without a version
 * change.
 */
export function loadSettings(storage?: KeyValueStorage, languages: readonly string[] = browserLanguages()): Settings {
  const saved = readJson(SETTINGS_STORAGE_KEY, storage)
  const meaningLanguage = defaultMeaningLanguage(languages)
  if (!isRecord(saved) || saved.version !== CURRENT_VERSION) return { ...DEFAULT_SETTINGS, meaningLanguage, uiLanguage: meaningLanguage }
  return {
    sessionSize: isSessionSize(saved.sessionSize) ? saved.sessionSize : DEFAULT_SETTINGS.sessionSize,
    dailyGoal: DAILY_GOAL_OPTIONS.find((goal) => goal === saved.dailyGoal) ?? DEFAULT_SETTINGS.dailyGoal,
    toneColors: typeof saved.toneColors === 'boolean' ? saved.toneColors : DEFAULT_SETTINGS.toneColors,
    toneNumbers: typeof saved.toneNumbers === 'boolean' ? saved.toneNumbers : DEFAULT_SETTINGS.toneNumbers,
    autoSpeak: typeof saved.autoSpeak === 'boolean' ? saved.autoSpeak : DEFAULT_SETTINGS.autoSpeak,
    ...(typeof saved.lectureVoice === 'boolean' && { lectureVoice: saved.lectureVoice }),
    soundEffects: typeof saved.soundEffects === 'boolean' ? saved.soundEffects : DEFAULT_SETTINGS.soundEffects,
    ...((saved.voiceSource === 'cloud' || saved.voiceSource === 'device') && { voiceSource: saved.voiceSource }),
    exerciseTypes: loadExerciseTypes(saved),
    penSize: PEN_SIZES.find((size) => size === saved.penSize) ?? DEFAULT_SETTINGS.penSize,
    penColor: PEN_COLORS.find((color) => color === saved.penColor) ?? DEFAULT_SETTINGS.penColor,
    theme: isThemePreference(saved.theme) ? saved.theme : DEFAULT_SETTINGS.theme,
    hskLevel: HSK_LEVELS.find((level) => level === saved.hskLevel) ?? DEFAULT_SETTINGS.hskLevel,
    meaningLanguage: saved.meaningLanguage === 'vi' || saved.meaningLanguage === 'en' ? saved.meaningLanguage : meaningLanguage,
    // Same browser-language default as the meaning language
    uiLanguage: saved.uiLanguage === 'vi' || saved.uiLanguage === 'en' ? saved.uiLanguage : meaningLanguage,
    ...(isLanguageCode(saved.studyLanguage) && { studyLanguage: saved.studyLanguage }),
    ...(saved.shareUsage === false && { shareUsage: false as const }),
  }
}

/** Vietnamese if the browser's first language is Vietnamese, otherwise English. */
export function defaultMeaningLanguage(languages: readonly string[]): MeaningLanguage {
  return languages[0]?.toLowerCase().startsWith('vi') ? 'vi' : 'en'
}

function browserLanguages(): readonly string[] {
  if (typeof navigator === 'undefined') return []
  if (navigator.languages?.length > 0) return navigator.languages
  return navigator.language ? [navigator.language] : []
}

export function isSessionSize(value: unknown): value is SessionSize {
  return SESSION_SIZE_OPTIONS.some((option) => option === value)
}

/** Only writing chosen: sessions write the items that can be written (see selectWritingItems). */
export function isWritingOnly(types: readonly ExerciseType[]): boolean {
  return types.length > 0 && types.every((type) => type === 'writing')
}

/**
 * The saved exercise types, in EXERCISE_TYPES order. Settings saved before
 * they existed only had a writing switch (`writingExercises`): everything is
 * on except writing if it was off.
 */
function loadExerciseTypes(saved: Record<string, unknown>): readonly ExerciseType[] {
  if (Array.isArray(saved.exerciseTypes)) {
    const types = EXERCISE_TYPES.filter((type) => (saved.exerciseTypes as unknown[]).includes(type))
    return types.length > 0 ? types : DEFAULT_SETTINGS.exerciseTypes
  }
  return saved.writingExercises === false ? EXERCISE_TYPES.filter((type) => type !== 'writing') : EXERCISE_TYPES
}
