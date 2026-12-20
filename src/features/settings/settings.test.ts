import { describe, expect, it, vi } from 'vitest'
import { memoryStorage } from '../../test/memoryStorage.ts'
import { EXERCISE_TYPES } from '../practice/exerciseDefinitions.ts'
import { DEFAULT_SETTINGS, defaultMeaningLanguage, isSessionSize, loadSettings, saveSettings } from './settings.ts'

describe('saveSettings / loadSettings', () => {
  it('saves and loads settings', () => {
    const storage = memoryStorage()
    const settings = { sessionSize: 20, dailyGoal: 50, toneColors: false, toneNumbers: true, autoSpeak: false, soundEffects: false, exerciseTypes: ['pinyin-choice', 'writing'], penSize: 'bold', penColor: 'blue', theme: 'dark', hskLevel: 3, meaningLanguage: 'vi', uiLanguage: 'vi' } as const
    saveSettings(settings, storage)

    expect(loadSettings(storage)).toEqual(settings)
  })

  it('uses the defaults with no saved settings', () => {
    expect(loadSettings(memoryStorage())).toEqual(DEFAULT_SETTINGS)
  })

  it('settings saved before tones existed take the default values', () => {
    const storage = memoryStorage({ 'hanzivocab.settings': JSON.stringify({ version: 1, sessionSize: 5 }) })
    expect(loadSettings(storage)).toEqual({ sessionSize: 5, dailyGoal: 20, toneColors: true, toneNumbers: false, autoSpeak: true, soundEffects: true, exerciseTypes: EXERCISE_TYPES, penSize: 'medium', penColor: 'ink', theme: 'system', hskLevel: null, meaningLanguage: 'en', uiLanguage: 'en' })
  })

  it('ignores invalid values', () => {
    const storage = memoryStorage({ 'hanzivocab.settings': JSON.stringify({ version: 1, sessionSize: 7, penSize: 9, penColor: 'red', theme: 'sepia', hskLevel: 6 }) })
    expect(loadSettings(storage)).toEqual(DEFAULT_SETTINGS)
  })
})

describe('sound effects', () => {
  it('soundEffects defaults to true and keeps a saved false', () => {
    expect(loadSettings(memoryStorage()).soundEffects).toBe(true)
    const storage = memoryStorage()
    saveSettings({ ...DEFAULT_SETTINGS, soundEffects: false }, storage)
    expect(loadSettings(storage).soundEffects).toBe(false)
  })
})

describe('exercise types', () => {
  const load = (saved: object) =>
    loadSettings(memoryStorage({ 'hanzivocab.settings': JSON.stringify({ version: 1, ...saved }) })).exerciseTypes

  it('turns the old writing switch into the list: all types, without writing if it was off', () => {
    expect(load({ writingExercises: false })).toEqual(EXERCISE_TYPES.filter((type) => type !== 'writing'))
    expect(load({ writingExercises: true })).toEqual(EXERCISE_TYPES)
  })

  it('drops unknown types and keeps the usual order', () => {
    expect(load({ exerciseTypes: ['tone-choice', 'sing-along', 'flashcard'] })).toEqual(['flashcard', 'tone-choice'])
  })

  it('keeps writing alone, and falls back to all types if none is left', () => {
    expect(load({ exerciseTypes: ['writing'] })).toEqual(['writing'])
    expect(load({ exerciseTypes: [] })).toEqual(EXERCISE_TYPES)
  })
})

describe('lectureVoice', () => {
  const load = (saved: object) => loadSettings(memoryStorage({ 'hanzivocab.settings': JSON.stringify({ version: 1, ...saved }) }))

  it('keeps a saved choice, and stays unset otherwise', () => {
    expect(load({ lectureVoice: false }).lectureVoice).toBe(false)
    expect(load({ lectureVoice: true }).lectureVoice).toBe(true)
    expect('lectureVoice' in load({})).toBe(false)
    expect('lectureVoice' in load({ lectureVoice: 'yes' })).toBe(false)
  })
})

describe('isSessionSize', () => {
  it('only accepts the available options', () => {
    expect(isSessionSize(5)).toBe(true)
    expect(isSessionSize(7)).toBe(false)
    expect(isSessionSize('10')).toBe(false)
  })
})

describe('meaning language', () => {
  it('defaults to Vietnamese only when the first browser language is Vietnamese', () => {
    expect(defaultMeaningLanguage(['vi-VN', 'en'])).toBe('vi')
    expect(defaultMeaningLanguage(['en-US', 'vi'])).toBe('en')
    expect(defaultMeaningLanguage([])).toBe('en')
  })

  it('takes the browser language when nothing valid is saved', () => {
    expect(loadSettings(memoryStorage(), ['vi']).meaningLanguage).toBe('vi')
    const saved = (value: string) => memoryStorage({ 'hanzivocab.settings': JSON.stringify({ version: 1, meaningLanguage: value }) })
    expect(loadSettings(saved('en'), ['vi']).meaningLanguage).toBe('en')
    expect(loadSettings(saved('fr'), ['vi']).meaningLanguage).toBe('vi')
  })

  it('reads the browser language when navigator.languages is missing', () => {
    vi.stubGlobal('navigator', { language: 'vi-VN' })
    try {
      expect(loadSettings(memoryStorage()).meaningLanguage).toBe('vi')
    } finally {
      vi.unstubAllGlobals()
    }
  })
})

describe('uiLanguage', () => {
  const saved = (value: string) => memoryStorage({ 'hanzivocab.settings': JSON.stringify({ version: 1, uiLanguage: value }) })

  it('defaults to the browser language, and a saved choice wins', () => {
    expect(loadSettings(memoryStorage(), ['vi-VN']).uiLanguage).toBe('vi')
    expect(loadSettings(memoryStorage(), ['en']).uiLanguage).toBe('en')
    expect(loadSettings(saved('en'), ['vi']).uiLanguage).toBe('en')
    expect(loadSettings(saved('fr'), ['vi']).uiLanguage).toBe('vi')
  })

  it('keeps a known language being studied, and drops an unknown one', () => {
    const storage = memoryStorage()
    saveSettings({ ...DEFAULT_SETTINGS, studyLanguage: 'ko' }, storage)
    expect(loadSettings(storage).studyLanguage).toBe('ko')
    saveSettings({ ...DEFAULT_SETTINGS, studyLanguage: 'ja' as never }, storage)
    expect('studyLanguage' in loadSettings(storage)).toBe(false)
  })
})

describe('voiceSource', () => {
  const load = (saved: object) => loadSettings(memoryStorage({ 'hanzivocab.settings': JSON.stringify({ version: 1, ...saved }) }))
  it('keeps the browser voice when chosen, and is unset otherwise (the cloud voice)', () => {
    expect(load({ voiceSource: 'device' }).voiceSource).toBe('device')
    expect(load({ voiceSource: 'cloud' }).voiceSource).toBe('cloud')
    expect('voiceSource' in load({})).toBe(false)
    expect('voiceSource' in load({ voiceSource: 'robot' })).toBe(false)
  })
})
