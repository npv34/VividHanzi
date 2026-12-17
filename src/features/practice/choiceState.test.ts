import { describe, expect, it } from 'vitest'
import { optionColumns } from './choiceState.ts'

describe('optionColumns', () => {
  it('stacks three on a phone, however short, and puts them in one row on a wide screen', () => {
    expect(optionColumns(['mā', 'má', 'mǎ'])).toBe('grid-cols-1 sm:grid-cols-3')
    expect(optionColumns(['Có', 'Không', 'Đi xuống rồi đi lên'])).toBe('grid-cols-1 sm:grid-cols-3')
  })
  it('keeps two and four options two per row when short', () => {
    expect(optionColumns(['Đúng', 'Sai'])).toBe('grid-cols-2')
    expect(optionColumns(['a', 'b', 'c', 'd'])).toBe('grid-cols-2')
    expect(optionColumns(['a', 'b', 'c', 'a much longer label'])).toBe('grid-cols-1 sm:grid-cols-2')
  })
})
