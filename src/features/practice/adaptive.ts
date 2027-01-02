/**
 * Review fitted to the learner (docs/superpowers/specs/2026-12-14-adaptive-review-design.md):
 * exercise types lean towards the skills the learner gets wrong most, and the
 * harder types wait until a word has been answered right. Rules only: no AI.
 */
import { addDays, toDateKey } from '../../lib/dates.ts'
import { activityInLanguage } from '../../languages/practice.ts'
import type { LanguageCode } from '../../languages/types.ts'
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

/** How the latest answers went: nearly all right, as they should, or too many wrong. */
export type LearnerPace = 'ahead' | 'steady' | 'behind'

const PACE_ANSWERS = 20
const PACE_DAYS = 7
const AHEAD_ABOVE = 0.9
const BEHIND_BELOW = 0.7

/** From the latest days with at least 20 answers between them; steady when a week has fewer. */
export function learnerPace(progress: ProgressData, language: LanguageCode, now: Date): LearnerPace {
  const activity = activityInLanguage(progress.activity, language)
  let answers = 0
  let correct = 0
  for (let ago = 0; ago < PACE_DAYS && answers < PACE_ANSWERS; ago++) {
    const day = activity[toDateKey(addDays(now, -ago))]
    answers += day?.answers ?? 0
    correct += day?.correct ?? 0
  }
  if (answers < PACE_ANSWERS) return 'steady'
  const share = correct / answers
  return share > AHEAD_ABOVE ? 'ahead' : share < BEHIND_BELOW ? 'behind' : 'steady'
}

/** Ahead, the harder types open one right answer sooner (but never before the first); behind, two later. */
export function allowedByDifficulty(type: ExerciseType, timesCorrect: number, pace: LearnerPace = 'steady'): boolean {
  const needed = RIGHT_ANSWERS_NEEDED[type]
  if (needed === undefined) return true
  return timesCorrect >= (pace === 'ahead' ? Math.max(1, needed - 1) : pace === 'behind' ? needed + 2 : needed)
}

/** How much more or less often the harder types come up. */
export function paceFactor(type: ExerciseType, pace: LearnerPace): number {
  if (RIGHT_ANSWERS_NEEDED[type] === undefined || pace === 'steady') return 1
  return pace === 'ahead' ? 2 : 0.5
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
