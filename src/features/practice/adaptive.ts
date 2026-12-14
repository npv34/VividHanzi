/**
 * Review fitted to the learner (docs/superpowers/specs/2026-12-14-adaptive-review-design.md):
 * exercise types lean towards the skills the learner gets wrong most, and the
 * harder types wait until a word has been answered right. Rules only: no AI.
 */
import { EXERCISE_SKILLS, summarizeSkills, type RecognitionSkill } from '../progress/skills.ts'
import type { ProgressData } from '../progress/types.ts'
import type { ExerciseType } from './types.ts'

/** Fewer answers than this in a skill say nothing about it. */
export const MIN_SKILL_ANSWERS = 20
/** A skill right 55% of the time weighs 1 + 2 × 0.45 = 1.9. */
export const WEAKNESS_BOOST = 2
/** Home names a focus skill only below this accuracy. */
export const FOCUS_BELOW = 0.8

const RECOGNITION: readonly RecognitionSkill[] = ['meaning', 'pinyin', 'tones']

/** How much more each recognition skill should come up, from the learner's accuracy in it. */
export function skillFactors(progress: ProgressData): Record<RecognitionSkill, number> {
  const factors = { meaning: 1, pinyin: 1, tones: 1 }
  for (const { skill, answers, accuracy } of summarizeSkills(progress)) {
    if (skill !== 'writing' && answers >= MIN_SKILL_ANSWERS && accuracy !== undefined) factors[skill] = 1 + WEAKNESS_BOOST * (1 - accuracy)
  }
  return factors
}

/** Right answers a word needs before each type is asked; times right never goes down, unlike the mastery level. */
const RIGHT_ANSWERS_NEEDED: Partial<Record<ExerciseType, number>> = {
  'hanzi-choice': 1,
  'pinyin-choice': 1,
  'match-pinyin': 1,
  'tone-choice': 2,
}

export function allowedByDifficulty(type: ExerciseType, timesCorrect: number): boolean {
  return timesCorrect >= (RIGHT_ANSWERS_NEEDED[type] ?? 0)
}

/** The weakest recognition skill to name on Home, among those with an exercise type turned on. */
export function focusSkill(progress: ProgressData, enabledTypes: readonly ExerciseType[]): { skill: RecognitionSkill; accuracy: number } | undefined {
  let focus: { skill: RecognitionSkill; accuracy: number } | undefined
  for (const { skill, answers, accuracy } of summarizeSkills(progress)) {
    if (!RECOGNITION.includes(skill as RecognitionSkill) || accuracy === undefined) continue
    if (answers < MIN_SKILL_ANSWERS || accuracy >= FOCUS_BELOW) continue
    if (!enabledTypes.some((type) => EXERCISE_SKILLS[type] === skill)) continue
    if (!focus || accuracy < focus.accuracy) focus = { skill: skill as RecognitionSkill, accuracy }
  }
  return focus
}
