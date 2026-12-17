import { describe, expect, it } from 'vitest'
import { optionColumns } from './choiceState.ts'

describe('optionColumns', () => {
  it('puts three short options in one row', () => {
    expect(optionColumns(['mā', 'má', 'mǎ'])).toMatch(/^grid-cols-3 /)
    expect(optionColumns(['Thanh 1', 'Thanh 2', 'Thanh 3'])).toMatch(/^grid-cols-3 /)
    expect(optionColumns(['你好', '谢谢', '再见'])).toMatch(/^grid-cols-3 /)
  })
  it('stacks three on a phone when a label or a word is too long for a third of it', () => {
    expect(optionColumns(['Có', 'Không', 'Đi xuống rồi đi lên'])).toBe('grid-cols-1 sm:grid-cols-3')
    expect(optionColumns(['péngyou', 'mā', 'má'])).toBe('grid-cols-1 sm:grid-cols-3')
  })
  it('keeps two and four options two per row when short', () => {
    expect(optionColumns(['Đúng', 'Sai'])).toBe('grid-cols-2')
    expect(optionColumns(['a', 'b', 'c', 'd'])).toBe('grid-cols-2')
    expect(optionColumns(['a', 'b', 'c', 'a much longer label'])).toBe('grid-cols-1 sm:grid-cols-2')
  })
})
