import { describe, expect, it } from 'vitest'
import type { StudyItemId } from '../dictionary/studyItem.ts'
import { createEmptyProgress, recordAnswer } from '../progress/progress.ts'
import type { RecognitionSkill } from '../progress/skills.ts'
import type { ProgressData } from '../progress/types.ts'
import { allowedByDifficulty, focusSkill, skillFactors } from './adaptive.ts'
import { EXERCISE_TYPES } from './exerciseDefinitions.ts'

/** `correct` right and `wrong` wrong answers in one skill, on one item. */
function answered(progress: ProgressData, skill: RecognitionSkill, correct: number, wrong: number, itemId: StudyItemId = 'word:你好'): ProgressData {
  let next = progress
  for (let i = 0; i < correct + wrong; i++) next = recordAnswer(next, itemId, i < correct, new Date(), { [skill]: i < correct })
  return next
}

describe('skillFactors', () => {
  it('is neutral below 20 answers, whatever the accuracy', () => {
    expect(skillFactors(answered(createEmptyProgress(), 'tones', 0, 19)).tones).toBe(1)
  })
  it('weighs a skill right 55% of 20 answers at 1.9', () => {
    expect(skillFactors(answered(createEmptyProgress(), 'tones', 11, 9)).tones).toBeCloseTo(1.9)
  })
  it('keeps 1 for a perfect skill and for one never answered', () => {
    const factors = skillFactors(answered(createEmptyProgress(), 'pinyin', 20, 0))
    expect(factors.pinyin).toBe(1)
    expect(factors.meaning).toBe(1)
  })
})

describe('allowedByDifficulty', () => {
  it('asks tones only once a word was answered right twice', () => {
    expect(allowedByDifficulty('tone-choice', 0)).toBe(false)
    expect(allowedByDifficulty('tone-choice', 1)).toBe(false)
    expect(allowedByDifficulty('tone-choice', 2)).toBe(true)
  })
  it('asks hanzi, pinyin and pinyin matching from the first right answer', () => {
    for (const type of ['hanzi-choice', 'pinyin-choice', 'match-pinyin'] as const) {
      expect(allowedByDifficulty(type, 0)).toBe(false)
      expect(allowedByDifficulty(type, 1)).toBe(true)
    }
  })
  it('always allows the easy types', () => {
    for (const type of ['flashcard', 'meaning-choice', 'match-meaning'] as const) expect(allowedByDifficulty(type, 0)).toBe(true)
  })
})

describe('focusSkill', () => {
  const weak = answered(answered(createEmptyProgress(), 'pinyin', 14, 6), 'tones', 11, 9)
  it('names the weakest skill under 80% with enough answers', () => {
    expect(focusSkill(weak, EXERCISE_TYPES)).toEqual({ skill: 'tones', accuracy: 0.55 })
  })
  it('skips a skill whose exercise types are all turned off', () => {
    expect(focusSkill(weak, EXERCISE_TYPES.filter((type) => type !== 'tone-choice'))).toEqual({ skill: 'pinyin', accuracy: 0.7 })
  })
  it('has no focus when every skill is at 80% or more', () => {
    expect(focusSkill(answered(createEmptyProgress(), 'tones', 16, 4), EXERCISE_TYPES)).toBeUndefined()
  })
  it('has no focus with fewer than 20 answers', () => {
    expect(focusSkill(answered(createEmptyProgress(), 'tones', 0, 19), EXERCISE_TYPES)).toBeUndefined()
  })
})
