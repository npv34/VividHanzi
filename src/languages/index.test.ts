import { describe, expect, it } from 'vitest'
import { getLanguagePack, isLanguageCode, LANGUAGE_CODES } from './index.ts'

describe('language packs', () => {
  it('lists zh and resolves its pack', () => {
    expect(LANGUAGE_CODES).toEqual(['zh', 'ko'])
    expect(getLanguagePack('zh').code).toBe('zh')
    expect(getLanguagePack('zh').name).toEqual({ vi: 'Tiếng Trung', en: 'Chinese' })
  })
  it('recognises only known codes', () => {
    expect(isLanguageCode('zh')).toBe(true)
    expect(isLanguageCode('ko')).toBe(true)
    expect(isLanguageCode('ja')).toBe(false)
    expect(isLanguageCode(undefined)).toBe(false)
  })
  it('keeps the Chinese exercise types in their old order', () => {
    expect(getLanguagePack('zh').exerciseTypes).toEqual(['flashcard', 'meaning-choice', 'hanzi-choice', 'pinyin-choice', 'tone-choice', 'match-pinyin', 'match-meaning', 'writing'])
  })
  it('gives Chinese every feature', () => {
    for (const f of ['dictionary', 'todaysWord', 'writing', 'readings', 'topicSets', 'grammar', 'pronunciation', 'hskStats'] as const) {
      expect(getLanguagePack('zh').features.has(f)).toBe(true)
    }
  })
  it('checks Chinese words by their pinyin', () => {
    const { wordProblem } = getLanguagePack('zh')
    expect(wordProblem({ text: '你好', pinyin: 'nǐ hǎo' })).toBeNull()
    expect(wordProblem({ text: '你好' })).toBe('"你好" thiếu pinyin')
    expect(wordProblem({ text: '你好', pinyin: 'nǐ' })).toBe('"你好" có 2 chữ Hán nhưng pinyin có 1 âm tiết')
  })

  it('gives Korean no Chinese-only feature and its own exercise types', () => {
    expect(getLanguagePack('ko').name).toEqual({ vi: 'Tiếng Hàn', en: 'Korean' })
    expect([...getLanguagePack('ko').features]).toEqual(['writing', 'hangul'])
    expect(getLanguagePack('ko').exerciseTypes).toEqual(['flashcard', 'meaning-choice', 'hanzi-choice', 'match-meaning', 'writing'])
  })
  it('accepts Hangul, Latin and digits in Korean, refuses Chinese characters', () => {
    const { wordProblem } = getLanguagePack('ko')
    expect(wordProblem({ text: '사과를' })).toBeNull()
    expect(wordProblem({ text: 'KTX를' })).toBeNull()
    expect(wordProblem({ text: '3시' })).toBeNull()
    expect(wordProblem({ text: '學校' })).toBe('"學校" có chữ Hán; khoá tiếng Hàn viết bằng Hangul')
  })
})
