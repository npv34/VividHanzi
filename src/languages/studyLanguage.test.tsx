import { act } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { CourseContent } from '../features/content/course.ts'
import { loadSettings, saveSettings, DEFAULT_SETTINGS } from '../features/settings/settings.ts'
import { createEmptyProgress, recordAnswer } from '../features/progress/progress.ts'
import { memoryStorage } from '../test/memoryStorage.ts'
import { renderWithProviders } from '../test/renderWithProviders.tsx'
import { useLanguagePack } from './LanguagePackContext.ts'
import { classLanguage, languageOfProgress, useStudyLanguage } from './studyLanguage.ts'

const course = (language?: 'ko'): CourseContent => ({ title: { vi: 'K' }, description: { vi: '' }, level: null, chapters: [], ...(language && { language }) })

describe('classLanguage', () => {
  it('is the one language of every class course, if there is one', () => {
    expect(classLanguage([])).toBeNull()
    expect(classLanguage([course('ko'), course('ko')])).toBe('ko')
    expect(classLanguage([course('ko'), course()])).toBeNull()
  })
})

describe('languageOfProgress', () => {
  const at = (day: number) => new Date(2026, 11, day)
  const courses = [{ slug: 'hsk1', course: course() }, { slug: 'han1', course: course('ko') }]
  it('is the language studied last, by words or by lessons', () => {
    const none = createEmptyProgress()
    expect(languageOfProgress(none, {}, courses)).toBeNull()
    const both = recordAnswer(recordAnswer(none, 'word:사과', true, at(1)), 'word:你好', true, at(2))
    expect(languageOfProgress(both, {}, courses)).toBe('zh')
    expect(languageOfProgress(both, { han1: { lessons: { l: { status: 'done', score: 1, at: at(3).toISOString() } } } }, courses)).toBe('ko')
    expect(languageOfProgress(none, { han1: { lessons: {} } }, courses)).toBe('ko')
    expect(languageOfProgress(none, { gone: { lessons: {} } }, courses)).toBeNull()
  })
})

describe('StudyLanguageProvider', () => {
  function Probe({ onReady }: { onReady: (v: { code: string; set: (c: 'zh' | 'ko') => void }) => void }) {
    const pack = useLanguagePack()
    const study = useStudyLanguage()
    onReady({ code: pack.code, set: study.set })
    return null
  }

  it('gives the saved language to the whole app, and saves a change', () => {
    const storage = memoryStorage()
    saveSettings({ ...DEFAULT_SETTINGS, studyLanguage: 'ko' }, storage)
    let seen: { code: string; set: (c: 'zh' | 'ko') => void } = { code: '', set: () => {} }
    renderWithProviders(<Probe onReady={(v) => (seen = v)} />, { storage })
    expect(seen.code).toBe('ko')
    act(() => seen.set('zh'))
    expect(seen.code).toBe('zh')
    expect(loadSettings(storage).studyLanguage).toBe('zh')
  })

  it('is Chinese with nothing saved and no class', () => {
    let seen: { code: string; set: (c: 'zh' | 'ko') => void } = { code: '', set: () => {} }
    renderWithProviders(<Probe onReady={(v) => (seen = v)} />)
    expect(seen.code).toBe('zh')
  })
})
