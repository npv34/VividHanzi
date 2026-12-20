import { describe, expect, it } from 'vitest'
import { buildGrammarNoteRequest, buildPinyinRequest, buildQuestionsRequest, parseQuestionsReply, parseQuestionsRequest, parseGrammarNoteReply, parseGrammarNoteRequest, parsePinyinReply, parsePinyinRequest } from './reviewFixes'

const wrap = (content: string) => ({ choices: [{ message: { content } }] })
const reply = (o: unknown) => wrap(JSON.stringify(o))
const BAD = { ok: false, status: 400, error: 'bad_request' }

describe('parsePinyinRequest', () => {
  const item = { id: 'a', zh: '王', context: '王老师好' }
  it('accepts a valid body', () => {
    expect(parsePinyinRequest({ kind: 'pinyin', items: [item] })).toEqual({ ok: true, kind: 'pinyin', items: [item] })
  })
  it('accepts the limits', () => {
    const items = Array.from({ length: 50 }, (_, i) => ({ id: `i${i}`, zh: '王', context: '' }))
    expect(parsePinyinRequest({ items }).ok).toBe(true)
    expect(parsePinyinRequest({ items: [{ id: 'a'.repeat(100), zh: '王', context: '' }] }).ok).toBe(true)
    expect(parsePinyinRequest({ items: [{ id: 'a', zh: 'a'.repeat(100), context: 'b'.repeat(300) }] }).ok).toBe(true)
  })
  it.each([
    ['no items', { items: [] }],
    ['51 items', { items: Array.from({ length: 51 }, (_, i) => ({ id: `i${i}`, zh: '王', context: '' })) }],
    ['zh 101', { items: [{ ...item, zh: 'a'.repeat(101) }] }],
    ['empty zh', { items: [{ ...item, zh: ' ' }] }],
    ['context 301', { items: [{ ...item, context: 'a'.repeat(301) }] }],
    ['missing context', { items: [{ id: 'a', zh: '王' }] }],
    ['duplicate id', { items: [item, item] }],
    ['id 101', { items: [{ ...item, id: 'a'.repeat(101) }] }],
    ['null', null],
  ])('rejects %s', (_n, body) => {
    expect(parsePinyinRequest(body)).toEqual(BAD)
  })
})

describe('buildPinyinRequest', () => {
  it('asks for json with the items, 4000 tokens', () => {
    const r = buildPinyinRequest([{ id: 'a', zh: '王', context: 'x' }], 'm')
    expect(r.model).toBe('m')
    expect(r.max_tokens).toBe(4000)
    expect(r.response_format).toEqual({ type: 'json_object' })
    expect(r.messages[0].content).toContain('"pinyin"')
    expect(r.messages[1].content).toContain('"id":"a"')
  })
  it('omits response_format without json mode', () => {
    expect('response_format' in buildPinyinRequest([], 'm', { jsonMode: false })).toBe(false)
  })
})

describe('parsePinyinReply', () => {
  const asked = new Map([['a', '王'], ['b', '你好'], ['c', '儿']])
  it('keeps matching syllable counts and drops the rest', () => {
    const r = reply({ items: [{ id: 'a', pinyin: 'wáng' }, { id: 'b', pinyin: 'nǐ' }, { id: 'zz', pinyin: 'x' }] })
    expect(parsePinyinReply(r, asked)).toEqual([{ id: 'a', pinyin: 'wáng' }])
  })
  it('accepts r for 儿 and a two-syllable word', () => {
    expect(parsePinyinReply(reply({ items: [{ id: 'c', pinyin: 'r' }, { id: 'b', pinyin: 'nǐ hǎo' }] }), asked)).toEqual([
      { id: 'c', pinyin: 'r' },
      { id: 'b', pinyin: 'nǐ hǎo' },
    ])
  })
  it('counts only Han characters of a mixed word', () => {
    expect(parsePinyinReply(reply({ items: [{ id: 'm', pinyin: 'huò' }] }), new Map([['m', 'A货']]))).toEqual([{ id: 'm', pinyin: 'huò' }])
  })
  it('drops non-letter pinyin and duplicates', () => {
    expect(parsePinyinReply(reply({ items: [{ id: 'a', pinyin: '123' }, { id: 'a', pinyin: 'wàng' }, { id: 'a', pinyin: 'wáng' }] }), asked)).toEqual([{ id: 'a', pinyin: 'wàng' }])
  })
  it('accepts json in code fences or prose', () => {
    const json = JSON.stringify({ items: [{ id: 'a', pinyin: 'wáng' }] })
    expect(parsePinyinReply(wrap('```json\n' + json + '\n```'), asked)).toHaveLength(1)
    expect(parsePinyinReply(wrap('Đây: ' + json + ' xong'), asked)).toHaveLength(1)
  })
  it.each([
    ['nothing usable', reply({ items: [{ id: 'a', pinyin: 'a b' }] })],
    ['no items', reply({})],
    ['not json', wrap('hello')],
    ['no content', {}],
  ])('returns null for %s', (_n, body) => {
    expect(parsePinyinReply(body, asked)).toBeNull()
  })
})

describe('parseGrammarNoteRequest', () => {
  const ok = { kind: 'grammar_note', point: '把字句', level: 3, examples: [{ zh: '我把书给他', vi: 'Tôi đưa sách cho anh ấy' }] }
  it('accepts a valid body, null level and no examples', () => {
    expect(parseGrammarNoteRequest(ok)).toEqual({ ok: true, ...ok })
    expect(parseGrammarNoteRequest({ point: 'p', level: null, examples: [] }).ok).toBe(true)
  })
  it('accepts the limits', () => {
    const ex = { zh: 'a'.repeat(100), vi: 'b'.repeat(300) }
    expect(parseGrammarNoteRequest({ point: 'a'.repeat(200), level: 9, examples: Array(6).fill(ex) }).ok).toBe(true)
    expect(parseGrammarNoteRequest({ point: 'p', level: 1, examples: [] }).ok).toBe(true)
  })
  it.each([
    ['empty point', { ...ok, point: ' ' }],
    ['point 201', { ...ok, point: 'a'.repeat(201) }],
    ['level 0', { ...ok, level: 0 }],
    ['level 10', { ...ok, level: 10 }],
    ['level 1.5', { ...ok, level: 1.5 }],
    ['level missing', { point: 'p', examples: [] }],
    ['7 examples', { ...ok, examples: Array(7).fill(ok.examples[0]) }],
    ['zh 101', { ...ok, examples: [{ zh: 'a'.repeat(101), vi: 'x' }] }],
    ['vi 301', { ...ok, examples: [{ zh: 'a', vi: 'x'.repeat(301) }] }],
    ['examples not array', { ...ok, examples: 'x' }],
    ['null', null],
  ])('rejects %s', (_n, body) => {
    expect(parseGrammarNoteRequest(body)).toEqual(BAD)
  })
})

describe('buildGrammarNoteRequest', () => {
  it('uses 8000 tokens and json mode', () => {
    const r = buildGrammarNoteRequest({ point: '把字句', level: null, examples: [] }, 'm')
    expect(r.max_tokens).toBe(8000)
    expect(r.response_format).toEqual({ type: 'json_object' })
    expect(r.messages[1].content).toContain('把字句')
    expect('response_format' in buildGrammarNoteRequest({ point: 'p', level: 1, examples: [] }, 'm', { jsonMode: false })).toBe(false)
  })
})

describe('parseGrammarNoteReply', () => {
  const note = { slug: 'ba-sentence', word: '把', pinyin: 'ba', title: 'Câu chữ 把', pattern: 'S + 把 + O + V', explanation: 'Đưa tân ngữ lên trước.', examples: [{ zh: '我把书给他', vi: 'Tôi đưa sách cho anh ấy' }] }
  it('accepts a valid note, also in fences or prose', () => {
    expect(parseGrammarNoteReply(reply(note))).toEqual(note)
    expect(parseGrammarNoteReply(wrap('```json\n' + JSON.stringify(note) + '\n```'))).toEqual(note)
    expect(parseGrammarNoteReply(wrap('Đây: ' + JSON.stringify(note)))).toEqual(note)
  })
  it('accepts 4 examples and a 60-char slug', () => {
    expect(parseGrammarNoteReply(reply({ ...note, examples: Array(4).fill(note.examples[0]), slug: 'a'.repeat(60) }))).not.toBeNull()
  })
  it.each([
    ['uppercase slug', { ...note, slug: 'Ba' }],
    ['slug with space', { ...note, slug: 'ba sentence' }],
    ['double dash', { ...note, slug: 'ba--x' }],
    ['slug 61', { ...note, slug: 'a'.repeat(61) }],
    ['0 examples', { ...note, examples: [] }],
    ['5 examples', { ...note, examples: Array(5).fill(note.examples[0]) }],
    ['example missing vi', { ...note, examples: [{ zh: '我' }] }],
    ['empty word', { ...note, word: ' ' }],
    ['empty pinyin', { ...note, pinyin: '' }],
    ['missing title', { ...note, title: undefined }],
    ['empty pattern', { ...note, pattern: '' }],
    ['empty explanation', { ...note, explanation: '' }],
  ])('returns null for %s', (_n, body) => {
    expect(parseGrammarNoteReply(reply(body))).toBeNull()
  })
  it('returns null for non-json', () => {
    expect(parseGrammarNoteReply(wrap('hello'))).toBeNull()
  })
})

describe('parseQuestionsRequest', () => {
  const turn = { speaker: '王', zh: '你好', vi: 'Xin chào' }
  const ok = { kind: 'questions', dialogue: [turn], existing: ['Ai?'], count: 2 }
  it('accepts a valid body and the limits', () => {
    expect(parseQuestionsRequest(ok)).toEqual({ ok: true, kind: 'questions', dialogue: [turn], existing: ['Ai?'], count: 2 })
    const big = { speaker: 'a'.repeat(20), zh: 'a'.repeat(300), vi: 'a'.repeat(300) }
    expect(parseQuestionsRequest({ ...ok, dialogue: Array.from({ length: 60 }, () => turn), existing: Array.from({ length: 10 }, () => 'a'.repeat(300)), count: 6 }).ok).toBe(true)
    expect(parseQuestionsRequest({ ...ok, dialogue: [big] }).ok).toBe(true)
  })
  it.each([
    ['no turns', { ...ok, dialogue: [] }],
    ['61 turns', { ...ok, dialogue: Array.from({ length: 61 }, () => turn) }],
    ['speaker 21', { ...ok, dialogue: [{ ...turn, speaker: 'a'.repeat(21) }] }],
    ['zh 301', { ...ok, dialogue: [{ ...turn, zh: 'a'.repeat(301) }] }],
    ['vi 301', { ...ok, dialogue: [{ ...turn, vi: 'a'.repeat(301) }] }],
    ['11 existing', { ...ok, existing: Array.from({ length: 11 }, () => 'a') }],
    ['existing 301', { ...ok, existing: ['a'.repeat(301)] }],
    ['existing not string', { ...ok, existing: [1] }],
    ['count 0', { ...ok, count: 0 }],
    ['count 7', { ...ok, count: 7 }],
    ['count 1.5', { ...ok, count: 1.5 }],
    ['total over 20000', { ...ok, dialogue: Array.from({ length: 40 }, () => ({ speaker: 'a', zh: 'a'.repeat(300), vi: 'a'.repeat(300) })) }],
    ['null', null],
  ])('rejects %s', (_n, body) => {
    expect(parseQuestionsRequest(body)).toEqual(BAD)
  })
})

describe('buildQuestionsRequest', () => {
  it('asks for json with the dialogue and the count', () => {
    const r = buildQuestionsRequest({ dialogue: [{ speaker: 'A', zh: '你好', vi: 'Chào' }], existing: ['Ai?'], count: 3 }, 'm')
    expect(r.response_format).toEqual({ type: 'json_object' })
    expect(r.messages[0].content).toContain('"questions"')
    expect(r.messages[0].content).toContain('300')
    expect(r.messages[0].content).toContain('200')
    expect(r.messages[1].content).toContain('"count":3')
    expect(r.messages[1].content).toContain('Ai?')
    expect('response_format' in buildQuestionsRequest({ dialogue: [], existing: [], count: 1 }, 'm', { jsonMode: false })).toBe(false)
  })
})

describe('parseQuestionsReply', () => {
  const q = (o: Partial<{ prompt: unknown; options: unknown; answer: unknown }> = {}) => ({ prompt: 'Ai?', options: ['A', 'B', 'C'], answer: 1, ...o })
  it('keeps the valid questions and drops the rest', () => {
    const r = reply({ questions: [q(), q({ prompt: ' ' }), q({ options: ['A', 'B'] }), q({ options: ['A', 'B', 'C', 'D', 'E'] }), q({ options: ['A', '', 'C'] }), q({ prompt: 'Ở đâu?', answer: 2 })] })
    expect(parseQuestionsReply(r, 6)).toEqual([q(), q({ prompt: 'Ở đâu?', answer: 2 })])
  })
  it('drops an answer out of range or not an integer', () => {
    expect(parseQuestionsReply(reply({ questions: [q({ answer: 3 }), q({ answer: -1 }), q({ answer: 1.5 }), q({ answer: '1' })] }), 4)).toBeNull()
  })
  it('drops duplicate options (trim, lowercase)', () => {
    expect(parseQuestionsReply(reply({ questions: [q({ options: ['A', ' a ', 'C'] })] }), 4)).toBeNull()
  })
  it('drops too long text', () => {
    expect(parseQuestionsReply(reply({ questions: [q({ prompt: 'a'.repeat(301) }), q({ options: ['a'.repeat(201), 'b', 'c'] })] }), 4)).toBeNull()
  })
  it('keeps at most count', () => {
    expect(parseQuestionsReply(reply({ questions: [q(), q({ prompt: 'B?' })] }), 1)).toEqual([q()])
  })
  it('reads json wrapped in prose', () => {
    expect(parseQuestionsReply(wrap('Đây:\n```json\n' + JSON.stringify({ questions: [q()] }) + '\n```'), 2)).toEqual([q()])
  })
  it('is null for garbage', () => {
    expect(parseQuestionsReply(wrap('no'), 2)).toBeNull()
    expect(parseQuestionsReply(reply({ questions: 'x' }), 2)).toBeNull()
    expect(parseQuestionsReply(reply({ questions: [] }), 2)).toBeNull()
  })

describe('Korean questions', () => {
  const body = { kind: 'questions', dialogue: [{ speaker: '민수', zh: '사과를 먹어요.', vi: 'Ăn táo.' }], existing: [], count: 2 }
  it('ask about a Korean dialogue for a Korean course, and as before without a language', () => {
    const ko = parseQuestionsRequest({ ...body, language: 'ko' })
    expect(ko).toMatchObject({ ok: true, language: 'ko' })
    expect(buildQuestionsRequest(ko as never, 'm').messages[0].content).toContain('hội thoại tiếng Hàn')
    const zh = parseQuestionsRequest(body)
    expect(buildQuestionsRequest(zh as never, 'm').messages[0].content).toContain('hội thoại tiếng Trung')
    expect(parseQuestionsRequest({ ...body, language: 'ja' })).toMatchObject({ ok: false })
  })
})
})
