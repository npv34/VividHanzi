import { expect, it } from 'vitest'
import { ordered } from './ordered.ts'

it('keeps the lecture, last, and omits it when unset', () => {
  const l = { id: 'l', title: { vi: 'B' }, words: [], grammar: [], sentences: [], dialogue: null, questions: [] }
  expect(Object.keys(ordered(l))).not.toContain('lecture')
  const lecture = [{ type: 'say' as const, text: { vi: 'x' }, examples: [] }]
  const keys = Object.keys(ordered({ ...l, lecture }))
  expect(keys.at(-1)).toBe('lecture')
})

it('keeps a Korean lesson vocabulary, in the parser order', () => {
  const l = { id: 'l', title: { vi: 'B' }, words: [], vocab: [{ text: '사과', meaning: { vi: 'táo' } }], grammar: [], sentences: [], dialogue: null, questions: [] }
  expect(Object.keys(ordered(l))).toEqual(['id', 'title', 'words', 'vocab', 'grammar', 'sentences', 'dialogue', 'questions'])
})
