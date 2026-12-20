import { describe, expect, it } from 'vitest'
import { getLanguagePack, isLanguageCode, LANGUAGE_CODES } from './index.ts'

describe('language packs', () => {
  it('lists zh and resolves its pack', () => {
    expect(LANGUAGE_CODES).toEqual(['zh'])
    expect(getLanguagePack('zh').code).toBe('zh')
    expect(getLanguagePack('zh').name).toEqual({ vi: 'Tiếng Trung', en: 'Chinese' })
  })
  it('recognises only known codes', () => {
    expect(isLanguageCode('zh')).toBe(true)
    expect(isLanguageCode('ko')).toBe(false)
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
})
