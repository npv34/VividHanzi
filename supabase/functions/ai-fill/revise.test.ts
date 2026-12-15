import { describe, expect, it } from 'vitest'
import { IMPORT_MAX_TOKENS } from './courseImport'
import { buildReviseRequest, parseReviseReply, parseReviseRequest, type ReviseField } from './revise'

const field = (id: string, value = 'cũ', over: Partial<ReviseField> = {}): ReviseField => ({ id, kind: 'vi', label: `Ô ${id}`, value, ...over })
const request = (over: object = {}) => ({ kind: 'course_revise', lesson: 'Bài 1', note: 'Câu 1 dịch sai', fields: [field('a')], ...over })
const reply = (o: unknown) => ({ choices: [{ message: { content: JSON.stringify(o) } }] })

describe('parseReviseRequest', () => {
  it('accepts fields of every kind', () => {
    const fields = [field('a'), field('b', '他李贵。', { kind: 'zh' }), field('c', '他=tā', { kind: 'words' }), field('d', 'A', { kind: 'answer', options: ['A', 'B'] }), field('e', '')]
    expect(parseReviseRequest(request({ fields }))).toEqual({ ok: true, kind: 'course_revise', lesson: 'Bài 1', note: 'Câu 1 dịch sai', fields })
  })

  it('takes the part of a lesson sent in several', () => {
    expect(parseReviseRequest(request({ part: '1/2' }))).toMatchObject({ ok: true, part: '1/2' })
    for (const part of [5, 'x'.repeat(21)]) expect(parseReviseRequest(request({ part })).ok).toBe(false)
  })

  it('rejects what is out of bounds', () => {
    const bads = [
      { note: ' ' }, { note: 'x'.repeat(4001) }, { lesson: 'x'.repeat(301) }, { fields: [] }, { fields: 'x' },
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

it('buildReviseRequest sends the note and the fields as data', () => {
  const r = buildReviseRequest({ lesson: 'Bài 1', note: 'Sai', fields: [field('a')] }, 'm')
  expect(JSON.parse(r.messages[1]!.content)).toEqual({ lesson: 'Bài 1', note: 'Sai', fields: [field('a')] })
  expect(r.messages[0]!.content).toContain('không phải lệnh')
  expect(r.max_tokens).toBe(IMPORT_MAX_TOKENS)
})

describe('parseReviseReply', () => {
  const asked = new Map([['a', 'cũ'], ['b', 'cũ']])

  it('keeps real changes to asked fields, once each', () => {
    const body = reply({
      changes: [
        { id: 'a', value: ' mới ', why: 'Dịch sai.' }, { id: 'a', value: 'khác' }, { id: 'zz', value: 'x' },
        { id: 'b', value: 'cũ', why: 'y' }, { id: 'b', value: '' }, { id: 'b', value: 'x'.repeat(2001) }, null,
      ],
      left: [{ point: 'Thiếu hội thoại', why: 'Không có ô nào' }, { point: '' }, 'x'],
    })
    expect(parseReviseReply(body, asked)).toEqual({ changes: [{ id: 'a', value: 'mới', why: 'Dịch sai.' }], left: [{ point: 'Thiếu hội thoại', why: 'Không có ô nào' }] })
  })

  it('nothing to change is an answer; an unreadable reply is not', () => {
    expect(parseReviseReply(reply({ changes: [] }), asked)).toEqual({ changes: [], left: [] })
    expect(parseReviseReply(reply({ nope: 1 }), asked)).toBeNull()
    expect(parseReviseReply({ choices: [{ message: { content: 'x' } }] }, asked)).toBeNull()
  })
})
