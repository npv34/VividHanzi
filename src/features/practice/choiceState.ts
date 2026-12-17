export type OptionState = 'idle' | 'selected' | 'correct' | 'wrong' | 'other'

export function getOptionState(isAnswered: boolean, isAnswer: boolean, isSelected: boolean): OptionState {
  if (!isAnswered) return isSelected ? 'selected' : 'idle'
  if (isAnswer) return 'correct'
  return isSelected ? 'wrong' : 'other'
}

// A third of a 360 px phone: narrower buttons, as tall as the one that wraps; no word that long fits on a line
const THREE_COLUMNS = 'grid-cols-3 [&_button]:h-full [&_button]:px-2 sm:[&_button]:px-4'
const LONG_WORD = /[^\s\p{Script=Han}]{7}/u

/**
 * Options with labels this short (12 characters at most) sit two per row on a phone, else one per row.
 * Three never leave a gap: all in one row, or one per row on a phone when a label is too long for it.
 */
export function optionColumns(labels: readonly string[]): string {
  if (labels.length === 3) {
    return labels.every((label) => Array.from(label).length <= 12 && !LONG_WORD.test(label)) ? THREE_COLUMNS : 'grid-cols-1 sm:grid-cols-3'
  }
  return labels.every((label) => Array.from(label).length <= 12) ? 'grid-cols-2' : 'grid-cols-1 sm:grid-cols-2'
}
