import type { StudyItemId } from '../dictionary/studyItem.ts'
import { isDue, isExcluded } from '../progress/progress.ts'
import { getDifficultItems } from '../progress/stats.ts'
import type { ProgressData } from '../progress/types.ts'
import { DEFAULT_SESSION_SIZE } from './session.ts'

/**
 * Items for Home's daily quick review: learned ones only, never new. Due first
 * (earliest first), then the ones the learner keeps missing, then the soonest
 * upcoming; basic items (known from the HSK level) last.
 */
export function selectQuickReview(progress: ProgressData, now: Date, size = DEFAULT_SESSION_SIZE): StudyItemId[] {
  const learned = (Object.keys(progress.items) as StudyItemId[]).filter((id) => !isExcluded(progress, id))
  const recordOf = (id: StudyItemId) => progress.items[id]!
  // ISO dates in UTC sort correctly as text
  const byNextReview = (a: StudyItemId, b: StudyItemId) => recordOf(a).nextReviewAt.localeCompare(recordOf(b).nextReviewAt)
  const isBasic = (id: StudyItemId) => Number(recordOf(id).basic === true)

  const due = learned.filter((id) => isDue(recordOf(id), now)).sort(byNextReview)
  const difficult = getDifficultItems(progress)
    .map((item) => item.itemId)
    .filter((id) => learned.includes(id))
  const rest = learned.toSorted((a, b) => isBasic(a) - isBasic(b) || byNextReview(a, b))

  return [...new Set([...due, ...difficult, ...rest])].slice(0, size)
}
