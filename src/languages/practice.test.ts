import { describe, expect, it } from 'vitest'
import { questionKey } from '../features/progress/mistakes.ts'
import { createEmptyProgress, recordAnswer } from '../features/progress/progress.ts'
import { getLanguagePack } from './index.ts'
import { activityInLanguage, exerciseTypesFor, progressInLanguage } from './practice.ts'

const now = new Date(2026, 11, 20)
const mistake = { wrong: 1, wrongAt: now.toISOString(), changedAt: now.toISOString() }

describe('progressInLanguage', () => {
  const both = {
    ...recordAnswer(recordAnswer(createEmptyProgress(), 'word:你好', false, now), 'word:사과', false, now),
    mistakes: {
      [questionKey({ kind: 'blank', text: '你好' })]: mistake,
      [questionKey({ kind: 'blank', text: '사과를' })]: mistake,
      [questionKey({ kind: 'comprehension', text: 'Hỏi', course: 'han1', lesson: 'k1' })]: mistake,
    },
  }

  it('keeps the words and the course-less mistakes of one language, and every course question', () => {
    const ko = progressInLanguage(both, 'ko')
    expect(Object.keys(ko.items)).toEqual(['word:사과'])
    expect(Object.keys(ko.mistakes).map((k) => JSON.parse(k)[1])).toEqual(['사과를', 'Hỏi'])
    expect(Object.keys(progressInLanguage(both, 'zh').items)).toEqual(['word:你好'])
  })

  it('leaves the activity (the streak) whole', () => {
    expect(progressInLanguage(both, 'ko').activity).toBe(both.activity)
  })
})

describe('exerciseTypesFor', () => {
  it('keeps the chosen types the language offers, else all of its own', () => {
    expect(exerciseTypesFor(getLanguagePack('ko'), ['meaning-choice', 'tone-choice'])).toEqual(['meaning-choice'])
    expect(exerciseTypesFor(getLanguagePack('ko'), ['tone-choice', 'writing'])).toEqual(['writing'])
    expect(exerciseTypesFor(getLanguagePack('ko'), ['tone-choice', 'pinyin-choice'])).toEqual(['flashcard', 'meaning-choice', 'hanzi-choice', 'match-meaning', 'writing'])
    expect(exerciseTypesFor(getLanguagePack('zh'), ['tone-choice', 'writing'])).toEqual(['tone-choice', 'writing'])
  })
})

describe('activityInLanguage', () => {
  it('splits each day, and leaves out the days without the language', () => {
    const activity = { '2026-12-19': { answers: 4, correct: 4 }, '2026-12-20': { answers: 10, correct: 6, ko: { answers: 3, correct: 1 } }, '2026-12-21': { answers: 2, correct: 2, ko: { answers: 2, correct: 2 } } }
    expect(activityInLanguage(activity, 'zh')).toEqual({ '2026-12-19': { answers: 4, correct: 4 }, '2026-12-20': { answers: 7, correct: 5 } })
    expect(activityInLanguage(activity, 'ko')).toEqual({ '2026-12-20': { answers: 3, correct: 1 }, '2026-12-21': { answers: 2, correct: 2 } })
  })
})
