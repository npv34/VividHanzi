import { describe, expect, it } from 'vitest'
import { lectureErrors, parseLecture } from '../../../../src/features/content/lecture.ts'
import { parseLectureReply, parseLectureRequest, type DraftBlock } from '../../../../supabase/functions/ai-fill/lecture.ts'
import { lectureRequest, toLectureBlocks } from './lectureDraft.ts'

describe('lectureRequest', () => {
  it('trims the brief and sends the title, words and grammar titles', () => {
    expect(lectureRequest({ title: 'Bài', brief: ' Giảng ', words: ['你好'], grammar: ['Chữ 把'] })).toEqual({ title: 'Bài', brief: 'Giảng', words: ['你好'], grammar: ['Chữ 把'] })
  })
  it('always fits what the server accepts', () => {
    const request = lectureRequest({
      title: 'a'.repeat(300),
      brief: 'b'.repeat(3000),
      words: ['字'.repeat(41), ...Array(70).fill('字')],
      grammar: Array(30).fill('g'.repeat(300)),
    })
    expect(parseLectureRequest(request)).toMatchObject({ ok: true })
    expect(request.words).toEqual(Array(60).fill('字'))
    expect(request.grammar).toHaveLength(20)
  })
})

describe('toLectureBlocks', () => {
  it('writes Vietnamese only and leaves out what is empty or off', () => {
    const drafts: DraftBlock[] = [
      { type: 'say', text: 'Chào', examples: [{ zh: '马', pinyin: 'mǎ', meaning: 'ngựa', note: 'Con ngựa.' }, { zh: '好', pinyin: 'hǎo', meaning: '', note: '' }], repeat: true, strokes: true },
      { type: 'say', text: 'Hai', examples: [], repeat: false, strokes: false },
      { type: 'ask', prompt: 'Từ nào?', options: ['a', 'b'], answer: 1, listen: '马', explain: 'Vì' },
      { type: 'ask', prompt: 'Từ nào?', options: ['a', 'b'], answer: 0, listen: '', explain: '' },
    ]
    const question = { prompt: { vi: 'Từ nào?' }, options: [{ vi: 'a' }, { vi: 'b' }] }
    expect(toLectureBlocks(drafts)).toStrictEqual([
      { type: 'say', text: { vi: 'Chào' }, examples: [{ zh: '马', pinyin: 'mǎ', meaning: { vi: 'ngựa' }, note: { vi: 'Con ngựa.' } }, { zh: '好', pinyin: 'hǎo' }], repeat: true, strokes: true },
      { type: 'say', text: { vi: 'Hai' }, examples: [] },
      { type: 'ask', question: { ...question, answer: 1 }, listen: '马', explain: { vi: 'Vì' } },
      { type: 'ask', question: { ...question, answer: 0 } },
    ])
  })

  it('gives no lecture error and survives a reload, whatever the model replied', () => {
    const texts = ['x', ' x\n', '', '\u3000', 'a'.repeat(600), 'a'.repeat(601), null, 7]
    const examples = [
      { zh: '马', pinyin: 'mǎ' }, { zh: ' 马 ', pinyin: '  mǎ ', meaning: 5 }, { zh: '好！', pinyin: 'hǎo', note: 'Tốt. '.repeat(100) }, { zh: '好', pinyin: 'hǎo', note: ' ' }, { zh: '花儿', pinyin: 'huā r' }, { zh: '花儿', pinyin: 'huār' },
      { zh: '你好，马', pinyin: 'nǐ\u00a0hǎo\tmǎ' }, { zh: '𠮷', pinyin: 'jí' }, { zh: '〇', pinyin: 'líng' }, { zh: 'ABC', pinyin: '' }, { zh: '马'.repeat(40), pinyin: 'mǎ '.repeat(40) }, 'x', {},
    ]
    const says = [
      ...texts.map((text) => ({ type: 'say', text, examples, repeat: true, strokes: true })),
      ...examples.map((example) => ({ type: 'say', text: 'x', examples: [example], repeat: true, strokes: true })),
      { type: 'say', text: 'x', examples: 'x', repeat: true, strokes: true },
    ]
    const optionSets = [['a', 'b'], ['a', 'A '], ['İ', 'i̇'], ['a', ''], ['a', 1], ['a'], 'ab', ['a', 'b', 'c', 'd', 'e']]
    const asks = [
      ...texts.map((prompt) => ({ type: 'ask', prompt, options: ['a', 'b'], answer: 0 })),
      ...optionSets.flatMap((options) => [0, 1, 4, 0.5, '0', undefined].map((answer) => ({ type: 'ask', prompt: 'x', options, answer }))),
      ...['马', ' 马 ', 'zh', '马'.repeat(41), ' ', null, 3].map((listen) => ({ type: 'ask', prompt: 'x', options: ['a', 'b'], answer: 0, listen, explain: listen })),
    ]
    let kept = 0
    for (const block of [...says, ...asks, null, 'x', [], { type: 'say' }, { type: 'ask' }]) {
      const drafts = parseLectureReply({ choices: [{ message: { content: JSON.stringify({ blocks: [block] }) } }] })
      if (!drafts) continue
      kept++
      const blocks = toLectureBlocks(drafts)
      expect(lectureErrors(blocks)).toEqual([])
      expect(parseLecture(blocks)).toEqual(blocks)
    }
    expect(kept).toBeGreaterThan(20)
    const many = parseLectureReply({ choices: [{ message: { content: JSON.stringify({ blocks: Array(40).fill(says[0]) }) } }] })!
    expect(lectureErrors(toLectureBlocks(many))).toEqual([])
  })

  it('says the language of a Korean lesson, and nothing for Chinese', () => {
    expect(lectureRequest({ title: 'T', brief: 'b', words: ['사과'], grammar: [], language: 'ko' })).toMatchObject({ language: 'ko', words: ['사과'] })
    expect('language' in lectureRequest({ title: 'T', brief: 'b', words: [], grammar: [] })).toBe(false)
  })
})
