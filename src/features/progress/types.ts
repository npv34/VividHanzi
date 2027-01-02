import type { DateKey } from '../../lib/dates.ts'
import type { StudyItemId } from '../dictionary/studyItem.ts'
import type { Memory } from '../srs/srs.ts'
import type { RecognitionSkill, SkillStats } from './skills.ts'

/** What is known about a character or word the user has already studied. */
export interface ItemProgress {
  itemId: StudyItemId
  timesSeen: number
  timesCorrect: number
  timesWrong: number
  /** How long until the next review, in steps (0-5, see srs.ts). */
  masteryLevel: number
  /** What the review dates come from (see srs.ts). Missing until the first answer and on records from before FSRS. */
  memory?: Memory
  /** Dates in ISO 8601 format. */
  lastReviewedAt: string
  nextReviewAt: string
  /**
   * Basic vocabulary for the user's HSK level (see applyHskLevel): it is
   * never due for review. If it is answered wrong in a voluntary review, it
   * loses the flag and returns to normal spaced repetition.
   */
  basic?: true
  /** On a basic record that was already being studied: its own schedule, put back when it is no longer basic. */
  beforeBasic?: Pick<ItemProgress, 'masteryLevel' | 'nextReviewAt' | 'memory'>
  /**
   * The record was created by applyHskLevel and has never been answered: if
   * the user lowers their level, it is deleted and the item becomes new again.
   */
  fromLevel?: true
  /**
   * Answers per skill (see skills.ts). Older records and items only marked
   * in Learn have none. Writing keeps its own record in ProgressData.writing.
   */
  skills?: Partial<Record<RecognitionSkill, SkillStats>>
  /**
   * Only on writing records: the last writing attempt failed. A pass on a first
   * attempt removes it; a pass on an in-session retry keeps it (see recordWritingAnswer).
   */
  lastWrong?: true
}

/**
 * A word the user chose not to learn in Learn (see setItemExcluded). Undoing
 * it keeps the entry with `excluded: false` instead of deleting it, so a sync
 * with another device knows which of the two choices is more recent.
 */
export interface ExcludedItem {
  excluded: boolean
  /** Date in ISO 8601 format. */
  changedAt: string
}

/** A day's answers, for the streak and statistics. */
export interface DailyActivity {
  answers: number
  correct: number
  /** The part of it that was Korean; the rest is Chinese. Days from before this was kept count as Chinese. */
  ko?: { answers: number; correct: number }
  /**
   * Words reviewed a day or more after their last answer: how many, how many were still remembered (first
   * answer only), and the sum of the chances the schedule gave them.
   */
  recall?: { asked: number; right: number; expected: number }
}

/** A lesson question the user got wrong (see mistakes.ts). */
export interface Mistake {
  /** Sessions in which its first answer was wrong. */
  wrong: number
  /** The latest of them, in ISO 8601 format. */
  wrongAt: string
  /** Last day it was right, since then. */
  rightOn?: DateKey
  /** Right on two different days: no longer asked. */
  left?: true
  /** Date in ISO 8601 format: a sync keeps the latest version. */
  changedAt: string
}

/** A letter of an alphabet (see hangul/letterLevels.ts). */
export interface LetterProgress {
  /** 0 to 4. */
  level: number
  /** When it was last asked, in ISO 8601 format: a sync keeps the latest. */
  at: string
}

/** By question key (see questionKey). */
export type Mistakes = Record<string, Mistake>

/**
 * All of the user's progress. Items that don't appear in `items` are new
 * (never studied).
 */
export interface ProgressData {
  items: Partial<Record<StudyItemId, ItemProgress>>
  /**
   * Writing progress, apart from `items` (recognition): writing is much
   * harder, so a miss while writing doesn't send the item back to level 0
   * for reading too. Same record shape, never with `basic` or `fromLevel`.
   * An item not in here has never been written.
   */
  writing: Partial<Record<StudyItemId, ItemProgress>>
  /**
   * Characters whose writing the user has been taught: traced over their
   * outline, then written with hints (see WritingExercise). The value is
   * when, in ISO 8601 format. A character written right before this existed
   * also counts as taught (see getTaughtCharacters).
   */
  writingTaught: Record<string, string>
  activity: Record<DateKey, DailyActivity>
  /** Items the user chose not to learn: Learn no longer offers them. */
  excluded: Partial<Record<StudyItemId, ExcludedItem>>
  /** Lesson questions answered wrong; answers about a word's own exercises are in `items` and `writing`. */
  mistakes: Mistakes
  /** How well each letter of the Korean alphabet is known, by letter ("-ㄱ" at the end of a syllable). Missing in older data. */
  letters?: Record<string, LetterProgress>
  /**
   * When the user last deleted their progress, in ISO 8601 format. A sync
   * needs it: without it, another device's copy would bring everything back
   * (see mergeProgress).
   */
  resetAt?: string
}
