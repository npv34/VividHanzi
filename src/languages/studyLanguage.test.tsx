import { act } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { CourseContent } from '../features/content/course.ts'
import { loadSettings, saveSettings, DEFAULT_SETTINGS } from '../features/settings/settings.ts'
import { memoryStorage } from '../test/memoryStorage.ts'
import { renderWithProviders } from '../test/renderWithProviders.tsx'
import { useLanguagePack } from './LanguagePackContext.ts'
import { defaultStudyLanguage, useStudyLanguage } from './studyLanguage.ts'

const course = (language?: 'ko'): CourseContent => ({ title: { vi: 'K' }, description: { vi: '' }, level: null, chapters: [], ...(language && { language }) })

describe('defaultStudyLanguage', () => {
  it('is Korean only when every class course is Korean', () => {
    expect(defaultStudyLanguage([])).toBe('zh')
    expect(defaultStudyLanguage([course('ko'), course('ko')])).toBe('ko')
    expect(defaultStudyLanguage([course('ko'), course()])).toBe('zh')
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
