import { isRecord } from '../../lib/guards.ts'
import { splitSyllables } from '../../lib/tones.ts'
import type { Reading, ReadingParagraph, ReadingSentence, ReadingWord } from '../readings/types.ts'
import { parseLocalizedText, pickLocalized } from './localized.ts'
import type { ContentLanguage, LocalizedText } from './types.ts'
import type { LanguagePack } from '../../languages/types.ts'

const HAN = /\p{Script=Han}/u

export interface ReadingContentWord {
  text: string
  pinyin?: string
  meaning?: LocalizedText
  /** Korean: the lesson vocabulary word this one is a form of (사과를 → 사과). */
  base?: string
}

export interface ReadingContentSentence {
  words: ReadingContentWord[]
  translation: LocalizedText
}

export interface ReadingContentParagraph {
  speaker?: ReadingContentSentence
  sentences: ReadingContentSentence[]
}

export interface ReadingContent {
  title: ReadingContentSentence
  level: number | null
  tags: string[]
  book?: string
  unit?: string
  position?: number
  paragraphs: ReadingContentParagraph[]
  questions: ReadingContentSentence[]
  vocabulary: ReadingContentWord[]
  /** The voice of each dialogue speaker, by name; unset ones alternate female and male. */
  speakers?: Record<string, 'female' | 'male'>
}

export function emptyReading(): ReadingContent {
  return {
    title: { words: [], translation: { vi: '' } },
    level: null,
    tags: [],
    paragraphs: [],
    questions: [],
    vocabulary: [],
  }
}

export function parseWord(value: unknown): ReadingContentWord | null {
  if (!isRecord(value) || typeof value.text !== 'string') return null
  const word: ReadingContentWord = { text: value.text }
  if (value.pinyin !== undefined) {
    if (typeof value.pinyin !== 'string') return null
    if (value.pinyin !== '') word.pinyin = value.pinyin
  }
  if (value.meaning !== undefined) {
    const meaning = parseLocalizedText(value.meaning)
    if (!meaning) return null
    word.meaning = meaning
  }
  if (typeof value.base === 'string' && value.base !== '') word.base = value.base
  return word
}

function parseWords(value: unknown): ReadingContentWord[] {
  return Array.isArray(value) ? value.map(parseWord).filter((word): word is ReadingContentWord => word !== null) : []
}

function parseSentence(value: unknown): ReadingContentSentence | null {
  if (!isRecord(value) || !Array.isArray(value.words)) return null
  const translation = parseLocalizedText(value.translation)
  if (!translation) return null
  return { words: parseWords(value.words), translation }
}

function parseSentences(value: unknown): ReadingContentSentence[] {
  return Array.isArray(value)
    ? value.map(parseSentence).filter((sentence): sentence is ReadingContentSentence => sentence !== null)
    : []
}

function parseParagraph(value: unknown): ReadingContentParagraph | null {
  if (!isRecord(value) || !Array.isArray(value.sentences)) return null
  const speaker = value.speaker === undefined ? null : parseSentence(value.speaker)
  return { ...(speaker && { speaker }), sentences: parseSentences(value.sentences) }
}

function validLevel(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 6 ? value : null
}

/** Structure only: never rejects content for a missing `vi`. Malformed words, sentences and paragraphs are dropped. */
export function parseReadingContent(data: unknown): ReadingContent | null {
  if (!isRecord(data)) return null
  const title = parseSentence(data.title)
  if (!title || !Array.isArray(data.paragraphs)) return null
  const level = validLevel(data.level)
  return {
    title,
    level,
    tags: Array.isArray(data.tags) ? data.tags.filter((tag): tag is string => typeof tag === 'string') : [],
    ...(typeof data.book === 'string' && { book: data.book }),
    ...(typeof data.unit === 'string' && { unit: data.unit }),
    ...(typeof data.position === 'number' && { position: data.position }),
    paragraphs: data.paragraphs.map(parseParagraph).filter((paragraph): paragraph is ReadingContentParagraph => paragraph !== null),
    questions: parseSentences(data.questions),
    vocabulary: parseWords(data.vocabulary),
    ...speakersOf(data.speakers),
  }
}

/** Only names with 'female' or 'male'; nothing when there is none. */
function speakersOf(value: unknown): { speakers?: Record<string, 'female' | 'male'> } {
  if (!isRecord(value)) return {}
  const speakers = Object.fromEntries(Object.entries(value).filter((entry): entry is [string, 'female' | 'male'] => entry[1] === 'female' || entry[1] === 'male'))
  return Object.keys(speakers).length > 0 ? { speakers } : {}
}

/** Pinyin as the reader needs it: one syllable per hanzi, plus "r" for an erhua 儿. */
export function wordPinyinProblem(word: ReadingContentWord): 'missing' | 'mismatch' | null {
  const hanzi = Array.from(word.text).filter((character) => HAN.test(character)).length
  const syllables = splitSyllables(word.pinyin ?? '').length
  if (syllables === 0) return hanzi === 0 ? null : 'missing'
  return syllables === hanzi ? null : 'mismatch'
}

function hasHan(sentence: ReadingContentSentence): boolean {
  return sentence.words.some((word) => HAN.test(word.text))
}

function isBlank(text: LocalizedText | undefined): boolean {
  return text === undefined || text.vi.trim() === ''
}

/** Without a pack, or with the Chinese one, the reading is Chinese (readings are). */
export function validateReading(content: ReadingContent, pack?: LanguagePack): { errors: string[]; warnings: string[] } {
  const errors: string[] = []
  const warnings: string[] = []
  const other = pack && pack.code !== 'zh' ? pack : null
  const checkWord = (word: ReadingContentWord, vocabulary: boolean) => {
    if (other) {
      const problem = other.wordProblem(word)
      if (problem) errors.push(problem)
      return
    }
    const problem = wordPinyinProblem(word)
    if (problem === 'missing') {
      errors.push(vocabulary ? `Từ mới "${word.text}" thiếu pinyin` : `"${word.text}" thiếu pinyin`)
    } else if (problem === 'mismatch') {
      const hanzi = Array.from(word.text).filter((character) => HAN.test(character)).length
      errors.push(`"${word.text}" có ${hanzi} chữ Hán nhưng pinyin có ${splitSyllables(word.pinyin ?? '').length} âm tiết`)
    }
  }
  if (other ? content.title.words.every((word) => word.text.trim() === '') : !hasHan(content.title)) {
    errors.push(other ? 'Thiếu tiêu đề' : 'Thiếu tiêu đề tiếng Trung')
  }
  if (isBlank(content.title.translation)) errors.push('Thiếu bản dịch tiếng Việt của tiêu đề')
  if (content.paragraphs.length === 0) errors.push('Cần ít nhất một đoạn')
  content.title.words.forEach((word) => checkWord(word, false))
  content.paragraphs.forEach((paragraph, p) => {
    if (paragraph.sentences.length === 0) errors.push(`Đoạn ${p + 1} chưa có câu nào`)
    paragraph.speaker?.words.forEach((word) => checkWord(word, false))
    paragraph.sentences.forEach((sentence, s) => {
      if (isBlank(sentence.translation)) errors.push(`Đoạn ${p + 1} câu ${s + 1} thiếu bản dịch tiếng Việt`)
      sentence.words.forEach((word) => checkWord(word, false))
    })
  })
  content.questions.forEach((question) => question.words.forEach((word) => checkWord(word, false)))
  content.vocabulary.forEach((word) => checkWord(word, true))

  const glossed = [
    ...content.title.words,
    ...content.paragraphs.flatMap((paragraph) => [
      ...(paragraph.speaker?.words ?? []),
      ...paragraph.sentences.flatMap((sentence) => sentence.words),
    ]),
    ...content.vocabulary,
  ]
  const noMeaning = glossed.filter((word) => word.pinyin !== undefined && word.pinyin.trim() !== '' && isBlank(word.meaning)).length
  if (noMeaning > 0) warnings.push(`${noMeaning} từ chưa có nghĩa tiếng Việt`)
  const noQuestion = content.questions.filter((question) => isBlank(question.translation)).length
  if (noQuestion > 0) warnings.push(`${noQuestion} câu hỏi chưa có bản dịch tiếng Việt`)
  const noSpeaker = content.paragraphs.filter((paragraph) => paragraph.speaker && isBlank(paragraph.speaker.translation)).length
  if (noSpeaker > 0) warnings.push(`${noSpeaker} người nói chưa có bản dịch tiếng Việt`)
  return { errors, warnings }
}

export function toWord(word: ReadingContentWord, language: ContentLanguage): ReadingWord {
  const meaning = pickLocalized(word.meaning, language)
  return {
    text: word.text,
    ...(word.pinyin !== undefined && { pinyin: word.pinyin }),
    ...(meaning !== '' && { meaning }),
  }
}

function toSentence(sentence: ReadingContentSentence, language: ContentLanguage): ReadingSentence {
  return {
    words: sentence.words.map((word) => toWord(word, language)),
    translation: pickLocalized(sentence.translation, language),
  }
}

export function toReading(content: ReadingContent, language: ContentLanguage): Reading {
  return {
    ...(content.book !== undefined && { book: content.book }),
    ...(content.level !== null && { level: content.level }),
    ...(content.unit !== undefined && { unit: content.unit }),
    ...(content.position !== undefined && { position: content.position }),
    ...(content.tags.length > 0 && { tags: content.tags }),
    title: toSentence(content.title, language),
    paragraphs: content.paragraphs.map(
      (paragraph): ReadingParagraph => ({
        ...(paragraph.speaker && { speaker: toSentence(paragraph.speaker, language) }),
        sentences: paragraph.sentences.map((sentence) => toSentence(sentence, language)),
      }),
    ),
    ...(content.questions.length > 0 && { questions: content.questions.map((question) => toSentence(question, language)) }),
    ...(content.vocabulary.length > 0 && { vocabulary: content.vocabulary.map((word) => toWord(word, language)) }),
  }
}

function fromLegacyWord(word: ReadingWord): ReadingContentWord {
  return {
    text: word.text,
    ...(word.pinyin !== undefined && { pinyin: word.pinyin }),
    ...(word.meaning !== undefined && word.meaning !== '' && { meaning: { vi: '', en: word.meaning } }),
  }
}

function fromLegacySentence(sentence: ReadingSentence): ReadingContentSentence {
  return { words: sentence.words.map(fromLegacyWord), translation: { vi: '', en: sentence.translation } }
}

/** A reading from the old JSON format: its texts are English, the Vietnamese is still to write. */
export function fromLegacyReading(reading: Reading): ReadingContent {
  return {
    title: fromLegacySentence(reading.title),
    level: validLevel(reading.level),
    tags: [],
    ...(reading.book !== undefined && { book: reading.book }),
    ...(reading.unit !== undefined && { unit: reading.unit }),
    ...(reading.position !== undefined && { position: reading.position }),
    paragraphs: reading.paragraphs.map((paragraph) => ({
      ...(paragraph.speaker && { speaker: fromLegacySentence(paragraph.speaker) }),
      sentences: paragraph.sentences.map(fromLegacySentence),
    })),
    questions: (reading.questions ?? []).map(fromLegacySentence),
    vocabulary: (reading.vocabulary ?? []).map(fromLegacyWord),
  }
}
