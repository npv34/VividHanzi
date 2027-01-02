import type { LocalizedText } from '../content/types.ts'

/** Where the finished groups are kept in the course progress, which already follows the learner to other devices. No course can have this name: "~" is not allowed in theirs. */
export const HANGUL_PROGRESS = '~hangul'

/** A letter at the end of a syllable is another one to learn: written "-ㄱ" here. */
export const isFinal = (letter: string): boolean => letter.startsWith('-')
/** The letter as written. */
export const letterText = (letter: string): string => letter.replace('-', '')

export interface HangulGroup {
  /** Saved in the progress: never changes. */
  id: string
  title: LocalizedText
  letters: readonly string[]
}

/** Vowels first: they can be said alone. Each later group can be put together with what came before. */
export const GROUPS: readonly HangulGroup[] = [
  { id: 'vowels-1', title: { vi: 'Nguyên âm cơ bản', en: 'Basic vowels' }, letters: ['ㅏ', 'ㅓ', 'ㅗ', 'ㅜ', 'ㅡ', 'ㅣ'] },
  { id: 'consonants-1', title: { vi: 'Phụ âm 1', en: 'Consonants 1' }, letters: ['ㄱ', 'ㄴ', 'ㄷ', 'ㄹ', 'ㅁ'] },
  { id: 'consonants-2', title: { vi: 'Phụ âm 2', en: 'Consonants 2' }, letters: ['ㅂ', 'ㅅ', 'ㅇ', 'ㅈ'] },
  { id: 'vowels-2', title: { vi: 'Nguyên âm có "y"', en: 'Vowels with "y"' }, letters: ['ㅑ', 'ㅕ', 'ㅛ', 'ㅠ'] },
  { id: 'consonants-3', title: { vi: 'Phụ âm bật hơi', en: 'Consonants with air' }, letters: ['ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'] },
  { id: 'vowels-3', title: { vi: 'Nguyên âm ghép 1', en: 'Combined vowels 1' }, letters: ['ㅐ', 'ㅔ', 'ㅒ', 'ㅖ'] },
  { id: 'vowels-4', title: { vi: 'Nguyên âm ghép 2', en: 'Combined vowels 2' }, letters: ['ㅘ', 'ㅙ', 'ㅚ', 'ㅝ', 'ㅞ', 'ㅟ', 'ㅢ'] },
  { id: 'consonants-4', title: { vi: 'Phụ âm căng', en: 'Tight consonants' }, letters: ['ㄲ', 'ㄸ', 'ㅃ', 'ㅆ', 'ㅉ'] },
  // Seven sounds, however many letters are written there
  { id: 'finals-1', title: { vi: 'Phụ âm cuối (받침)', en: 'Final consonants (받침)' }, letters: ['-ㄱ', '-ㄴ', '-ㄷ', '-ㄹ', '-ㅁ', '-ㅂ', '-ㅇ'] },
]

/** The groups of letters a text teaches: it names every letter of the group (and 받침, for the final ones). */
export const groupsTaughtIn = (text: string): string[] =>
  GROUPS.filter(({ letters }) => letters.every((letter) => text.includes(letterText(letter))) && (!letters.some(isFinal) || text.includes('받침'))).map(({ id }) => id)
