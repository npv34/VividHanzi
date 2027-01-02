import type { RandomFn } from '../../lib/random.ts'
import { itemLanguage } from '../../languages/koreanWords.ts'
import type { LanguageCode } from '../../languages/types.ts'
import type { StudyItem, StudyItemId } from '../dictionary/studyItem.ts'
import type { MeaningResolver } from '../meanings/resolveMeaning.ts'
import { meaningChoiceDefinition } from '../practice/choiceExercises.ts'
import { isDue, isExcluded } from '../progress/progress.ts'
import type { ProgressData } from '../progress/types.ts'
import { recallChance } from '../srs/srs.ts'
import type { LessonStep } from './steps.ts'

const MAX_OLD_WORDS = 3
/** A short part stays about its own words: one old word for every four steps. */
const STEPS_PER_OLD_WORD = 4

/** Words learned before that are due, the ones most likely forgotten first. */
export function pickOldWords(progress: ProgressData, lessonWords: readonly StudyItemId[], language: LanguageCode, now: Date): StudyItemId[] {
  return Object.values(progress.items)
    .filter((item) => item !== undefined)
    .filter(({ itemId, timesSeen }) => timesSeen > 0 && itemLanguage(itemId) === language && !lessonWords.includes(itemId) && !isExcluded(progress, itemId))
    .filter((item) => isDue(item, now))
    .map((item) => ({ id: item.itemId, chance: recallChance(item, now) }))
    .sort((a, b) => a.chance - b.chance)
    .slice(0, MAX_OLD_WORDS)
    .map(({ id }) => id)
}

interface MixDeps {
  pool: readonly StudyItem[]
  random: RandomFn
  meanings: MeaningResolver
}

/** The steps of a lesson with a question on each old word, spread evenly, never between a new word and its exercise. */
export function mixInOldWords(steps: readonly LessonStep[], oldWords: readonly StudyItem[], { pool, random, meanings }: MixDeps): LessonStep[] {
  const near = [...steps.flatMap((step) => (step.kind === 'intro' ? [step.item] : [])), ...oldWords]
  const questions = oldWords.slice(0, Math.floor(steps.length / STEPS_PER_OLD_WORD)).flatMap((item): LessonStep[] => {
    const from = [near, pool].find((items) => meaningChoiceDefinition.canBuild(item, items))
    return from ? [{ kind: 'practice', exercise: meaningChoiceDefinition.build(item, from, random, meanings), section: 'recall' }] : []
  })
  const places = steps.flatMap((_, i) => (i > 0 && steps[i - 1]!.kind !== 'intro' ? [i] : []))
  if (places.length === 0) return [...steps]
  const before = new Map<number, LessonStep[]>()
  questions.forEach((question, n) => {
    const place = places[Math.floor(((n + 1) * places.length) / (questions.length + 1))]!
    before.set(place, [...(before.get(place) ?? []), question])
  })
  return steps.flatMap((step, i) => [...(before.get(i) ?? []), step])
}
