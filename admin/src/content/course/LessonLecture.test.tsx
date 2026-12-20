import { useState } from 'react'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import type { LectureBlock } from '../../../../src/features/content/lecture.ts'
import { DictionaryProvider } from '../../../../src/features/dictionary/DictionaryProvider.tsx'
import { createMemoryCache } from '../../../../src/features/dictionary/runtime/dictionaryCache.ts'
import { RuntimeSourcesProvider } from '../../../../src/features/dictionary/runtime/RuntimeSourcesProvider.tsx'
import type { Annotate } from '../reading/readingDraft.ts'
import { LessonLecture } from './LessonLecture.tsx'

const READINGS: Record<string, string> = { 你: 'nǐ', 好: 'hǎo', 马: 'mǎ' }
const annotate: Annotate = (zh) => Array.from(zh).map((text) => (READINGS[text] ? { text, pinyin: READINGS[text] } : { text }))

const say = (vi: string): LectureBlock => ({ type: 'say', text: { vi }, examples: [] })
const quiz: LectureBlock = { type: 'ask', question: { prompt: { vi: 'Hỏi' }, options: [{ vi: 'A' }, { vi: 'B' }], answer: 0 } }

function open(initial: LectureBlock[], engine: Annotate | null = annotate) {
  let now = initial
  function Harness() {
    const [blocks, setBlocks] = useState(initial)
    return <LessonLecture blocks={blocks} annotate={engine} onChange={(next) => setBlocks((now = next))} />
  }
  render(
    <RuntimeSourcesProvider cache={createMemoryCache()}>
      <DictionaryProvider loadChunk={async () => ({ characters: [], words: [] })}>
        <Harness />
      </DictionaryProvider>
    </RuntimeSourcesProvider>,
  )
  return { user: userEvent.setup(), blocks: () => now }
}
const button = (name: string) => screen.getByRole('button', { name })

describe('LessonLecture', () => {
  it('adds a talk and edits it in both languages', async () => {
    const { user, blocks } = open([])
    await user.click(button('Thêm lời giảng'))
    await user.type(screen.getByLabelText('Khối 1: lời giảng (tiếng Việt)'), 'Chào')
    await user.type(screen.getByLabelText('Khối 1: lời giảng (tiếng Anh)'), 'Hi')
    expect(blocks()).toStrictEqual([{ type: 'say', text: { vi: 'Chào', en: 'Hi' }, examples: [] }])
    await user.clear(screen.getByLabelText('Khối 1: lời giảng (tiếng Anh)'))
    expect(blocks()).toStrictEqual([say('Chào')])
  })

  it('adds a quiz with its options, answer, listening text and explanation', async () => {
    const { user, blocks } = open([])
    await user.click(button('Thêm câu đố'))
    await user.type(screen.getByLabelText('Khối 1: câu đố (tiếng Việt)'), 'Hỏi')
    await user.type(screen.getByLabelText('Khối 1: câu đố (tiếng Anh)'), 'Ask')
    await user.type(screen.getByLabelText('Khối 1: đáp án 1 (tiếng Việt)'), 'A')
    await user.type(screen.getByLabelText('Khối 1: đáp án 2 (tiếng Việt)'), 'B')
    await user.click(button('Thêm đáp án'))
    await user.type(screen.getByLabelText('Khối 1: đáp án 3 (tiếng Việt)'), 'C')
    await user.type(screen.getByLabelText('Khối 1: đáp án 3 (tiếng Anh)'), 'See')
    await user.click(screen.getByLabelText('Khối 1: chọn đáp án 3 là đúng'))
    await user.click(button('Bỏ đáp án 1 của khối 1'))
    await user.type(screen.getByLabelText('Khối 1: chữ Hán để nghe'), '你好')
    await user.type(screen.getByLabelText('Khối 1: giải thích (tiếng Việt)'), 'Vì')
    await user.type(screen.getByLabelText('Khối 1: giải thích (tiếng Anh)'), 'So')
    const question = { prompt: { vi: 'Hỏi', en: 'Ask' }, options: [{ vi: 'B' }, { vi: 'C', en: 'See' }], answer: 1 }
    expect(blocks()).toStrictEqual([{ type: 'ask', question, listen: '你好', explain: { vi: 'Vì', en: 'So' } }])
    await user.clear(screen.getByLabelText('Khối 1: chữ Hán để nghe'))
    await user.clear(screen.getByLabelText('Khối 1: giải thích (tiếng Việt)'))
    expect(blocks()).toStrictEqual([{ type: 'ask', question, explain: { vi: '', en: 'So' } }])
    await user.clear(screen.getByLabelText('Khối 1: giải thích (tiếng Anh)'))
    expect(blocks()).toStrictEqual([{ type: 'ask', question }])
  })

  it('adds up to four examples and removes one', async () => {
    const { user, blocks } = open([say('x')])
    const add = button('Thêm ví dụ')
    await user.click(add)
    await user.type(screen.getByLabelText('Khối 1, ví dụ 1: nghĩa (tiếng Việt)'), 'ngựa')
    await user.type(screen.getByLabelText('Khối 1, ví dụ 1: nghĩa (tiếng Anh)'), 'horse')
    await user.type(screen.getByLabelText('Khối 1, ví dụ 1: chữ Hán'), '马')
    expect(blocks()).toStrictEqual([{ type: 'say', text: { vi: 'x' }, examples: [{ zh: '马', pinyin: 'mǎ', meaning: { vi: 'ngựa', en: 'horse' } }] }])
    await user.clear(screen.getByLabelText('Khối 1, ví dụ 1: nghĩa (tiếng Việt)'))
    await user.clear(screen.getByLabelText('Khối 1, ví dụ 1: nghĩa (tiếng Anh)'))
    expect(blocks()).toStrictEqual([{ type: 'say', text: { vi: 'x' }, examples: [{ zh: '马', pinyin: 'mǎ' }] }])
    for (let i = 0; i < 3; i++) await user.click(add)
    expect(add).toBeDisabled()
    await user.click(button('Xoá ví dụ 1 của khối 1'))
    expect(blocks()).toStrictEqual([{ type: 'say', text: { vi: 'x' }, examples: Array(3).fill({ zh: '', pinyin: '' }) }])
  })

  it('gives an example a note, in the order the parser keeps, and leaves out a blank one', async () => {
    const { user, blocks } = open([{ type: 'say', text: { vi: 'x' }, examples: [{ zh: '马', pinyin: 'mǎ' }] }])
    const vi = screen.getByLabelText('Khối 1, ví dụ 1: lời giảng (tiếng Việt)')
    const en = screen.getByLabelText('Khối 1, ví dụ 1: lời giảng (tiếng Anh)')
    await user.type(vi, 'Con ngựa')
    await user.type(en, 'A horse')
    await user.type(screen.getByLabelText('Khối 1, ví dụ 1: nghĩa (tiếng Việt)'), 'ngựa')
    const example = { zh: '马', pinyin: 'mǎ', meaning: { vi: 'ngựa' }, note: { vi: 'Con ngựa', en: 'A horse' } }
    expect(JSON.stringify(blocks())).toBe(JSON.stringify([{ type: 'say', text: { vi: 'x' }, examples: [example] }]))
    await user.clear(en)
    await user.clear(vi)
    await user.type(vi, ' ')
    expect(blocks()).toStrictEqual([{ type: 'say', text: { vi: 'x' }, examples: [{ zh: '马', pinyin: 'mǎ', meaning: { vi: 'ngựa' } }] }])
  })

  it('follows the hanzi with its own pinyin, but keeps one the teacher wrote', async () => {
    const { user } = open([{ type: 'say', text: { vi: 'x' }, examples: [{ zh: '', pinyin: '' }] }])
    const zh = screen.getByLabelText('Khối 1, ví dụ 1: chữ Hán')
    const pinyin = screen.getByLabelText('Khối 1, ví dụ 1: pinyin')
    await user.type(zh, '你好')
    expect(pinyin).toHaveValue('nǐ hǎo')
    // A character the engine cannot read: no half pinyin
    await user.type(zh, '龘')
    expect(pinyin).toHaveValue('')
    await user.type(pinyin, 'ní hǎo dá')
    await user.type(zh, '马')
    expect(pinyin).toHaveValue('ní hǎo dá')
  })

  it('still takes hanzi while the pinyin engine is loading', async () => {
    const { user, blocks } = open([{ type: 'say', text: { vi: 'x' }, examples: [{ zh: '', pinyin: '' }] }], null)
    await user.type(screen.getByLabelText('Khối 1, ví dụ 1: chữ Hán'), '马')
    expect(blocks()).toStrictEqual([{ type: 'say', text: { vi: 'x' }, examples: [{ zh: '马', pinyin: '' }] }])
  })

  it('sets and removes repeat and strokes', async () => {
    const { user, blocks } = open([say('x')])
    const repeat = screen.getByRole('checkbox', { name: 'Khối 1: đọc theo ví dụ đầu' })
    const strokes = screen.getByRole('checkbox', { name: 'Khối 1: hiện cách viết ví dụ đầu (một chữ Hán, chữ cái Hangul hoặc khối âm tiết)' })
    await user.click(repeat)
    await user.click(strokes)
    expect(blocks()).toStrictEqual([{ type: 'say', text: { vi: 'x' }, examples: [], repeat: true, strokes: true }])
    await user.click(repeat)
    await user.click(strokes)
    expect(blocks()).toStrictEqual([say('x')])
  })

  it('moves blocks, keeping the focus on the moved one, and deletes', async () => {
    const { user, blocks } = open([say('a'), quiz, say('b')])
    expect(button('Đưa khối 1 lên')).toBeDisabled()
    expect(button('Đưa khối 3 xuống')).toBeDisabled()
    await user.click(button('Đưa khối 3 lên'))
    expect(blocks()).toEqual([say('a'), say('b'), quiz])
    expect(button('Đưa khối 2 lên')).toHaveFocus()
    await user.click(button('Đưa khối 1 xuống'))
    expect(blocks()).toEqual([say('b'), say('a'), quiz])
    await user.click(button('Xoá khối 2'))
    expect(blocks()).toEqual([say('b'), quiz])
    expect(within(screen.getByRole('group', { name: 'Khối 2 · Câu đố' })).getByLabelText('Khối 2: câu đố (tiếng Việt)')).toHaveValue('Hỏi')
  })

  it('stops at thirty blocks', () => {
    open(Array.from({ length: 30 }, () => say('x')))
    expect(button('Thêm lời giảng')).toBeDisabled()
    expect(button('Thêm câu đố')).toBeDisabled()
  })
})
