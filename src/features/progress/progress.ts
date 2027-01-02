import { toDateKey } from '../../lib/dates.ts'
import type { HskLevel } from '../dictionary/types.ts'
import type { StudyItemId } from '../dictionary/studyItem.ts'
import { isReviewDue, MAX_MASTERY_LEVEL, recallChance, scheduleFirstReview, scheduleKnownItem, scheduleNextReview, type ReviewSchedule } from '../srs/srs.ts'
import { itemLanguage } from '../../languages/koreanWords.ts'
import type { LanguageCode } from '../../languages/types.ts'
import { nextLevel } from '../hangul/letterLevels.ts'
import { restoreMistakes } from './mistakes.ts'
import { nextSkillStats, type RecognitionSkill, type SkillResults } from './skills.ts'
import type { DailyActivity, ItemProgress, ProgressData } from './types.ts'

/**
 * Level from which an item counts as mastered: its next review is 14 or
 * more days away.
 */
export const MASTERED_LEVEL = 4

export type ItemStatus = 'new' | 'learning' | 'mastered'

/** The state shown to the user: like ItemStatus, plus `excluded` for a new item the user chose not to learn. */
export type DisplayStatus = ItemStatus | 'excluded'

export function createEmptyProgress(): ProgressData {
  return { items: {}, writing: {}, writingTaught: {}, activity: {}, excluded: {}, mistakes: {} }
}

/**
 * Everything deleted, at the user's request. Its date always comes after the
 * previous deletion's, even if that one was made on a device whose clock was
 * ahead: the latest date is the one that counts in a sync.
 */
export function resetProgress(now: Date, previous?: ProgressData): ProgressData {
  const after = previous?.resetAt === undefined ? 0 : Date.parse(previous.resetAt) + 1
  return { ...createEmptyProgress(), resetAt: new Date(Math.max(now.getTime(), after)).toISOString() }
}

/**
 * Records an answer: updates the item's counters, schedules its next review
 * and adds the answer to the day's activity. With `skills`, the answer also
 * counts for each skill it tested (see skills.ts). Returns a new object without
 * modifying the previous one (so React detects the change).
 */
export function recordAnswer(
  progress: ProgressData,
  itemId: StudyItemId,
  correct: boolean,
  now: Date,
  skills?: SkillResults,
): ProgressData {
  const previous = progress.items[itemId]
  const activity = addToActivity(progress.activity, correct, now, itemLanguage(itemId))
  return {
    ...progress,
    items: { ...progress.items, [itemId]: answeredRecord(previous, itemId, correct, now, skills) },
    activity: previous ? addRecall(activity, previous, correct, now) : activity,
  }
}

/** An answer about no item (a question of a lesson or a lecture): only the day's activity, so the goal and the streak. */
export function recordStudy(progress: ProgressData, correct: boolean, now: Date, language: LanguageCode = 'zh'): ProgressData {
  return { ...progress, activity: addToActivity(progress.activity, correct, now, language) }
}

/**
 * Like recordAnswer, for a writing exercise: it updates the item's writing
 * record (see ProgressData.writing) and leaves recognition as it was. It
 * counts for the day's activity and the streak like any other answer.
 * A pass on an in-session `retry` keeps `lastWrong`: the session re-asks a
 * missed word until it is right, which would otherwise empty the list.
 */
export function recordWritingAnswer(progress: ProgressData, itemId: StudyItemId, correct: boolean, now: Date, retry = false): ProgressData {
  const previous = progress.writing[itemId]
  const lastWrong = !correct || (retry && previous?.lastWrong === true)
  return {
    ...progress,
    writing: { ...progress.writing, [itemId]: { ...answeredRecord(previous, itemId, correct, now), ...(lastWrong && { lastWrong: true as const }) } },
    activity: addToActivity(progress.activity, correct, now, itemLanguage(itemId)),
  }
}

/**
 * Marks characters as taught for writing (traced and written with hints).
 * Characters already marked keep their first date.
 */
export function markCharactersTaught(progress: ProgressData, characters: readonly string[], now: Date): ProgressData {
  const writingTaught = { ...progress.writingTaught }
  for (const character of characters) writingTaught[character] ??= now.toISOString()
  return { ...progress, writingTaught }
}

/** The record after an answer. Without the `basic` or `fromLevel` flags: answered items are the user's own progress. */
function answeredRecord(
  previous: ItemProgress | undefined,
  itemId: StudyItemId,
  correct: boolean,
  now: Date,
  skillResults: SkillResults = {},
): ItemProgress {
  let skills = previous?.skills
  for (const [skill, skillCorrect] of Object.entries(skillResults) as [RecognitionSkill, boolean][]) {
    skills = { ...skills, [skill]: nextSkillStats(skills?.[skill], skillCorrect) }
  }
  return {
    itemId,
    timesSeen: (previous?.timesSeen ?? 0) + 1,
    timesCorrect: (previous?.timesCorrect ?? 0) + (correct ? 1 : 0),
    timesWrong: (previous?.timesWrong ?? 0) + (correct ? 0 : 1),
    lastReviewedAt: now.toISOString(),
    ...scheduleNextReview(previous, correct, now),
    ...(skills && { skills }),
  }
}

const plusAnswer = ({ answers, correct }: { answers: number; correct: number }, right: boolean) => ({ answers: answers + 1, correct: correct + (right ? 1 : 0) })

/** Answers about letters of the alphabet: only how well each is known (the day is counted by recordStudy). */
export function recordLetters(progress: ProgressData, results: Record<string, boolean>, now: Date): ProgressData {
  const letters = { ...progress.letters }
  for (const [letter, correct] of Object.entries(results)) letters[letter] = { level: nextLevel(letters[letter], correct), at: now.toISOString() }
  return { ...progress, letters }
}

function addToActivity(activity: ProgressData['activity'], correct: boolean, now: Date, language: LanguageCode): ProgressData['activity'] {
  const day = toDateKey(now)
  const none = { answers: 0, correct: 0 }
  const today: DailyActivity = activity[day] ?? none
  const ko = language === 'ko' ? plusAnswer(today.ko ?? none, correct) : today.ko
  return { ...activity, [day]: { ...today, ...plusAnswer(today, correct), ...(ko && { ko }) } }
}

/** Measures the schedule: was a word still remembered when it came back on a later day? */
function addRecall(activity: ProgressData['activity'], previous: ItemProgress, correct: boolean, now: Date): ProgressData['activity'] {
  const day = toDateKey(now)
  if (!previous.memory || toDateKey(new Date(previous.lastReviewedAt)) >= day) return activity
  const { asked, right, expected } = activity[day]!.recall ?? { asked: 0, right: 0, expected: 0 }
  const recall = { asked: asked + 1, right: right + (correct ? 1 : 0), expected: Math.round((expected + recallChance(previous, now)) * 1000) / 1000 }
  return { ...activity, [day]: { ...activity[day]!, recall } }
}

/**
 * Marks an item as learned in a Learn session: creates its spaced repetition
 * record (level 0, first review today). It doesn't count as an answer, so it
 * doesn't change activity or the streak. If the item already had a record,
 * it is left alone.
 */
export function introduceItem(progress: ProgressData, itemId: StudyItemId, now: Date): ProgressData {
  return addItem(progress, itemId, now, scheduleFirstReview(now))
}

/**
 * Like introduceItem, but for an item the user already knows: it goes
 * straight in as mastered and its first review is a long way off (see
 * scheduleKnownItem). It still comes up in Study, but only very occasionally.
 */
export function markItemKnown(progress: ProgressData, itemId: StudyItemId, now: Date): ProgressData {
  return addItem(progress, itemId, now, scheduleKnownItem(now))
}

/** An HSK item with its level, for applying the user's level. */
export interface LeveledItem {
  itemId: StudyItemId
  hskLevel: HskLevel
}

/**
 * How many levels below the user's own vocabulary becomes basic: with HSK 3,
 * HSK 1 no longer needs reviewing.
 */
export const BASIC_LEVEL_GAP = 2

/** Number of days the first reviews are spread over when marking a whole level. */
const LEVEL_SPREAD_DAYS = 30

/**
 * Applies the HSK level the user says they have (`null` if they give none):
 *
 * - Up to their level, items with no record yet go in as mastered (see
 *   markItemKnown), with the first reviews spread over 30 more days.
 * - Items BASIC_LEVEL_GAP or more levels below are basic: mastered and
 *   never reviewed, even if they were already being studied.
 * - When lowering the level, items left above it that were only marked by the
 *   level (`fromLevel`, never answered) become new again. Items that were
 *   basic get back the level and review date they had before.
 *
 * Everything else is left alone. Like the other functions, returns a new object.
 */
export function applyHskLevel(
  progress: ProgressData,
  items: readonly LeveledItem[],
  userLevel: HskLevel | null,
  now: Date,
): ProgressData {
  const updated = { ...progress.items }
  let scheduled = 0
  const knownSchedule = () => scheduleKnownItem(now, scheduled++ % LEVEL_SPREAD_DAYS)

  for (const { itemId, hskLevel } of items) {
    const existing = progress.items[itemId]
    const isBasic = userLevel !== null && hskLevel <= userLevel - BASIC_LEVEL_GAP
    const isKnown = userLevel !== null && hskLevel <= userLevel

    if (isBasic) {
      if (existing?.basic) continue
      const { memory, ...known } = existing ?? { ...newItem(itemId, now), fromLevel: true as const }
      const beforeBasic = existing && { masteryLevel: existing.masteryLevel, nextReviewAt: existing.nextReviewAt, ...(memory && { memory }) }
      updated[itemId] = { ...known, ...(beforeBasic && { beforeBasic }), masteryLevel: MAX_MASTERY_LEVEL, basic: true }
    } else if (!isKnown && existing?.fromLevel) {
      delete updated[itemId]
    } else if (existing?.basic) {
      const { basic: _basic, beforeBasic, ...rest } = existing
      // Records made basic before `beforeBasic` existed have lost their level: mastered, as they show
      updated[itemId] = { ...rest, ...(beforeBasic ?? knownSchedule()) }
    } else if (isKnown && !existing) {
      updated[itemId] = { ...newItem(itemId, now), ...knownSchedule(), fromLevel: true }
    }
  }
  return { ...progress, items: updated }
}

/** What applying a level would change, to tell the user before doing it. */
export function countHskLevelChanges(progress: ProgressData, items: readonly LeveledItem[], userLevel: HskLevel | null, now: Date) {
  const after = applyHskLevel(progress, items, userLevel, now).items
  const counts = { known: 0, basic: 0, basicStudied: 0, again: 0, removed: 0 }
  for (const { itemId } of items) {
    const was = progress.items[itemId]
    const is = after[itemId]
    if (was === is) continue
    if (!is) counts.removed++
    else if (is.basic) {
      counts.basic++
      if (was && !was.fromLevel) counts.basicStudied++
    } else if (was) counts.again++
    else counts.known++
  }
  return counts
}

/** Record with no answers; callers apply their own schedule. */
function newItem(itemId: StudyItemId, now: Date): ItemProgress {
  return { itemId, timesSeen: 0, timesCorrect: 0, timesWrong: 0, lastReviewedAt: now.toISOString(), ...scheduleKnownItem(now) }
}

function addItem(progress: ProgressData, itemId: StudyItemId, now: Date, schedule: ReviewSchedule): ProgressData {
  if (progress.items[itemId]) return progress
  return { ...progress, items: { ...progress.items, [itemId]: { ...newItem(itemId, now), ...schedule } } }
}

/**
 * Marks an item as one the user doesn't want to learn (`excluded: true`), or
 * undoes it. An excluded item is left out of Learn; it has no SRS record, so
 * it never comes up in Study either.
 */
export function setItemExcluded(progress: ProgressData, itemId: StudyItemId, excluded: boolean, now: Date): ProgressData {
  return { ...progress, excluded: { ...progress.excluded, [itemId]: { excluded, changedAt: now.toISOString() } } }
}

/**
 * Undoes a session step (an answer, or a choice in Learn): puts back, from
 * `before` (the progress taken when the step's exercise was shown), the
 * records of the items it touched and of the lesson question it asked
 * (`question`, its key), plus the activity days and taught characters that
 * changed since. Other items and questions keep their current state.
 *
 * An exclusion that didn't exist before is kept as `excluded: false` instead
 * of deleted, for the same reason as in setItemExcluded: a sync must know
 * the newer choice.
 */
export function restoreProgress(
  current: ProgressData,
  before: ProgressData,
  itemIds: readonly StudyItemId[],
  now: Date,
  question?: string,
): ProgressData {
  const items = { ...current.items }
  const writing = { ...current.writing }
  const excluded = { ...current.excluded }
  for (const itemId of itemIds) {
    if (before.items[itemId]) items[itemId] = before.items[itemId]
    else delete items[itemId]
    if (before.writing[itemId]) writing[itemId] = before.writing[itemId]
    else delete writing[itemId]
    if (current.excluded[itemId] !== before.excluded[itemId]) {
      excluded[itemId] = before.excluded[itemId] ?? { excluded: false, changedAt: now.toISOString() }
    }
  }
  return {
    ...current,
    items,
    writing,
    excluded,
    activity: restoreChangedKeys(current.activity, before.activity),
    writingTaught: restoreChangedKeys(current.writingTaught, before.writingTaught),
    mistakes: question === undefined ? current.mistakes : restoreMistakes(current.mistakes, before.mistakes, question),
  }
}

/** `current` with every key whose value differs from `before` set back to it (or removed). */
function restoreChangedKeys<T>(current: Record<string, T>, before: Record<string, T>): Record<string, T> {
  const restored = { ...current }
  for (const key of Object.keys(current)) {
    if (current[key] === before[key]) continue
    if (key in before) restored[key] = before[key]!
    else delete restored[key]
  }
  return restored
}

export function isExcluded(progress: ProgressData, itemId: StudyItemId): boolean {
  return progress.excluded[itemId]?.excluded === true
}

/**
 * An item is learned if it already has a spaced repetition record: it was
 * marked in Learn or has been answered at least once. This is the same as
 * saying its state is not 'new' (see getItemStatus).
 */
export function isLearned(progress: ProgressData, itemId: StudyItemId): boolean {
  return progress.items[itemId] !== undefined
}

export function getItemStatus(item: ItemProgress | undefined): ItemStatus {
  if (!item) return 'new'
  return item.masteryLevel >= MASTERED_LEVEL ? 'mastered' : 'learning'
}

export function getDisplayStatus(progress: ProgressData, itemId: StudyItemId): DisplayStatus {
  const item = progress.items[itemId]
  return !item && isExcluded(progress, itemId) ? 'excluded' : getItemStatus(item)
}

/** Is this item due for review? New and basic items don't count as due. */
export function isDue(item: ItemProgress | undefined, now: Date): boolean {
  return item !== undefined && !item.basic && isReviewDue(item.nextReviewAt, now)
}
