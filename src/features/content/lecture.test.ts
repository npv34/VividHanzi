import { describe, expect, it } from 'vitest'
import { koPack } from '../../languages/ko.ts'
import { lectureErrors, parseLecture, type AskBlock, type LectureBlock, type SayBlock } from './lecture.ts'

const say = (extra: Partial<SayBlock> = {}): SayBlock => ({ type: 'say', text: { vi: 'Lời giảng' }, examples: [], ...extra })
const ask = (extra: Partial<AskBlock> = {}): AskBlock => ({
  type: 'ask',
  question: { prompt: { vi: 'Hỏi' }, options: [{ vi: 'A' }, { vi: 'B' }], answer: 1 },
  ...extra,
})
const example = (zh: string, pinyin: string) => ({ zh, pinyin })

describe('parseLecture', () => {
  it('joins letters with their marks (text pasted from a PDF), so a word is never split from its tone', () => {
    const nfd = (text: string) => ({ vi: text.normalize('NFD') })
    const [block] = parseLecture([{ type: 'say', text: nfd('Nhớ'), examples: [{ zh: '马', pinyin: 'mǎ', meaning: nfd('ngựa'), note: nfd('Giống ngựa') }] }])!
    expect(block).toEqual({ type: 'say', text: { vi: 'Nhớ' }, examples: [{ zh: '马', pinyin: 'mǎ', meaning: { vi: 'ngựa' }, note: { vi: 'Giống ngựa' } }] })
  })
  it('round-trips a full say and ask', () => {
    const full: LectureBlock[] = [
      say({ text: { vi: 'Lời', en: 'Words' }, examples: [{ zh: '马', pinyin: 'mǎ', meaning: { vi: 'ngựa' }, note: { vi: 'Con ngựa', en: 'A horse' } }], repeat: true, strokes: true }),
      ask({ listen: '你好', explain: { vi: 'Vì sao' } }),
    ]
    expect(parseLecture(JSON.parse(JSON.stringify(full)))).toEqual(full)
  })
  it('drops bad blocks', () => {
    const bad = [{ type: 'other' }, { type: 'say', examples: [] }, { ...ask(), question: { ...ask().question, answer: 5 } }, say()]
    expect(parseLecture(bad)).toEqual([say()])
  })
  it('keeps blocks still being written', () => {
    const half: LectureBlock[] = [
      say({ text: { vi: '' }, examples: [{ zh: '', pinyin: '' }, { zh: '马', pinyin: '', meaning: { vi: '', en: 'horse' } }], repeat: true, strokes: true }),
      ask({ question: { prompt: { vi: '' }, options: [{ vi: '' }, { vi: '' }], answer: 0 }, listen: 'abc', explain: { vi: '', en: 'why' } }),
    ]
    expect(parseLecture(JSON.parse(JSON.stringify(half)))).toEqual(half)
  })
  it('leaves out a blank note and keeps a half-written one', () => {
    const noted = (note: unknown) => parseLecture([{ ...say(), examples: [{ ...example('马', 'mǎ'), note }] }])
    for (const blank of [undefined, 'x', { vi: '' }, { vi: ' \n', en: ' ' }]) expect(noted(blank)).toStrictEqual([say({ examples: [example('马', 'mǎ')] })])
    expect(noted({ vi: '', en: 'A horse' })).toEqual([say({ examples: [{ ...example('马', 'mǎ'), note: { vi: '', en: 'A horse' } }] })])
  })
  it('gives the fields of an example in one order, as courses are compared as JSON', () => {
    const full = { note: { vi: 'b' }, meaning: { vi: 'a' }, pinyin: 'mǎ', zh: '马' }
    expect(JSON.stringify(parseLecture([{ ...say(), examples: [full] }])![0])).toContain('{"zh":"马","pinyin":"mǎ","meaning":{"vi":"a"},"note":{"vi":"b"}}')
  })
  it('omits repeat: false', () => {
    expect(parseLecture([{ ...say(), repeat: false }])).toEqual([say()])
  })
  it('gives undefined for nothing valid', () => {
    expect(parseLecture([])).toBeUndefined()
    expect(parseLecture([{ type: 'x' }])).toBeUndefined()
    expect(parseLecture('x')).toBeUndefined()
  })
})

describe('lectureErrors', () => {
  const first = (block: LectureBlock) => lectureErrors([block])
  it('accepts a good lecture', () => expect(lectureErrors([say({ examples: [example('马', 'mǎ')], repeat: true, strokes: true }), ask({ listen: '你好' })])).toEqual([]))
  it('flags blank Vietnamese text', () => expect(first(say({ text: { vi: ' ' } }))).toEqual(['khối 1: thiếu lời giảng tiếng Việt']))
  it('flags 601 characters', () => expect(first(say({ text: { vi: 'a'.repeat(601) } }))).toEqual(['khối 1: lời giảng quá 600 ký tự']))
  it('flags 5 examples', () => expect(first(say({ examples: Array(5).fill(example('马', 'mǎ')) }))).toEqual(['khối 1: quá 4 ví dụ']))
  it('flags 31 blocks', () => expect(lectureErrors(Array(31).fill(say()))).toEqual(['quá 30 khối']))
  it('flags an example without pinyin', () => expect(first(say({ examples: [example('马', '')] }))).toEqual(['khối 1: ví dụ 1 thiếu pinyin']))
  it('flags a note of 401 characters, in either language', () => {
    const noted = (note: { vi: string; en?: string }) => first(say({ examples: [{ ...example('马', 'mǎ'), note }] }))
    expect(noted({ vi: 'a'.repeat(400), en: 'a'.repeat(400) })).toEqual([])
    expect(noted({ vi: 'a'.repeat(401) })).toEqual(['khối 1: ví dụ 1 có lời giảng quá 400 ký tự'])
    expect(noted({ vi: 'a', en: 'a'.repeat(401) })).toHaveLength(1)
  })
  it('flags a pinyin count mismatch', () => expect(first(say({ examples: [example('马', 'mǎ ma')] }))[0]).toMatch(/^khối 1: ví dụ 1 có 1 chữ Hán nhưng pinyin có 2/))
  it('flags an example without Han', () => expect(first(say({ examples: [example('abc', '')] }))).toEqual(['khối 1: ví dụ 1 thiếu chữ Hán']))
  it('flags strokes with two characters', () => expect(first(say({ examples: [example('你好', 'nǐ hǎo')], strokes: true }))).toEqual(['khối 1: cách viết cần ví dụ đầu đúng một chữ Hán']))
  it('flags repeat without example', () => expect(first(say({ repeat: true }))).toEqual(['khối 1: đọc theo cần ít nhất một ví dụ']))
  it('flags a blank option', () => expect(first(ask({ question: { ...ask().question, options: [{ vi: 'A' }, { vi: ' ' }] } }))).toEqual(['khối 1: câu đố thiếu nội dung tiếng Việt']))
  it('flags duplicate options', () => expect(first(ask({ question: { ...ask().question, options: [{ vi: 'A' }, { vi: 'a' }] } }))).toEqual(['khối 1: hai lựa chọn trùng nhau']))
  it('flags listen without Han or over 40', () => {
    expect(first(ask({ listen: 'abc' }))).toHaveLength(1)
    expect(first(ask({ listen: '你'.repeat(41) }))).toHaveLength(1)
  })
})

describe('lectureErrors for Korean', () => {
  it('takes Hangul examples and listening without pinyin', () => {
    expect(lectureErrors([say({ examples: [{ zh: '사과', pinyin: '' }] }), ask({ listen: '사과' })], koPack)).toEqual([])
  })
  it('still wants an example sentence and refuses hanja', () => {
    expect(lectureErrors([say({ examples: [{ zh: ' ', pinyin: '' }, { zh: '學校', pinyin: '' }] })], koPack)).toEqual([
      'khối 1: ví dụ 1 thiếu câu ví dụ',
      'khối 1: ví dụ 2: "學校" có chữ Hán; khoá tiếng Hàn viết bằng Hangul',
    ])
  })
  it('shows the strokes of one Hangul letter or block, not of a word', () => {
    expect(lectureErrors([say({ examples: [{ zh: '한', pinyin: '' }], strokes: true }), say({ examples: [{ zh: 'ㄱ', pinyin: '' }], strokes: true })], koPack)).toEqual([])
    expect(lectureErrors([say({ examples: [{ zh: '한국', pinyin: '' }], strokes: true })], koPack)).toEqual(['khối 1: cách viết cần ví dụ đầu đúng một chữ cái hoặc một khối Hangul'])
    // An old letter the app cannot draw
    expect(lectureErrors([say({ examples: [{ zh: 'ㆆ', pinyin: '' }], strokes: true })], koPack)).toEqual(['khối 1: cách viết cần ví dụ đầu đúng một chữ cái hoặc một khối Hangul'])
  })
  it('keeps the Chinese checks without a pack', () => {
    expect(lectureErrors([say({ examples: [{ zh: '사과', pinyin: '' }] })])).toEqual(['khối 1: ví dụ 1 thiếu chữ Hán'])
  })
})
