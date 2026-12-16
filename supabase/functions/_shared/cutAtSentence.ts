/** Plain TypeScript (no Deno APIs) so that vitest can test it. */

// A Latin mark ends a sentence only before a space or the end, so that "3.5" is not one.
const SENTENCE_END = /[.!?…]["”’)]*(?=\s|$)|[。！？]["”’）」]*/g

/** At most `max` characters, up to the last whole sentence; cut anywhere when there is none. */
export function cutAtSentence(text: string, max: number): string {
  if (text.length <= max) return text
  let end = 0
  for (const match of text.matchAll(SENTENCE_END)) {
    const after = match.index + match[0].length
    if (after > max) break
    end = after
  }
  return text.slice(0, end || max)
}
