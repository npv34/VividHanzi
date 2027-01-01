import type { LocalizedText } from '../features/content/types.ts'
import type { ReadingContentWord } from '../features/content/reading.ts'
import type { ExerciseType } from '../features/practice/types.ts'

export type LanguageCode = 'zh' | 'ko'

/** Parts of the app that only some languages have. */
export type LanguageFeature = 'dictionary' | 'todaysWord' | 'writing' | 'readings' | 'topicSets' | 'grammar' | 'pronunciation' | 'hskStats' | 'hangul'

/** What is particular to one language the app teaches. */
export interface LanguagePack {
  code: LanguageCode
  name: LocalizedText
  /** The exam a course level counts in: HSK 1, TOPIK 1. */
  levelName: string
  /** Exercise types it offers, in the order Settings and Home list them. */
  exerciseTypes: readonly ExerciseType[]
  features: ReadonlySet<LanguageFeature>
  /** A course validation error for a sentence word, or null when it is fine. */
  wordProblem(word: ReadingContentWord): string | null
}
