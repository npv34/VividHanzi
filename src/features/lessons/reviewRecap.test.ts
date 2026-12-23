import { describe, expect, it } from 'vitest'
import { recapOf } from './reviewRecap.ts'

describe('recapOf', () => {
  it('counts the words, the mistakes and what was heard', () => {
    expect(recapOf([{}, {}, { question: 'a' }, { question: 'b', byEar: true }])).toBe('2 words reviewed · 1 mistake fixed · 1 heard')
    expect(recapOf([{}])).toBe('1 word reviewed')
    expect(recapOf([])).toBe('')
  })
})
