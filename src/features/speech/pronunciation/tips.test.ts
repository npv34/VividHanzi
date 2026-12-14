import { describe, expect, it } from 'vitest'
import { toneTip } from './tips.ts'

describe('toneTip', () => {
  it('gives one tip per tone, the neutral one for 5 and 0', () => {
    expect([1, 2, 3, 4, 5, 0].map(toneTip)).toEqual([
      'lesson.speak.tip.1',
      'lesson.speak.tip.2',
      'lesson.speak.tip.3',
      'lesson.speak.tip.4',
      'lesson.speak.tip.neutral',
      'lesson.speak.tip.neutral',
    ])
  })
})
