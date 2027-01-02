import { isRecord, readJson, writeJson, type KeyValueStorage } from '../../lib/storage.ts'
import { isMistake, parseQuestionKey } from './mistakes.ts'
import { createEmptyProgress } from './progress.ts'
import type { DailyActivity, ExcludedItem, ItemProgress, LetterProgress, Mistakes, ProgressData } from './types.ts'

export const PROGRESS_STORAGE_KEY = 'hanzivocab.progress'

/**
 * Version of the saved format. If the shape of the data ever changes, bump
 * this number and add the conversion from the previous version here.
 */
const CURRENT_VERSION = 1

type SavedProgress = ProgressData & { version: typeof CURRENT_VERSION }

export function saveProgress(progress: ProgressData, storage?: KeyValueStorage): boolean {
  const saved: SavedProgress = { version: CURRENT_VERSION, ...progress }
  return writeJson(PROGRESS_STORAGE_KEY, saved, storage)
}

/**
 * Loads saved progress. If there is nothing, or what is saved doesn't have
 * the expected format, it starts from scratch instead of breaking the app.
 * Individual bad entries are discarded and the rest is kept.
 */
export function loadProgress(storage?: KeyValueStorage): ProgressData {
  const saved = readJson(PROGRESS_STORAGE_KEY, storage)
  if (!isRecord(saved) || saved.version !== CURRENT_VERSION) return createEmptyProgress()
  if (!isRecord(saved.items) || !isRecord(saved.activity)) return createEmptyProgress()

  return {
    items: withValidMemory(keepValid(saved.items, isItemProgress)),
    // Writing progress came later: data saved before it has none, and that's fine
    writing: isRecord(saved.writing) ? withValidMemory(withValidLastWrong(keepValid(saved.writing, isItemProgress))) : {},
    // Same for the characters taught for writing
    writingTaught: isRecord(saved.writingTaught) ? keepValid(saved.writingTaught, isString) : {},
    activity: keepValid(saved.activity, isDailyActivity),
    // Same for the items the user chose not to learn
    excluded: isRecord(saved.excluded) ? keepValid(saved.excluded, isExcludedItem) : {},
    // Same for the questions answered wrong
    mistakes: isRecord(saved.mistakes) ? withValidKeys(keepValid(saved.mistakes, isMistake)) : {},
    ...(isRecord(saved.letters) && { letters: keepValid(saved.letters, isLetter) }),
    ...(isString(saved.resetAt) && !Number.isNaN(Date.parse(saved.resetAt)) && { resetAt: new Date(saved.resetAt).toISOString() }),
  }
}

/** Copy of the object with only the values that pass the check. */
function keepValid<T>(record: Record<string, unknown>, isValid: (value: unknown) => value is T): Record<string, T> {
  const result: Record<string, T> = {}
  for (const [key, value] of Object.entries(record)) {
    if (isValid(value)) result[key] = value
  }
  return result
}

const withValidKeys = (mistakes: Mistakes): Mistakes => Object.fromEntries(Object.entries(mistakes).filter(([key]) => parseQuestionKey(key) !== null))

/** Drops a `lastWrong` that is not `true`, keeping the record. */
function withValidLastWrong(records: Record<string, ItemProgress>): Record<string, ItemProgress> {
  for (const record of Object.values(records)) {
    if ('lastWrong' in record && record.lastWrong !== true) delete record.lastWrong
  }
  return records
}

/** Drops a memory that can't be used, keeping the record: it starts again from its level (see srs.ts). */
function withValidMemory(records: Record<string, ItemProgress>): Record<string, ItemProgress> {
  for (const record of Object.values(records)) {
    for (const holder of [record, record.beforeBasic]) if (holder && 'memory' in holder && !isMemory(holder.memory)) delete holder.memory
  }
  return records
}

function isMemory(value: unknown): boolean {
  return isRecord(value) && typeof value.s === 'number' && value.s > 0 && typeof value.d === 'number' && value.d >= 1 && value.d <= 10
}

function isItemProgress(value: unknown): value is ItemProgress {
  return (
    isRecord(value) &&
    typeof value.itemId === 'string' &&
    ['timesSeen', 'timesCorrect', 'timesWrong', 'masteryLevel'].every((key) => typeof value[key] === 'number') &&
    typeof value.lastReviewedAt === 'string' &&
    typeof value.nextReviewAt === 'string' &&
    (value.skills === undefined || isSkills(value.skills)) &&
    (value.beforeBasic === undefined ||
      (isRecord(value.beforeBasic) && typeof value.beforeBasic.masteryLevel === 'number' && typeof value.beforeBasic.nextReviewAt === 'string'))
  )
}

function isLetter(value: unknown): value is LetterProgress {
  return isRecord(value) && typeof value.level === 'number' && typeof value.at === 'string'
}

function isString(value: unknown): value is string {
  return typeof value === 'string'
}

function isDailyActivity(value: unknown): value is DailyActivity {
  const isCount = (count: unknown) => isRecord(count) && typeof count.answers === 'number' && typeof count.correct === 'number'
  return isRecord(value) && isCount(value) && (value.ko === undefined || isCount(value.ko)) && (value.recall === undefined || isRecall(value.recall))
}

function isRecall(value: unknown): boolean {
  return isRecord(value) && ['asked', 'right', 'expected'].every((key) => typeof value[key] === 'number')
}

function isExcludedItem(value: unknown): value is ExcludedItem {
  return isRecord(value) && typeof value.excluded === 'boolean' && typeof value.changedAt === 'string'
}

function isSkills(value: unknown): boolean {
  return (
    isRecord(value) &&
    Object.values(value).every(
      (stats) => isRecord(stats) && ['correct', 'wrong', 'streak'].every((key) => typeof stats[key] === 'number'),
    )
  )
}
