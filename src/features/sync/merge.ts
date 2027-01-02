/**
 * How data from two devices is combined when both changed since the last
 * sync. Pure functions: they don't read or save anything.
 *
 * The general rule is to lose nothing: each item keeps its most recent
 * version, and anything that exists on only one side is kept.
 */
import { addDays, toDateKey } from '../../lib/dates.ts'
import type { CustomSet } from '../customSets/types.ts'
import type { MyStudies } from '../myStudies/myStudies.ts'
import { mergeMistakes } from '../progress/mistakes.ts'
import type { DailyActivity, ExcludedItem, ItemProgress, ProgressData } from '../progress/types.ts'

export function mergeProgress(localSide: ProgressData, remoteSide: ProgressData): ProgressData {
  const resetAt = [localSide.resetAt, remoteSide.resetAt].filter((date) => date !== undefined).toSorted().at(-1)
  const local = withoutDeleted(localSide, resetAt)
  const remote = withoutDeleted(remoteSide, resetAt)
  const items = mergeRecords(local.items, remote.items)
  const writing = mergeRecords(local.writing, remote.writing)

  // They can't be added up: if a day was partly synced already, answers would
  // be counted twice. Keep the record with more answers.
  const activity: Record<string, DailyActivity> = { ...remote.activity }
  for (const [day, value] of Object.entries(local.activity)) {
    const other = activity[day]
    if (!other || value.answers >= other.answers) activity[day] = value
  }
  // Excluding a word and undoing it: the most recent choice wins
  const excluded: ProgressData['excluded'] = { ...remote.excluded }
  for (const [id, value] of Object.entries(local.excluded) as [keyof ProgressData['excluded'], ExcludedItem][]) {
    const other = excluded[id]
    if (!other || value.changedAt >= other.changedAt) excluded[id] = value
  }
  // A character taught on either device is taught: keep the earliest date
  const writingTaught = { ...remote.writingTaught }
  for (const [character, date] of Object.entries(local.writingTaught)) {
    const other = writingTaught[character]
    if (!other || date < other) writingTaught[character] = date
  }
  const mistakes = mergeMistakes(local.mistakes, remote.mistakes)
  return { items, writing, writingTaught, activity, excluded, mistakes, ...mergeLetters(local.letters, remote.letters), ...(resetAt !== undefined && { resetAt }) }
}

/**
 * One side without what the user deleted at `resetAt`. A side that already
 * carries that date has been emptied, so all it has is newer.
 */
function withoutDeleted(side: ProgressData, resetAt: string | undefined): ProgressData {
  if (resetAt === undefined || side.resetAt === resetAt) return side
  const keep = <T>(record: Record<string, T>, dateOf: (value: T, key: string) => string, from = resetAt): Record<string, T> =>
    Object.fromEntries(Object.entries(record).filter(([key, value]) => dateOf(value, key) >= from))
  const reviewed = (item: ItemProgress | undefined) => item!.lastReviewedAt
  const items = keep(side.items, reviewed)
  const writing = keep(side.writing, reviewed)
  // Only whole days are known: the day of the deletion stays if something was studied later that day
  const resetDay = toDateKey(new Date(resetAt))
  const studiedLater = [...Object.values(items), ...Object.values(writing)].some((item) => toDateKey(new Date(reviewed(item))) === resetDay)
  return {
    items,
    writing,
    writingTaught: keep(side.writingTaught, (date) => date),
    excluded: keep(side.excluded, (item) => item!.changedAt),
    mistakes: keep(side.mistakes, (mistake) => mistake.changedAt),
    ...(side.letters && { letters: keep(side.letters, ({ at }) => at) }),
    activity: keep(side.activity, (_, day) => day, studiedLater ? resetDay : toDateKey(addDays(new Date(resetAt), 1))),
  }
}

/** Each letter as it was asked last. */
function mergeLetters(local: ProgressData['letters'], remote: ProgressData['letters']): Pick<ProgressData, 'letters'> {
  if (!local && !remote) return {}
  const letters = { ...remote }
  for (const [letter, mine] of Object.entries(local ?? {})) if (!letters[letter] || mine.at >= letters[letter].at) letters[letter] = mine
  return { letters }
}

type ProgressRecords = ProgressData['items']

/** Each item keeps its most recent record, from whichever side has it. */
function mergeRecords(local: ProgressRecords, remote: ProgressRecords): ProgressRecords {
  const merged: ProgressRecords = { ...remote }
  for (const [id, item] of Object.entries(local) as [keyof ProgressRecords, ItemProgress][]) {
    const other = merged[id]
    merged[id] = other && isNewer(other, item) ? other : item
  }
  return merged
}

/** `a` is newer than `b`: reviewed later or, on a tie, seen more times. */
function isNewer(a: ItemProgress, b: ItemProgress): boolean {
  if (a.lastReviewedAt !== b.lastReviewedAt) return a.lastReviewedAt > b.lastReviewedAt
  return a.timesSeen > b.timesSeen
}

export function mergeMyStudies(local: MyStudies, remote: MyStudies): MyStudies {
  const sets = [...local.sets]
  for (const set of remote.sets) {
    const index = sets.findIndex((other) => other.setId === set.setId)
    if (index === -1) sets.push(set)
    else if (set.addedAt < sets[index]!.addedAt) sets[index] = set
  }

  const lastStudied = { ...remote.lastStudied }
  for (const [setId, date] of Object.entries(local.lastStudied)) {
    const other = lastStudied[setId]
    if (!other || date > other) lastStudied[setId] = date
  }
  return { sets, lastStudied }
}

export function mergeCustomSets(local: readonly CustomSet[], remote: readonly CustomSet[]): CustomSet[] {
  const sets = [...local]
  for (const set of remote) {
    const index = sets.findIndex((other) => other.id === set.id)
    if (index === -1) sets.push(set)
    else if (set.updatedAt > sets[index]!.updatedAt) sets[index] = set
  }
  return sets
}
