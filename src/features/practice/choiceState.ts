export type OptionState = 'idle' | 'selected' | 'correct' | 'wrong' | 'other'

export function getOptionState(isAnswered: boolean, isAnswer: boolean, isSelected: boolean): OptionState {
  if (!isAnswered) return isSelected ? 'selected' : 'idle'
  if (isAnswer) return 'correct'
  return isSelected ? 'wrong' : 'other'
}

/**
 * Options with labels this short (12 characters at most) sit two per row on a phone, else one per row.
 * Three would leave a gap, and a third of a phone is hard to tap: always one per row there.
 */
export function optionColumns(labels: readonly string[]): string {
  if (labels.length === 3) return 'grid-cols-1 sm:grid-cols-3'
  return labels.every((label) => Array.from(label).length <= 12) ? 'grid-cols-2' : 'grid-cols-1 sm:grid-cols-2'
}
