/** One character (a Korean word) of a sentence, as the checker heard it. */
type Part = { ok: boolean } & ({ char: string; pinyin: string; expected: number } | { word: string })

/** How a sentence was read: each part the first time it was checked, and the ones then put right on their own. */
export interface Reading {
  parts: readonly Part[]
  fixed: readonly number[]
  /** The whole sentence was read again, and right. */
  rightLater?: boolean
}

/** A tone said fewer times than this says nothing about the learner. */
const FEWEST_TIMES = 3
const MOST_TO_PRACTISE = 6

/** The end of a speaking session: what went well, which tone to watch, and what to say again. */
export function recapOf(readings: readonly Reading[]) {
  const tones = new Map<number, { right: number; total: number }>()
  const again: { text: string; pinyin?: string; sentence: number; index: number }[] = []
  readings.forEach(({ parts, fixed, rightLater }, sentence) =>
    parts.forEach((part, index) => {
      if ('char' in part && part.expected >= 1 && part.expected <= 4) {
        const { right, total } = tones.get(part.expected) ?? { right: 0, total: 0 }
        tones.set(part.expected, { right: right + (part.ok ? 1 : 0), total: total + 1 })
      }
      const text = 'char' in part ? part.char : part.word
      if (part.ok || rightLater || fixed.includes(index) || again.length === MOST_TO_PRACTISE || again.some((other) => other.text === text)) return
      again.push({ text, ...('char' in part && { pinyin: part.pinyin }), sentence, index })
    }),
  )
  return {
    total: readings.length,
    good: readings.filter(({ parts, rightLater }) => rightLater || parts.every(({ ok }) => ok)).length,
    fixed: readings.reduce((n, { fixed }) => n + fixed.length, 0),
    tones: [...tones].filter(([, { total }]) => total >= FEWEST_TIMES).map(([tone, counts]) => ({ tone, ...counts })).toSorted((a, b) => a.tone - b.tone),
    again,
  }
}
