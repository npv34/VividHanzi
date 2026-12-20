import { beforeEach, describe, expect, it } from 'vitest'
import { linesOfText, loadOcrPages, ocrBook, saveOcrPages } from './ocr.ts'

beforeEach(() => localStorage.clear())

describe('linesOfText', () => {
  it('keeps the non-empty lines, trimmed and with single spaces', () => {
    expect(linesOfText('  사과를  먹어요 \n\n  Ăn táo  \n')).toEqual(['사과를 먹어요', 'Ăn táo'])
  })
})

describe('ocrBook', () => {
  it('reads every page not done yet, saves as it goes, and gives the pages back in order', async () => {
    saveOcrPages('book', [['p1'], null, null])
    const asked: number[] = []
    const progress: number[] = []
    const pages = await ocrBook({
      key: 'book',
      pageCount: 3,
      ocrPage: async (n) => (asked.push(n), [`p${n}`]),
      onProgress: (done) => progress.push(done),
      stopped: () => false,
    })
    expect(asked).toEqual([2, 3])
    expect(pages).toEqual([['p1'], ['p2'], ['p3']])
    expect(progress).toEqual([1, 2, 3])
    expect(loadOcrPages('book', 3)).toEqual([['p1'], ['p2'], ['p3']])
  })

  it('stops when asked, keeping what is done for next time', async () => {
    let stop = false
    const pages = await ocrBook({
      key: 'book',
      pageCount: 3,
      ocrPage: async (n) => ((stop = n === 2), [`p${n}`]),
      onProgress: () => {},
      stopped: () => stop,
    })
    expect(pages).toBeNull()
    expect(loadOcrPages('book', 3)).toEqual([['p1'], ['p2'], null])
  })

  it('starts over when the saved pages are of another length', () => {
    saveOcrPages('book', [['p1']])
    expect(loadOcrPages('book', 3)).toEqual([null, null, null])
  })

  it('reads several pages at once, and still gives them back in order', async () => {
    let running = 0
    let most = 0
    const pages = await ocrBook({
      key: 'book',
      pageCount: 5,
      concurrency: 2,
      ocrPage: async (n) => {
        most = Math.max(most, ++running)
        await new Promise((r) => setTimeout(r, n === 1 ? 20 : 1))
        running--
        return [`p${n}`]
      },
      onProgress: () => {},
      stopped: () => false,
    })
    expect(most).toBe(2)
    expect(pages).toEqual([['p1'], ['p2'], ['p3'], ['p4'], ['p5']])
  })

  it('stops every reader when one page fails, and keeps the pages done', async () => {
    const asked: number[] = []
    const run = ocrBook({
      key: 'book',
      pageCount: 6,
      concurrency: 2,
      ocrPage: async (n) => {
        asked.push(n)
        await new Promise((r) => setTimeout(r, 5))
        if (n === 2) throw new Error('bad page')
        return [`p${n}`]
      },
      onProgress: () => {},
      stopped: () => false,
    })
    await expect(run).rejects.toThrow('bad page')
    await new Promise((r) => setTimeout(r, 30))
    // page 3 may already have started alongside; nothing after it
    expect(asked.length).toBeLessThanOrEqual(3)
    expect(loadOcrPages('book', 6)[0]).toEqual(['p1'])
  })
})
