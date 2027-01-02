import { describe, expect, it } from 'vitest'
import { grammarPoints } from '../../data/grammar.ts'
import type { PublishedContent } from '../content/types.ts'
import { fromBundledPoint } from './grammar.ts'
import { mergeGrammarNotes } from './mergeGrammarNotes.ts'

const bundled = grammarPoints.map((point) => fromBundledPoint(point))

function grammar(slug: string, title: string, retired = false): PublishedContent {
  return {
    contentId: `c-${slug}`,
    kind: 'grammar',
    slug,
    version: 1,
    retired,
    data: {
      word: '的',
      pinyin: 'de',
      title: { vi: title },
      pattern: 'A + 的 + B',
      explanation: { vi: 'Giải thích' },
      examples: [{ zh: '我的书。', translation: { vi: 'Sách của tôi.' } }],
      reference: null,
    },
  }
}

describe('mergeGrammarNotes', () => {
  it('returns the bundled notes when nothing is published', () => {
    expect(mergeGrammarNotes(bundled, [], 'vi')).toEqual(bundled)
  })

  it('a published note replaces the bundled one with the same id, in place', () => {
    const merged = mergeGrammarNotes(bundled, [grammar('de-possession', 'Sở hữu')], 'vi')
    expect(merged).toHaveLength(bundled.length)
    const index = bundled.findIndex((note) => note.id === 'de-possession')
    expect(merged[index]?.title).toBe('Sở hữu')
  })

  it('a new id goes at the end', () => {
    const merged = mergeGrammarNotes(bundled, [grammar('new-note', 'Mới')], 'vi')
    expect(merged).toHaveLength(bundled.length + 1)
    expect(merged.at(-1)?.id).toBe('new-note')
  })

  it('a retired note never replaces the bundled one', () => {
    const merged = mergeGrammarNotes(bundled, [grammar('de-possession', 'Sở hữu', true)], 'vi')
    expect(merged).toEqual(bundled)
  })

  it('a retired note with a new id is not shown', () => {
    expect(mergeGrammarNotes(bundled, [grammar('new-note', 'Mới', true)], 'vi')).toEqual(bundled)
  })

  it('skips malformed data and other kinds', () => {
    const broken: PublishedContent = { ...grammar('x', 'x'), data: { word: 1 } }
    const other: PublishedContent = { ...grammar('y', 'y'), kind: 'topic_set' }
    expect(mergeGrammarNotes(bundled, [broken, other], 'vi')).toEqual(bundled)
  })
})
