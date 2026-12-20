import { describe, expect, it } from 'vitest'
import type { LectureExample, SayBlock } from '../content/lecture.ts'
import { SLOW_RATE } from '../speech/speech.ts'
import { lectureSegments, wordRange } from './lectureSegments.ts'

const ma: LectureExample = { zh: '马', pinyin: 'mǎ', meaning: { vi: 'ngựa', en: 'horse' } }
const talk = (vi: string, examples: LectureExample[] = []): SayBlock => ({ type: 'say', text: { vi }, examples })
const read = (vi: string) => lectureSegments(talk(vi), 'vi').map((s) => `${s.lang}:${s.text}`)

describe('lectureSegments', () => {
  it('reads the talk, then each example, its note or else its meaning, and the example again slowly', () => {
    const hello = { zh: '你好', pinyin: 'nǐ hǎo', meaning: { vi: 'xin chào' }, note: { vi: 'Chào hằng ngày.' } }
    expect(lectureSegments(talk('Lời giảng.', [hello, ma]), 'vi')).toEqual([
      { lang: 'vi', text: 'Lời giảng.', part: 'text', at: 0 },
      { lang: 'zh', text: '你好', example: 0, part: 'zh', at: 0 },
      { lang: 'vi', text: 'Chào hằng ngày.', example: 0, part: 'note', at: 0 },
      { lang: 'zh', text: '你好', example: 0, part: 'zh', at: 0, rate: SLOW_RATE },
      { lang: 'zh', text: '马', example: 1, part: 'zh', at: 0 },
      { lang: 'vi', text: 'ngựa', example: 1, part: 'meaning', at: 0 },
      { lang: 'zh', text: '马', example: 1, part: 'zh', at: 0, rate: SLOW_RATE },
    ])
  })

  it('gives the hanzi inside a text to the Chinese voice, at their place in the shown text', () => {
    const vi = 'Chữ 好 nghĩa là tốt, “你好” là xin chào.'
    const segments = lectureSegments(talk(vi), 'vi')
    expect(segments.map((s) => s.text)).toEqual(['Chữ', '好', 'nghĩa là tốt,', '你好', 'là xin chào.'])
    expect(segments.map((s) => s.lang)).toEqual(['vi', 'zh', 'vi', 'zh', 'vi'])
    for (const { at, text } of segments) expect(vi.slice(at, at + text.length)).toBe(text)
  })

  it('never makes punctuation a segment of its own', () => {
    expect(read('Nói “好”.')).toEqual(['vi:Nói', 'zh:好'])
    expect(read('好 (tốt)')).toEqual(['zh:好', 'vi:tốt)'])
    expect(read('(好) – 马!')).toEqual(['zh:好', 'zh:马!'])
    expect(read(' … ')).toEqual([])
  })

  it('keeps hanzi with punctuation between them together, with the mark that ends them', () => {
    expect(read('你好，你好吗？ Rồi đáp: 我很好。')).toEqual(['zh:你好，你好吗？', 'vi:Rồi đáp:', 'zh:我很好。'])
  })

  it('does not read emoji at the ends of a piece', () => {
    const block = { type: 'say' as const, text: { vi: '👋 Chào bạn 😀 好 🎉' }, examples: [] }
    expect(lectureSegments(block, 'vi').map(({ text, at }) => [text, at])).toEqual([['Chào bạn', 3], ['好', 15]])
  })
  it('reads only the samples to someone who sees the texts in English', () => {
    const block = { ...talk('Lời', [{ ...ma, note: { vi: 'Con ngựa 马', en: 'A horse 马' } }]), text: { vi: 'Lời', en: 'The talk 好' } }
    expect(lectureSegments(block, 'en').map((s) => s.part)).toEqual(['zh', 'zh'])
  })

  it('leaves out an example without hanzi', () => {
    expect(lectureSegments(talk('', [{ zh: '', pinyin: '' }]), 'vi')).toEqual([])
  })
})

describe('wordRange', () => {
  const segment = { lang: 'vi', text: 'Con ngựa, chạy', part: 'text', at: 10 } as const
  it('takes the length the browser gives', () => expect(wordRange(segment, 4, 4)).toEqual({ from: 14, to: 18 }))
  it('else takes the word at that place, without its marks', () => {
    expect(wordRange(segment, 4)).toEqual({ from: 14, to: 18 })
    expect(wordRange({ lang: 'zh', text: '我喜欢马', part: 'zh', at: 0 }, 1)).toEqual({ from: 1, to: 3 })
  })
  it('does not trust a length past the text', () => expect(wordRange(segment, 4, 4000)).toEqual({ from: 14, to: 18 }))
  it('gives nothing between words or past the end', () => {
    expect(wordRange(segment, 8)).toBeUndefined()
    expect(wordRange(segment, 99)).toBeUndefined()
  })
})

describe('Korean lectures', () => {
  it('reads a Korean example and the Korean in the talk with the Korean voice', () => {
    const block = { type: 'say' as const, text: { vi: 'Từ 사과 nghĩa là táo.' }, examples: [{ zh: '사과', pinyin: '', meaning: { vi: 'quả táo' } }] }
    expect(lectureSegments(block, 'vi').map((s) => `${s.lang}:${s.text}`)).toEqual(['vi:Từ', 'ko:사과', 'vi:nghĩa là táo.', 'ko:사과', 'vi:quả táo', 'ko:사과'])
  })
})
