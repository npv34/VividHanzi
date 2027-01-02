import { describe, expect, it } from 'vitest'
import type { StudyItemId } from '../dictionary/studyItem.ts'
import { createEmptyProgress, recordAnswer } from '../progress/progress.ts'
import type { RecognitionSkill } from '../progress/skills.ts'
import type { ProgressData } from '../progress/types.ts'
import { allowedByDifficulty, focusSkill, learnerPace, paceFactor, skillFactors } from './adaptive.ts'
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

describe('learnerPace', () => {
  const now = new Date(2026, 8, 28, 18)
  const pace = (activity: ProgressData['activity']) => learnerPace({ ...createEmptyProgress(), activity }, 'zh', now)

  it('follows the latest answers: ahead over 90% right, behind under 70%', () => {
    expect(pace({ '2026-09-28': { answers: 20, correct: 19 } })).toBe('ahead')
    expect(pace({ '2026-09-28': { answers: 20, correct: 16 } })).toBe('steady')
    expect(pace({ '2026-09-28': { answers: 20, correct: 13 } })).toBe('behind')
  })
  it('goes back day by day until there are 20 answers, for a week at most', () => {
    expect(pace({ '2026-09-28': { answers: 10, correct: 10 }, '2026-09-26': { answers: 10, correct: 2 } })).toBe('behind')
    expect(pace({ '2026-09-28': { answers: 20, correct: 20 }, '2026-09-26': { answers: 90, correct: 2 } })).toBe('ahead')
    expect(pace({ '2026-09-28': { answers: 10, correct: 10 }, '2026-09-20': { answers: 90, correct: 2 } })).toBe('steady')
  })
  it('looks at the answers in the language asked', () => {
    expect(pace({ '2026-09-28': { answers: 40, correct: 20, ko: { answers: 20, correct: 0 } } })).toBe('ahead')
  })
  it('opens the harder types sooner or later, never before a first right answer, and weighs them', () => {
    expect(allowedByDifficulty('tone-choice', 1, 'ahead')).toBe(true)
    expect(allowedByDifficulty('hanzi-choice', 0, 'ahead')).toBe(false)
    expect(allowedByDifficulty('hanzi-choice', 2, 'behind')).toBe(false)
    expect(allowedByDifficulty('hanzi-choice', 3, 'behind')).toBe(true)
    expect(allowedByDifficulty('meaning-choice', 0, 'behind')).toBe(true)
    expect(paceFactor('tone-choice', 'ahead')).toBe(2)
    expect(paceFactor('tone-choice', 'behind')).toBe(0.5)
    expect(paceFactor('tone-choice', 'steady')).toBe(1)
    expect(paceFactor('meaning-choice', 'ahead')).toBe(1)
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
