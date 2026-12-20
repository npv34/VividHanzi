import { describe, expect, it } from 'vitest'
import { emptyReading, type ReadingContent } from '../../../src/features/content/reading.ts'
import { emptyTopicSet } from '../../../src/features/content/topicSet.ts'
import { LIMITS } from '../../../supabase/functions/ai-fill/request.ts'
import { emptyGrammar, type GrammarContent, type GrammarContentExample } from '../../../src/features/content/grammar.ts'
import type { CourseContent } from '../../../src/features/content/course.ts'
import { applyCourseFill, courseBlanks, applyGrammarFill, applyReadingFill, applyTopicSetFill, chunkItems, fillTopicSetEnglish, topicSetEnglishBlanks, grammarBlanks, readingBlanks, topicSetBlanks } from './aiFill.ts'

const reading = (): ReadingContent => ({
  ...emptyReading(),
  title: { words: [{ text: '你好', pinyin: 'nǐ hǎo' }], translation: { vi: '' } },
  paragraphs: [
    {
      speaker: { words: [{ text: '我', pinyin: 'wǒ', meaning: { vi: 'tôi' } }], translation: { vi: 'Tôi' } },
      sentences: [
        { words: [{ text: '我', pinyin: 'wǒ' }, { text: '，' }, { text: '去', pinyin: 'qù', meaning: { vi: ' ' } }], translation: { vi: '' } },
        { words: [{ text: '长'.repeat(101), pinyin: 'x' }], translation: { vi: '' } },
      ],
    },
  ],
  questions: [{ words: [{ text: '谁', pinyin: 'shéi' }], translation: { vi: 'ai' } }],
  vocabulary: [{ text: '朋友', pinyin: 'péngyou' }, { text: '——' }],
})

describe('readingBlanks', () => {
  it('lists blank words and translations with their ids, skipping filled, pinyin-less and too long ones', () => {
    const items = readingBlanks(reading())
    expect(items.map((i) => i.id)).toEqual([
      'title:w0', 'title:t', 'p0-0:w0', 'p0-0:w2', 'p0-0:t', 'q0:w0', 'v0',
    ])
    expect(items.find((i) => i.id === 'p0-0:w0')).toEqual({ id: 'p0-0:w0', zh: '我', pinyin: 'wǒ', context: '我，去' })
    expect(items.find((i) => i.id === 'p0-0:t')).toEqual({ id: 'p0-0:t', zh: '我，去' })
    expect(items.find((i) => i.id === 'v0')).toEqual({ id: 'v0', zh: '朋友', pinyin: 'péngyou' })
  })
})

describe('applyReadingFill', () => {
  it('fills blanks, ignores unknown ids and keeps the first result for an id', () => {
    const { content, filled } = applyReadingFill(reading(), [
      { id: 'title:t', vi: 'Xin chào' },
      { id: 'title:t', vi: 'khác' },
      { id: 'p0-0:w0', vi: 'tôi' },
      { id: 'v0', vi: 'bạn' },
      { id: 'q9:t', vi: 'x' },
      { id: 'nonsense', vi: 'x' },
    ])
    expect(filled).toBe(3)
    expect(content.title.translation.vi).toBe('Xin chào')
    expect(content.paragraphs[0]?.sentences[0]?.words[0]?.meaning?.vi).toBe('tôi')
    expect(content.vocabulary[0]?.meaning?.vi).toBe('bạn')
  })

  it('never overwrites text the teacher typed meanwhile', () => {
    const current = reading()
    current.title.translation.vi = 'Của cô giáo'
    current.vocabulary[0] = { text: '朋友', pinyin: 'péngyou', meaning: { vi: 'bạn bè' } }
    const { content, filled } = applyReadingFill(current, [
      { id: 'title:t', vi: 'AI' },
      { id: 'v0', vi: 'AI' },
    ])
    expect(filled).toBe(0)
    expect(content.title.translation.vi).toBe('Của cô giáo')
    expect(content.vocabulary[0]?.meaning?.vi).toBe('bạn bè')
  })
})

describe('topic sets', () => {
  const content = { ...emptyTopicSet(), itemIds: ['word:a', 'word:b', 'word:c'] as never, meanings: { 'word:b': { vi: 'đã có' } } as never }
  const describe_ = (id: string) => (id === 'word:c' ? undefined : { zh: id.slice(5), pinyin: 'p' })

  it('collects items without a Vietnamese meaning', () => {
    expect(topicSetBlanks(content, describe_)).toEqual([{ id: 'item:word:a', zh: 'a', pinyin: 'p' }])
  })

  it('asks for the Vietnamese name and description from their English, and applies them only when still blank', () => {
    const named = { ...content, icon: '色', name: { vi: '', en: 'Colors' }, description: { vi: 'Có rồi', en: 'Basic color words.' } }
    expect(topicSetBlanks(named, describe_).slice(0, 1)).toEqual([{ id: 'name', zh: '色', en: 'Colors' }])
    const { content: next, filled } = applyTopicSetFill(named, [{ id: 'name', vi: 'Màu sắc' }, { id: 'description', vi: 'ghi đè' }])
    expect(filled).toBe(1)
    expect(next.name).toEqual({ vi: 'Màu sắc', en: 'Colors' })
    expect(next.description.vi).toBe('Có rồi')
  })

  it('fills blank English meanings from the dictionary, keeping the Vietnamese', () => {
    const englishOf = (id: string) => ({ 'word:a': 'one', 'word:b': 'two' })[id]
    const withEnglish = { ...content, meanings: { 'word:b': { vi: 'đã có' }, 'word:c': { vi: 'ba', en: 'three' } } as never }
    expect(topicSetEnglishBlanks(withEnglish, englishOf)).toEqual(['word:a', 'word:b'])
    const { content: next, filled } = fillTopicSetEnglish(withEnglish, englishOf)
    expect(filled).toBe(2)
    expect(next.meanings).toEqual({ 'word:a': { vi: '', en: 'one' }, 'word:b': { vi: 'đã có', en: 'two' }, 'word:c': { vi: 'ba', en: 'three' } })
  })

  it('applies only to blank listed items', () => {
    const { content: next, filled } = applyTopicSetFill(content, [
      { id: 'item:word:a', vi: 'một' },
      { id: 'item:word:b', vi: 'ghi đè' },
      { id: 'item:word:zzz', vi: 'lạ' },
    ])
    expect(filled).toBe(1)
    expect(next.meanings).toEqual({ 'word:a': { vi: 'một' }, 'word:b': { vi: 'đã có' } })
  })
})

describe('chunkItems', () => {
  it('splits 450 items into 3 batches of at most 200', () => {
    const items = Array.from({ length: 450 }, (_, i) => ({ id: `i${i}`, zh: '我' }))
    expect(chunkItems(items).map((b) => b.length)).toEqual([200, 200, 50])
  })

  it('splits further when the total characters exceed the limit', () => {
    const items = Array.from({ length: 150 }, (_, i) => ({ id: `i${i}`, zh: '我', context: 'x'.repeat(300) }))
    const batches = chunkItems(items)
    expect(batches.length).toBeGreaterThan(1)
    for (const b of batches) expect(b.reduce((n, i) => n + i.zh.length + (i.context?.length ?? 0), 0)).toBeLessThanOrEqual(LIMITS.total)
    expect(batches.flat()).toHaveLength(150)
  })
})

describe('grammar', () => {
  const grammar = (): { fields: GrammarContent; examples: { key: string; example: GrammarContentExample }[] } => ({
    fields: {
      ...emptyGrammar(),
      word: '把',
      title: { vi: '', en: 'The 把 construction' },
      explanation: { vi: 'Đã có', en: 'Moves the object before the verb.' },
    },
    examples: [
      { key: 'k1', example: { tatoebaId: 1, zh: '把门关上。', author: 'a', translation: { vi: '', en: 'Close the door.' } } },
      { key: 'k2', example: { zh: '我把书看完了。', translation: { vi: 'Tôi đọc xong sách rồi.' } } },
      { key: 'k3', example: { zh: '他把车卖了。', translation: { vi: '' } } },
    ],
  })

  it('collects blank Vietnamese title, explanation and example translations', () => {
    expect(grammarBlanks(grammar())).toEqual([
      { id: 'title', zh: '把', en: 'The 把 construction' },
      { id: 'ex:k1', zh: '把门关上。', en: 'Close the door.' },
      { id: 'ex:k3', zh: '他把车卖了。' },
    ])
  })

  it('skips the title and explanation without a word or English text', () => {
    const g = grammar()
    expect(grammarBlanks({ ...g, fields: { ...g.fields, word: '' } }).map((i) => i.id)).toEqual(['ex:k1', 'ex:k3'])
    expect(grammarBlanks({ ...g, fields: { ...g.fields, title: { vi: '' } } }).map((i) => i.id)).toEqual(['ex:k1', 'ex:k3'])
  })

  it('fills only blank fields and keeps the English', () => {
    const g = grammar()
    const typed = { ...g, examples: g.examples.map((e) => (e.key === 'k3' ? { ...e, example: { ...e.example, translation: { vi: 'Giáo viên gõ' } } } : e)) }
    const { state, filled } = applyGrammarFill(typed, [
      { id: 'title', vi: 'Cấu trúc 把' },
      { id: 'explanation', vi: 'Không được ghi đè' },
      { id: 'ex:k1', vi: 'Đóng cửa lại.' },
      { id: 'ex:k3', vi: 'Không được ghi đè' },
      { id: 'ex:zz', vi: 'lạ' },
    ])
    expect(filled).toBe(2)
    expect(state.fields.title).toEqual({ vi: 'Cấu trúc 把', en: 'The 把 construction' })
    expect(state.fields.explanation.vi).toBe('Đã có')
    expect(state.examples[0]!.example.translation).toEqual({ vi: 'Đóng cửa lại.', en: 'Close the door.' })
    expect(state.examples[2]!.example.translation.vi).toBe('Giáo viên gõ')
  })
})

describe('courses', () => {
  const dlg = (): ReadingContent => ({
    ...emptyReading(),
    paragraphs: [{ sentences: [{ words: [{ text: '你好', pinyin: 'nǐ hǎo' }], translation: { vi: '' } }] }],
  })
  const course = (): CourseContent => ({
    title: { vi: 'K' },
    description: { vi: '' },
    level: null,
    chapters: [
      {
        id: 'c',
        title: { vi: 'C' },
        lessons: [
          {
            id: 'l1',
            title: { vi: 'B' },
            words: ['char:你', 'char:好', 'char:谢'] as never,
            meanings: { 'char:好': { vi: 'tốt' } } as never,
            grammar: [],
            sentences: [{ words: [{ text: '你好', pinyin: 'nǐ hǎo' }], translation: { vi: '' } }],
            dialogue: dlg(),
            questions: [],
          },
        ],
      },
    ],
  })
  const hanziOf = (id: string) => (id === 'char:谢' ? undefined : id.slice(5))

  it('lists a Korean lesson vocabulary with no meaning, and fills it without touching a given one', () => {
    const korean = {
      ...course(),
      language: 'ko' as const,
      chapters: [{ id: 'c', title: { vi: 'C' }, lessons: [{ id: 'k1', title: { vi: 'B' }, words: [], vocab: [{ text: '사과', meaning: { vi: '' } }, { text: '배', meaning: { vi: 'lê' } }], grammar: [], sentences: [{ words: [{ text: '사과를' }, { text: '먹어요' }], translation: { vi: '' } }], dialogue: null, questions: [] }] }],
    }
    const blanks = courseBlanks(korean, hanziOf)
    expect(blanks).toEqual([{ id: 'Lk1:v:사과', zh: '사과', word: true }, { id: 'Lk1:s0', zh: '사과를먹어요' }]) // a sentence drafted before spaces were kept
    const { content, filled } = applyCourseFill(korean, [{ id: 'Lk1:v:사과', vi: 'quả táo' }, { id: 'Lk1:v:배', vi: 'ghi đè' }])
    expect(filled).toBe(1)
    expect(content.chapters[0]!.lessons[0]!.vocab).toEqual([{ text: '사과', meaning: { vi: 'quả táo' } }, { text: '배', meaning: { vi: 'lê' } }])
  })

  it('sends no empty vocabulary row and each Korean word once, and keeps the spaces of a Korean sentence', () => {
    const korean = {
      ...course(),
      language: 'ko' as const,
      chapters: [{ id: 'c', title: { vi: 'C' }, lessons: [{ id: 'k1', title: { vi: 'B' }, words: [], vocab: [{ text: '', meaning: { vi: '' } }, { text: '배', meaning: { vi: '' } }, { text: '배', meaning: { vi: '' } }], grammar: [], sentences: [{ words: [{ text: '저는' }, { text: ' ' }, { text: '학생이에요' }, { text: '.' }], translation: { vi: '' } }], dialogue: null, questions: [] }] }],
    }
    expect(courseBlanks(korean, hanziOf)).toEqual([{ id: 'Lk1:v:배', zh: '배', word: true }, { id: 'Lk1:s0', zh: '저는 학생이에요.' }])
  })

  it('lists blank meanings, translations and dialogue blanks, skipping filled and unknown words', () => {
    expect(courseBlanks(course(), hanziOf).map((i) => i.id)).toEqual([
      'Ll1:w:char:你',
      'Ll1:s0',
      'Ll1:d:p0-0:w0',
      'Ll1:d:p0-0:t',
    ])
  })

  it('fills blanks, keeps typed text and the lesson key order', () => {
    const { content, filled } = applyCourseFill(course(), [
      { id: 'Ll1:w:char:你', vi: 'bạn' },
      { id: 'Ll1:w:char:好', vi: 'ĐÈ' },
      { id: 'Ll1:s0', vi: 'Xin chào' },
      { id: 'Ll1:d:p0-0:t', vi: 'Chào' },
    ])
    const lesson = content.chapters[0]!.lessons[0]!
    expect(filled).toBe(3)
    expect(lesson.meanings).toEqual({ 'char:好': { vi: 'tốt' }, 'char:你': { vi: 'bạn' } })
    expect(lesson.sentences[0]!.translation.vi).toBe('Xin chào')
    expect(lesson.dialogue?.paragraphs[0]!.sentences[0]!.translation.vi).toBe('Chào')
    expect(Object.keys(lesson)).toEqual(['id', 'title', 'words', 'meanings', 'grammar', 'sentences', 'dialogue', 'questions'])
  })
})
