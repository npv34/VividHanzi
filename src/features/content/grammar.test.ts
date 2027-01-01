import { describe, expect, it } from 'vitest'
import {
  emptyGrammar,
  parseGrammarContent,
  toGrammarNote,
  validateGrammar,
  type GrammarContent,
} from './grammar.ts'

const full: GrammarContent = {
  word: '了',
  pinyin: 'le',
  alsoShownOn: ['啦'],
  title: { vi: 'Hoàn thành', en: 'Completion' },
  pattern: 'Động từ + 了',
  explanation: { vi: 'Giải thích', en: 'Explanation' },
  examples: [
    { tatoebaId: 12, zh: '我吃了。', author: 'someone', translation: { vi: 'Tôi đã ăn.', en: 'I ate.' } },
    { zh: '他走了。', translation: { vi: 'Anh ấy đi rồi.' } },
  ],
  reference: { title: 'Wiki', url: 'https://example.com' },
}

function valid(): GrammarContent {
  return {
    ...emptyGrammar(),
    word: '了',
    pinyin: 'le',
    title: { vi: 'T' },
    pattern: 'V + 了',
    explanation: { vi: 'E' },
    examples: [{ zh: '他走了。', translation: { vi: 'Anh ấy đi.' } }],
  }
}

describe('emptyGrammar', () => {
  it('is blank', () => {
    expect(emptyGrammar()).toEqual({
      word: '',
      pinyin: '',
      alsoShownOn: [],
      title: { vi: '' },
      pattern: '',
      explanation: { vi: '' },
      examples: [],
      reference: null,
    })
  })
})

describe('parseGrammarContent', () => {
  it('keeps a complete record as is', () => {
    expect(parseGrammarContent(JSON.parse(JSON.stringify(full)))).toEqual(full)
  })

  it('drops malformed examples', () => {
    const parsed = parseGrammarContent({
      ...full,
      examples: [full.examples[1], { zh: 1 }, null, { zh: 'x' }, { tatoebaId: 'a', zh: 'x', author: 'a', translation: { vi: '' } }],
    })
    expect(parsed?.examples).toEqual([full.examples[1]])
  })

  it('still parses with a missing vi text (that is a validation matter)', () => {
    const parsed = parseGrammarContent({ ...full, title: { vi: '' }, explanation: { vi: '' } })
    expect(parsed?.title).toEqual({ vi: '' })
  })

  it('returns null for bad structure', () => {
    expect(parseGrammarContent(null)).toBeNull()
    expect(parseGrammarContent({ ...full, word: 1 })).toBeNull()
    expect(parseGrammarContent({ ...full, pinyin: undefined })).toBeNull()
    expect(parseGrammarContent({ ...full, pattern: null })).toBeNull()
    expect(parseGrammarContent({ ...full, title: 'x' })).toBeNull()
    expect(parseGrammarContent({ ...full, explanation: {} })).toBeNull()
  })

  it('defaults alsoShownOn and nulls a bad reference', () => {
    expect(parseGrammarContent({ ...full, alsoShownOn: undefined })?.alsoShownOn).toEqual([])
    expect(parseGrammarContent({ ...full, reference: { title: 'x' } })?.reference).toBeNull()
    expect(parseGrammarContent({ ...full, reference: undefined })?.reference).toBeNull()
  })
})

describe('validateGrammar', () => {
  it('accepts minimal valid content', () => {
    expect(validateGrammar(valid())).toEqual({ errors: [], warnings: [] })
  })

  it('reports every blank field', () => {
    const { errors } = validateGrammar(emptyGrammar())
    expect(errors).toEqual([
      'Thiếu từ',
      'Thiếu pinyin',
      'Thiếu tiêu đề tiếng Việt',
      'Thiếu mẫu câu',
      'Thiếu giải thích tiếng Việt',
      'Cần ít nhất một ví dụ',
    ])
  })

  it('a Korean note needs no pinyin, and its examples use one of its forms', () => {
    const note = { ...valid(), word: '은/는', pinyin: '', examples: [{ zh: '저는 학생이에요.', translation: { vi: 'Tôi là học sinh.' } }] }
    expect(validateGrammar(note).errors).toEqual([])
    expect(validateGrammar({ ...note, examples: [{ zh: '가요.', translation: { vi: 'Đi.' } }] }).errors).toEqual(['Ví dụ 1 không chứa "은/는"'])
  })

  it('treats whitespace as blank', () => {
    const content = { ...valid(), word: ' ', title: { vi: '  ' } }
    expect(validateGrammar(content).errors).toContain('Thiếu từ')
    expect(validateGrammar(content).errors).toContain('Thiếu tiêu đề tiếng Việt')
  })

  it('only warns for a Tatoeba example without vi', () => {
    const content = valid()
    content.examples.push({ tatoebaId: 1, zh: '他走了。', author: 'a', translation: { vi: '', en: 'He left.' } })
    expect(validateGrammar(content)).toEqual({ errors: [], warnings: ['1 ví dụ Tatoeba chưa có bản dịch tiếng Việt'] })
  })

  it('errors for a handwritten example without vi, counting from 1', () => {
    const content = valid()
    content.examples.push({ zh: '他走了。', translation: { vi: ' ' } })
    expect(validateGrammar(content).errors).toEqual(['Ví dụ 2 thiếu bản dịch tiếng Việt'])
  })

  it('warns when the pinyin is not toneless lowercase', () => {
    const warning = 'Pinyin nên viết không dấu, chữ thường (vd. "sui ran")'
    expect(validateGrammar({ ...valid(), pinyin: 'Suī rán' }).warnings).toEqual([warning])
    expect(validateGrammar({ ...valid(), pinyin: 'sui  ran' }).warnings).toEqual([warning])
    expect(validateGrammar({ ...valid(), pinyin: ' sui ran ' }).warnings).toEqual([])
  })

  it('errors for an unfinished or non-http(s) reference', () => {
    const incomplete = 'Liên kết tham khảo cần cả tiêu đề và URL'
    const invalid = 'URL tham khảo phải bắt đầu bằng http:// hoặc https://'
    expect(validateGrammar({ ...valid(), reference: { title: 'Wiki', url: ' ' } }).errors).toEqual([incomplete])
    expect(validateGrammar({ ...valid(), reference: { title: '', url: 'https://x.com' } }).errors).toEqual([incomplete])
    expect(validateGrammar({ ...valid(), reference: { title: 'Wiki', url: 'example.com' } }).errors).toEqual([invalid])
    expect(validateGrammar({ ...valid(), reference: { title: '', url: '' } }).errors).toEqual([])
    expect(validateGrammar({ ...valid(), reference: { title: 'Wiki', url: ' HTTPS://x.com ' } }).errors).toEqual([])
  })

  it('requires the word in each example, or a word of alsoShownOn', () => {
    const content = valid()
    content.examples.push({ zh: '我很好。', translation: { vi: 'ok' } })
    expect(validateGrammar(content).errors).toEqual(['Ví dụ 2 không chứa "了"'])
    content.alsoShownOn = ['很']
    expect(validateGrammar(content).errors).toEqual([])
  })
})

describe('toGrammarNote', () => {
  it('uses the chosen language, falling back to vi when it is missing', () => {
    const content: GrammarContent = { ...full, title: { vi: 'Hoàn thành', en: 'Completion' }, explanation: { vi: 'Giải thích' } }
    const note = toGrammarNote('x', content, 'en')
    expect(note.title).toBe('Completion')
    expect(note.explanation).toBe('Giải thích')
  })

  it('maps to the display shape, falling back to en', () => {
    const content: GrammarContent = {
      ...full,
      title: { vi: '', en: 'Completion' },
    }
    const note = toGrammarNote('le-completion', content, 'vi')
    expect(note.id).toBe('le-completion')
    expect(note.title).toBe('Completion')
    expect(note.explanation).toBe('Giải thích')
    expect(note.alsoShownOn).toEqual(['啦'])
    expect(note.examples).toEqual([
      { zh: '我吃了。', translation: 'Tôi đã ăn.', tatoeba: { id: 12, author: 'someone' } },
      { zh: '他走了。', translation: 'Anh ấy đi rồi.', tatoeba: null },
    ])
    expect(note.reference).toEqual(full.reference)
  })

  it('normalises the pinyin and trims the words', () => {
    const note = toGrammarNote('x', { ...valid(), word: ' 虽然 ', pinyin: 'Suī  Rán ', alsoShownOn: [' 但是 '] }, 'vi')
    expect(note.pinyin).toBe('sui ran')
    expect(note.word).toBe('虽然')
    expect(note.alsoShownOn).toEqual(['但是'])
  })

  it('omits an empty alsoShownOn', () => {
    expect('alsoShownOn' in toGrammarNote('x', valid(), 'vi')).toBe(false)
  })

  it('drops a reference that is not an http(s) link with a title', () => {
    const note = (reference: GrammarContent['reference']) => toGrammarNote('x', { ...valid(), reference }, 'vi').reference
    expect(note({ title: 'Wiki', url: 'javascript:alert(1)' })).toBeNull()
    expect(note({ title: 'Wiki', url: ' JavaScript:alert(1)' })).toBeNull()
    expect(note({ title: 'Wiki', url: 'example.com' })).toBeNull()
    expect(note({ title: ' ', url: 'https://example.com' })).toBeNull()
    expect(note({ title: 'Wiki', url: '' })).toBeNull()
    expect(note({ title: 'Wiki', url: 'https://example.com/le' })).toEqual({ title: 'Wiki', url: 'https://example.com/le' })
    expect(note({ title: 'Wiki', url: 'HTTP://example.com' })).toEqual({ title: 'Wiki', url: 'HTTP://example.com' })
  })
})
