import { describe, expect, it } from 'vitest'
import { hangulStrokeData, isHangulWritable } from './hangulStrokes.ts'

const count = (ch: string) => hangulStrokeData(ch)?.medians.length

describe('hangulStrokeData', () => {
  it('gives each letter its strokes in the standard order', () => {
    expect([count('ㄱ'), count('ㄴ'), count('ㄷ'), count('ㄹ'), count('ㅁ'), count('ㅂ'), count('ㅅ'), count('ㅇ'), count('ㅈ'), count('ㅊ'), count('ㅋ'), count('ㅌ'), count('ㅍ'), count('ㅎ')]).toEqual([
      1, 1, 2, 3, 3, 4, 2, 1, 2, 3, 2, 3, 4, 3,
    ])
    expect([count('ㅏ'), count('ㅐ'), count('ㅑ'), count('ㅓ'), count('ㅗ'), count('ㅜ'), count('ㅡ'), count('ㅣ'), count('ㅘ'), count('ㅢ')]).toEqual([2, 3, 3, 2, 2, 2, 1, 1, 4, 2])
  })

  it('builds doubled letters and final clusters from the single ones', () => {
    expect([count('ㄲ'), count('ㅃ'), count('ㅆ'), count('ㄳ'), count('ㄺ')]).toEqual([2, 8, 4, 3, 4])
  })

  it('composes a syllable block: initial, vowel, then final', () => {
    expect(count('한')).toBe(3 + 2 + 1)
    expect(count('가')).toBe(1 + 2)
    expect(count('꽃')).toBe(2 + 2 + 3)
    expect(count('읽')).toBe(1 + 1 + 3 + 1)
  })

  it('stays inside the Hanzi Writer box, every stroke an outline with a median of two points or more', () => {
    for (const ch of ['ㅇ', '한', '꽃', '뷁', '의', 'ㅆ']) {
      const data = hangulStrokeData(ch)!
      expect(data.strokes).toHaveLength(data.medians.length)
      for (const path of data.strokes) expect(path).toMatch(/^M [\d.-]+ [\d.-]+ L .*Z$/)
      for (const median of data.medians) {
        expect(median.length).toBeGreaterThanOrEqual(2)
        for (const [x, y] of median) {
          expect(x).toBeGreaterThanOrEqual(0)
          expect(x).toBeLessThanOrEqual(1024)
          expect(y).toBeGreaterThanOrEqual(-124)
          expect(y).toBeLessThanOrEqual(900)
        }
      }
    }
  })

  it('puts the initial of a block left of a vertical vowel and above a horizontal one', () => {
    const left = (ch: string) => Math.max(...hangulStrokeData(ch)!.medians[0]!.map(([x]) => x!))
    const top = (ch: string) => Math.min(...hangulStrokeData(ch)!.medians[0]!.map(([, y]) => y!))
    expect(left('나')).toBeLessThan(560) // ㄴ stays in the left half
    expect(top('노')).toBeGreaterThan(400) // ㄴ stays in the top half (y goes up)
  })

  it('has nothing for other characters', () => {
    expect(hangulStrokeData('你')).toBeNull()
    expect(hangulStrokeData('a')).toBeNull()
    expect(isHangulWritable('한')).toBe(true)
    expect(isHangulWritable('你')).toBe(false)
  })
})
