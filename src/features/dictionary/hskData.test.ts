import { afterEach, describe, expect, it } from 'vitest'
import { openedOnPage } from './hskData.ts'

afterEach(() => window.history.replaceState(null, '', '/'))

describe('openedOnPage', () => {
  it('is false on Home and true on any other page', () => {
    window.history.replaceState(null, '', '/')
    expect(openedOnPage()).toBe(false)
    window.history.replaceState(null, '', '/dictionary?q=好')
    expect(openedOnPage()).toBe(true)
    window.history.replaceState(null, '', '/vocabulary/word:好')
    expect(openedOnPage()).toBe(true)
  })
})
