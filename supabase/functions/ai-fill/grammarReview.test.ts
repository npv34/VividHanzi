import { describe, expect, it } from 'vitest'
import { buildGrammarReviewRequest, GRAMMAR_REVIEW_MAX_NOTES, parseGrammarReviewReply, parseGrammarReviewRequest, type ReviewNote } from './grammarReview'

const wrap = (content: string) => ({ choices: [{ message: { content } }] })
const reply = (o: unknown) => wrap(JSON.stringify(o))
const note = (id: string): ReviewNote => ({
  id,
  word: '是',
  pinyin: 'shi',
  title: 'Câu với 是',
  pattern: 'A + 是 + B',
  explanation: 'Dùng 是 để nói A là B.',
  examples: [{ zh: '我是学生。', translation: 'Tôi là học sinh.' }],
})

describe('parseGrammarReviewRequest', () => {
  it('accepts 1 to 10 notes', () => {
    expect(parseGrammarReviewRequest({ kind: 'grammar_review', notes: [note('a')] })).toMatchObject({ ok: true, kind: 'grammar_review', notes: [note('a')] })
    const ten = Array.from({ length: GRAMMAR_REVIEW_MAX_NOTES }, (_, i) => note(`n${i}`))
    expect(parseGrammarReviewRequest({ notes: ten }).ok).toBe(true)
  })

  it('rejects 0 or 11 notes, duplicate ids, bad fields and long text', () => {
    expect(parseGrammarReviewRequest({ notes: [] }).ok).toBe(false)
    expect(parseGrammarReviewRequest({ notes: Array.from({ length: 11 }, (_, i) => note(`n${i}`)) }).ok).toBe(false)
    expect(parseGrammarReviewRequest({ notes: [note('a'), note('a')] }).ok).toBe(false)
    expect(parseGrammarReviewRequest({ notes: [{ ...note('a'), id: '' }] }).ok).toBe(false)
    expect(parseGrammarReviewRequest({ notes: [{ ...note('a'), title: 3 }] }).ok).toBe(false)
    expect(parseGrammarReviewRequest({ notes: [{ ...note('a'), explanation: 'x'.repeat(4001) }] }).ok).toBe(false)
    expect(parseGrammarReviewRequest({ notes: [{ ...note('a'), examples: Array.from({ length: 9 }, () => note('a').examples[0]) }] }).ok).toBe(false)
    expect(parseGrammarReviewRequest(null).ok).toBe(false)
  })

  it('keeps a long explanation a grammar note really has', () => {
    expect(parseGrammarReviewRequest({ notes: [{ ...note('a'), explanation: 'x'.repeat(1500) }] }).ok).toBe(true)
  })
})

describe('buildGrammarReviewRequest', () => {
  it('sends the notes with their ids and asks not to count small wording issues', () => {
    const r = buildGrammarReviewRequest([note('abc')], 'm', { jsonMode: true })
    expect(r.model).toBe('m')
    expect(r.messages[0]!.content).toContain('không tính')
    expect(r.messages[1]!.content).toContain('"abc"')
    expect(r.response_format).toEqual({ type: 'json_object' })
    expect('response_format' in buildGrammarReviewRequest([note('a')], 'm', { jsonMode: false })).toBe(false)
  })
})

describe('parseGrammarReviewReply', () => {
  it('keeps asked ids only, clears issues of ok notes, trims issues, leaves out missing notes', () => {
    const body = reply({
      results: [
        { id: 'a', ok: true, issues: ['x'] },
        { id: 'zz', ok: true, issues: [] },
        { id: 'b', ok: false, issues: ['', 'Sai 1', 'Sai 2', 'Sai 3', 'Sai 4'] },
        { id: 'a', ok: false, issues: ['trùng'] },
      ],
    })
    expect(parseGrammarReviewReply(body, new Set(['a', 'b', 'c']))).toEqual([
      { id: 'a', ok: true, issues: [] },
      { id: 'b', ok: false, issues: ['Sai 1', 'Sai 2', 'Sai 3'] },
    ])
  })

  it('cuts a long issue and skips entries without a boolean ok', () => {
    const result = parseGrammarReviewReply(reply({ results: [{ id: 'a', ok: false, issues: ['y'.repeat(400)] }, { id: 'b', ok: 'yes', issues: [] }] }), new Set(['a', 'b']))
    expect(result).toEqual([{ id: 'a', ok: false, issues: ['y'.repeat(300)] }])
  })

  it('returns null for an unreadable reply or no usable entry', () => {
    expect(parseGrammarReviewReply(wrap('not json'), new Set(['a']))).toBeNull()
    expect(parseGrammarReviewReply(reply({ results: [{ id: 'q', ok: true, issues: [] }] }), new Set(['a']))).toBeNull()
    expect(parseGrammarReviewReply(reply({ nope: 1 }), new Set(['a']))).toBeNull()
  })
})
