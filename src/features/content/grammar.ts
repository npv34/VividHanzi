import { isRecord } from '../../lib/guards.ts'
import { removeToneMarks } from '../../lib/pinyin.ts'
import { HANGUL } from '../../languages/script.ts'
import { formsOf } from '../grammar/grammar.ts'
import type { GrammarNote } from '../grammar/types.ts'
import { parseLocalizedText, pickLocalized } from './localized.ts'
import type { ContentLanguage, LocalizedText } from './types.ts'

/** A Tatoeba sentence is recognised by the presence of the `tatoebaId` key (as in SQL content_missing_vi). */
export type GrammarContentExample =
  | { tatoebaId: number; zh: string; author: string; translation: LocalizedText }
  | { zh: string; translation: LocalizedText }

export interface GrammarContent {
  word: string
  pinyin: string
  alsoShownOn: string[]
  title: LocalizedText
  pattern: string
  explanation: LocalizedText
  examples: GrammarContentExample[]
  reference: { title: string; url: string } | null
}

export function emptyGrammar(): GrammarContent {
  return {
    word: '',
    pinyin: '',
    alsoShownOn: [],
    title: { vi: '' },
    pattern: '',
    explanation: { vi: '' },
    examples: [],
    reference: null,
  }
}

function parseExample(value: unknown): GrammarContentExample | null {
  if (!isRecord(value) || typeof value.zh !== 'string') return null
  const translation = parseLocalizedText(value.translation)
  if (!translation) return null
  if ('tatoebaId' in value) {
    if (typeof value.tatoebaId !== 'number' || typeof value.author !== 'string') return null
    return { tatoebaId: value.tatoebaId, zh: value.zh, author: value.author, translation }
  }
  return { zh: value.zh, translation }
}

/** Structure only: never rejects content for a missing `vi`. Malformed examples are dropped. */
export function parseGrammarContent(data: unknown): GrammarContent | null {
  if (!isRecord(data)) return null
  if (typeof data.word !== 'string' || typeof data.pinyin !== 'string' || typeof data.pattern !== 'string') return null
  const title = parseLocalizedText(data.title)
  const explanation = parseLocalizedText(data.explanation)
  if (!title || !explanation) return null
  const alsoShownOn = Array.isArray(data.alsoShownOn)
    ? data.alsoShownOn.filter((word): word is string => typeof word === 'string')
    : []
  const examples = Array.isArray(data.examples)
    ? data.examples.map(parseExample).filter((example): example is GrammarContentExample => example !== null)
    : []
  const reference =
    isRecord(data.reference) && typeof data.reference.title === 'string' && typeof data.reference.url === 'string'
      ? { title: data.reference.title, url: data.reference.url }
      : null
  return { word: data.word, pinyin: data.pinyin, alsoShownOn, title, pattern: data.pattern, explanation, examples, reference }
}

/** Pinyin as the learner app matches it: toneless, lowercase, single-spaced. */
export function normalizePinyin(pinyin: string): string {
  return removeToneMarks(pinyin).toLowerCase().trim().replace(/\s+/g, ' ')
}

export function validateGrammar(content: GrammarContent): { errors: string[]; warnings: string[] } {
  const errors: string[] = []
  const warnings: string[] = []
  if (content.word.trim() === '') errors.push('Thiếu từ')
  if (content.pinyin.trim() === '' && !HANGUL.test(content.word)) errors.push('Thiếu pinyin')
  if (content.title.vi.trim() === '') errors.push('Thiếu tiêu đề tiếng Việt')
  if (content.pattern.trim() === '') errors.push('Thiếu mẫu câu')
  if (content.explanation.vi.trim() === '') errors.push('Thiếu giải thích tiếng Việt')
  if (content.examples.length === 0) errors.push('Cần ít nhất một ví dụ')
  const pinyin = content.pinyin.trim()
  if (pinyin !== '' && pinyin !== normalizePinyin(pinyin)) {
    warnings.push('Pinyin nên viết không dấu, chữ thường (vd. "sui ran")')
  }
  const referenceTitle = content.reference?.title.trim() ?? ''
  const referenceUrl = content.reference?.url.trim() ?? ''
  if ((referenceTitle === '') !== (referenceUrl === '')) {
    errors.push('Liên kết tham khảo cần cả tiêu đề và URL')
  } else if (referenceUrl !== '' && !/^https?:\/\//i.test(referenceUrl)) {
    errors.push('URL tham khảo phải bắt đầu bằng http:// hoặc https://')
  }
  const words = [content.word, ...(HANGUL.test(content.word) ? formsOf(content.word) : []), ...content.alsoShownOn].filter((word) => word !== '')
  let tatoebaMissing = 0
  content.examples.forEach((example, index) => {
    const viMissing = example.translation.vi.trim() === ''
    if ('tatoebaId' in example) {
      if (viMissing) tatoebaMissing += 1
    } else if (viMissing) {
      errors.push(`Ví dụ ${index + 1} thiếu bản dịch tiếng Việt`)
    }
    if (content.word !== '' && !words.some((word) => example.zh.includes(word))) {
      errors.push(`Ví dụ ${index + 1} không chứa "${content.word}"`)
    }
  })
  if (tatoebaMissing > 0) warnings.push(`${tatoebaMissing} ví dụ Tatoeba chưa có bản dịch tiếng Việt`)
  return { errors, warnings }
}

/**
 * The reference as a link learners may follow: only an http(s) URL with a
 * title. Anything else (e.g. `javascript:`, stored through a direct RPC call,
 * or a half-filled draft) is dropped.
 */
export function linkableReference(reference: GrammarContent['reference']): GrammarContent['reference'] {
  if (!reference || reference.title.trim() === '' || !/^https?:\/\//i.test(reference.url.trim())) return null
  return reference
}

export function toGrammarNote(slug: string, content: GrammarContent, language: ContentLanguage): GrammarNote {
  return {
    id: slug,
    word: content.word.trim(),
    pinyin: normalizePinyin(content.pinyin),
    ...(content.alsoShownOn.length > 0 ? { alsoShownOn: content.alsoShownOn.map((word) => word.trim()) } : {}),
    title: pickLocalized(content.title, language),
    pattern: content.pattern,
    explanation: pickLocalized(content.explanation, language),
    examples: content.examples.map((example) => ({
      zh: example.zh,
      translation: pickLocalized(example.translation, language),
      tatoeba: 'tatoebaId' in example ? { id: example.tatoebaId, author: example.author } : null,
    })),
    reference: linkableReference(content.reference),
  }
}
