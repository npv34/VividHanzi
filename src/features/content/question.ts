import { isRecord } from '../../lib/guards.ts'
import { parseLocalizedText } from './localized.ts'
import type { LocalizedText } from './types.ts'

export interface LessonQuestion {
  prompt: LocalizedText
  options: LocalizedText[]
  answer: number
}

export function parseQuestion(value: unknown): LessonQuestion | null {
  if (!isRecord(value) || !Array.isArray(value.options)) return null
  const prompt = parseLocalizedText(value.prompt)
  const options = value.options.map(parseLocalizedText)
  if (!prompt || options.length < 2 || options.some((option) => option === null)) return null
  const { answer } = value
  if (typeof answer !== 'number' || !Number.isInteger(answer) || answer < 0 || answer >= options.length) return null
  return { prompt, options: options as LocalizedText[], answer }
}

/** Two options with the same text would both be correct. */
export function hasDuplicateOptions(question: LessonQuestion): boolean {
  const texts = question.options.map((option) => option.vi.trim().toLowerCase())
  return new Set(texts).size !== texts.length
}
