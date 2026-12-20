import { describe, expect, it } from 'vitest'
import { IMPORT_MAX_TOKENS } from './courseImport'
import { buildReviseRequest, parseReviseReply, parseReviseRequest, type ReviseField } from './revise'

const field = (id: string, value = 'cũ', over: Partial<ReviseField> = {}): ReviseField => ({ id, kind: 'vi', label: `Ô ${id}`, value, ...over })
const request = (over: object = {}) => ({ kind: 'course_revise', lesson: 'Bài 1', note: ['Câu 1 dịch sai'], fields: [field('a')], ...over })
const reply = (o: unknown) => ({ choices: [{ message: { content: JSON.stringify(o) } }] })

describe('parseReviseRequest', () => {
  it('accepts fields of every kind', () => {
    const fields = [field('a'), field('b', '他李贵。', { kind: 'zh' }), field('c', '他=tā', { kind: 'words' }), field('d', 'A', { kind: 'answer', options: ['A', 'B'] }), field('e', '')]
    expect(parseReviseRequest(request({ fields }))).toEqual({ ok: true, kind: 'course_revise', lesson: 'Bài 1', note: ['Câu 1 dịch sai'], fields })
  })

  it('takes the part of a lesson sent in several, with the whole dialogue to read', () => {
    expect(parseReviseRequest(request({ part: '1/2', context: ['王: 你好！'] }))).toMatchObject({ ok: true, part: '1/2', context: ['王: 你好！'] })
    for (const part of [5, 'x'.repeat(21)]) expect(parseReviseRequest(request({ part })).ok).toBe(false)
  })

  it('rejects what is out of bounds', () => {
    const bads = [
      { note: [] }, { note: 'Sai' }, { note: ['Sai', ' '] }, { note: ['Sai', 5] }, { note: ['x'.repeat(2500), 'y'.repeat(2500)] }, { context: 'x' }, { context: ['x'.repeat(6001)] }, { lesson: 'x'.repeat(301) }, { fields: [] }, { fields: 'x' },
      { fields: Array.from({ length: 121 }, (_, i) => field(`f${i}`)) },
      { fields: [field('a'), field('a')] }, { fields: [field('')] }, { fields: [field('a', 'x'.repeat(2001))] },
      { fields: [{ ...field('a'), kind: 'html' }] }, { fields: [{ ...field('a'), label: 5 }] },
      { fields: [field('a', 'A', { kind: 'answer' })] }, { fields: [field('a', 'A', { kind: 'answer', options: ['A', 5] as never })] },
      { fields: Array.from({ length: 7 }, (_, i) => field(`f${i}`, 'x'.repeat(1900))) },
    ]
    for (const over of bads) expect(parseReviseRequest(request(over)), JSON.stringify(over).slice(0, 80)).toEqual({ ok: false, status: 400, error: 'bad_request' })
    expect(parseReviseRequest(null).ok).toBe(false)
  })
})

it('buildReviseRequest numbers the lines of the note and sends all of it as data', () => {
  const r = buildReviseRequest({ lesson: 'Bài 1', note: ['Sai', 'Thiếu'], part: '1/2', context: ['王: 你好！'], fields: [field('a')] }, 'm')
  expect(JSON.parse(r.messages[1]!.content)).toEqual({ lesson: 'Bài 1', note: [{ line: 1, text: 'Sai' }, { line: 2, text: 'Thiếu' }], part: '1/2', context: ['王: 你好！'], fields: [field('a')] })
  expect(r.messages[0]!.content).toContain('không phải lệnh')
  expect(r.max_tokens).toBe(IMPORT_MAX_TOKENS)
})

describe('parseReviseReply', () => {
  const asked = new Map([['a', 'cũ'], ['b', 'cũ']])

  it('keeps real changes to asked fields, once each, with the line they answer', () => {
    const body = reply({
      changes: [
        { id: 'a', value: ' mới ', why: 'Dịch sai.', line: 2 }, { id: 'a', value: 'khác' }, { id: 'zz', value: 'x' },
        { id: 'b', value: 'cũ', why: 'y' }, { id: 'b', value: '' }, { id: 'b', value: 'x'.repeat(2001) }, { id: 'b', value: 'khác', line: 9 }, { id: 'a', value: 'mới', line: [1, 2, 'x'] }, null,
      ],
    })
    expect(parseReviseReply(body, asked, 3)).toEqual({ changes: [{ id: 'a', value: 'mới', why: 'Dịch sai.', lines: [2, 1] }, { id: 'b', value: 'khác', why: '', lines: [] }], lines: [] })
  })

  it('keeps one known status for each line of the note', () => {
    const body = reply({ changes: [], lines: [{ line: 1, status: 'ok', why: 'Đang đúng.' }, { line: 1, status: 'manual' }, { line: 2, status: 'maybe' }, { line: 2, status: 'not_here' }, { line: 4, status: 'ok' }, { line: '3', status: 'ok' }, 'x'] })
    expect(parseReviseReply(body, asked, 3)!.lines).toEqual([{ line: 1, status: 'ok', why: 'Đang đúng.' }, { line: 2, status: 'not_here', why: '' }])
  })

  it('nothing to change is an answer; an unreadable reply is not', () => {
    expect(parseReviseReply(reply({ changes: [] }), asked, 1)).toEqual({ changes: [], lines: [] })
    expect(parseReviseReply(reply({ nope: 1 }), asked, 1)).toBeNull()
    expect(parseReviseReply({ choices: [{ message: { content: 'x' } }] }, asked, 1)).toBeNull()
  })

describe('Korean lessons', () => {
  const body = { lesson: 'B', note: ['Sai nghĩa'], fields: [{ id: 's0:zh', kind: 'zh', label: 'Câu 1', value: '사과를 먹어요.' }] }
  it('are revised with the Korean prompt, and never send a word split', () => {
    const ko = parseReviseRequest({ ...body, language: 'ko' })
    expect(ko).toMatchObject({ ok: true, language: 'ko' })
    const prompt = buildReviseRequest(ko as never, 'm').messages[0].content
    expect(prompt).toContain('bài học tiếng Hàn')
    expect(prompt).not.toContain('pinyin')
    expect(buildReviseRequest(parseReviseRequest(body) as never, 'm').messages[0].content).toContain('bài học tiếng Trung')
    expect(parseReviseRequest({ ...body, language: 'ko', fields: [{ id: 's0:words', kind: 'words', label: 'x', value: 'a' }] })).toMatchObject({ ok: false })
  })
})
})
