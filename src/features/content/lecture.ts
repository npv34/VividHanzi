import { isHangulWritable } from '../dictionary/hangulStrokes.ts'
import { isRecord } from '../../lib/guards.ts'
import { splitSyllables } from '../../lib/tones.ts'
import { parseLocalizedText, pickLocalized } from './localized.ts'
import { hasDuplicateOptions, parseQuestion, type LessonQuestion } from './question.ts'
import { wordPinyinProblem } from './reading.ts'
import type { LocalizedText } from './types.ts'
import type { LanguagePack } from '../../languages/types.ts'

const HAN = /\p{Script=Han}/u
const hanCount = (text: string) => Array.from(text).filter((character) => HAN.test(character)).length

export interface LectureExample {
  zh: string
  pinyin: string
  meaning?: LocalizedText
  /** What the teacher says about this example. */
  note?: LocalizedText
}
export type SayBlock = { type: 'say'; text: LocalizedText; examples: LectureExample[]; repeat?: true; strokes?: true }
export type AskBlock = { type: 'ask'; question: LessonQuestion; listen?: string; explain?: LocalizedText }
export type LectureBlock = SayBlock | AskBlock

export const LECTURE_LIMITS = { blocks: 30, text: 600, examples: 4, zh: 40, note: 400 } as const

/** A letter and its marks as one character: text pasted from a PDF often has them apart, and the voice then reports half a letter. */
function parseText(value: unknown): LocalizedText | null {
  const text = parseLocalizedText(value)
  return text && { vi: text.vi.normalize('NFC'), ...(text.en !== undefined && { en: text.en.normalize('NFC') }) }
}

function parseExample(value: unknown): LectureExample | null {
  if (!isRecord(value) || typeof value.zh !== 'string' || typeof value.pinyin !== 'string') return null
  const meaning = value.meaning === undefined ? null : parseText(value.meaning)
  const note = parseText(value.note)
  return { zh: value.zh, pinyin: value.pinyin, ...(meaning && { meaning }), ...(note && pickLocalized(note, 'vi') && { note }) }
}

function parseBlock(value: unknown): LectureBlock | null {
  if (!isRecord(value)) return null
  if (value.type === 'say') {
    const text = parseText(value.text)
    if (!text) return null
    const examples = (Array.isArray(value.examples) ? value.examples : []).map(parseExample).filter((e): e is LectureExample => e !== null)
    return { type: 'say', text, examples, ...(value.repeat === true && { repeat: true as const }), ...(value.strokes === true && { strokes: true as const }) }
  }
  if (value.type === 'ask') {
    const question = parseQuestion(value.question)
    if (!question) return null
    const explain = value.explain === undefined ? null : parseLocalizedText(value.explain)
    return { type: 'ask', question, ...(typeof value.listen === 'string' && value.listen !== '' && { listen: value.listen }), ...(explain && { explain }) }
  }
  return null
}

/** Malformed blocks are dropped; undefined when none is left. */
export function parseLecture(value: unknown): LectureBlock[] | undefined {
  if (!Array.isArray(value)) return undefined
  const blocks = value.map(parseBlock).filter((block): block is LectureBlock => block !== null)
  return blocks.length > 0 ? blocks : undefined
}

const longest = (text: LocalizedText | undefined) => Math.max(text?.vi.length ?? 0, text?.en?.length ?? 0)
const noVi = (text: LocalizedText | undefined) => text === undefined || text.vi.trim() === ''

function blockErrors(block: LectureBlock, other: LanguagePack | null): string[] {
  const errors: string[] = []
  if (block.type === 'say') {
    if (noVi(block.text)) errors.push('thiếu lời giảng tiếng Việt')
    if (longest(block.text) > LECTURE_LIMITS.text) errors.push(`lời giảng quá ${LECTURE_LIMITS.text} ký tự`)
    if (block.examples.length > LECTURE_LIMITS.examples) errors.push(`quá ${LECTURE_LIMITS.examples} ví dụ`)
    block.examples.forEach((example, i) => {
      const at = `ví dụ ${i + 1}`
      if (other) {
        if (example.zh.trim() === '') errors.push(`${at} thiếu câu ví dụ`)
        const problem = other.wordProblem({ text: example.zh })
        if (problem) errors.push(`${at}: ${problem}`)
      } else if (hanCount(example.zh) === 0) errors.push(`${at} thiếu chữ Hán`)
      if (example.zh.length > LECTURE_LIMITS.zh) errors.push(`${at} quá ${LECTURE_LIMITS.zh} ký tự`)
      if (longest(example.note) > LECTURE_LIMITS.note) errors.push(`${at} có lời giảng quá ${LECTURE_LIMITS.note} ký tự`)
      const problem = other ? null : wordPinyinProblem({ text: example.zh, pinyin: example.pinyin })
      if (problem === 'missing') errors.push(`${at} thiếu pinyin`)
      if (problem === 'mismatch') errors.push(`${at} có ${hanCount(example.zh)} chữ Hán nhưng pinyin có ${splitSyllables(example.pinyin).length} âm tiết`)
    })
    if (block.repeat && block.examples.length === 0) errors.push('đọc theo cần ít nhất một ví dụ')
    const firstZh = block.examples[0]?.zh.trim() ?? ''
    // Korean: one Hangul letter or block, whose strokes the app makes (hangulStrokes.ts)
    if (block.strokes && other && !isHangulWritable(firstZh)) errors.push('cách viết cần ví dụ đầu đúng một chữ cái hoặc một khối Hangul')
    else if (block.strokes && !other && hanCount(firstZh) !== 1) errors.push('cách viết cần ví dụ đầu đúng một chữ Hán')
  } else {
    const { question, listen } = block
    if (noVi(question.prompt) || question.options.some(noVi)) errors.push('câu đố thiếu nội dung tiếng Việt')
    if (hasDuplicateOptions(question)) errors.push('hai lựa chọn trùng nhau')
    if (listen !== undefined && other && (listen.trim() === '' || listen.length > LECTURE_LIMITS.zh)) errors.push(`phần nghe cần nội dung, tối đa ${LECTURE_LIMITS.zh} ký tự`)
    if (listen !== undefined && !other && (hanCount(listen) === 0 || listen.length > LECTURE_LIMITS.zh)) errors.push(`phần nghe cần chữ Hán, tối đa ${LECTURE_LIMITS.zh} ký tự`)
  }
  return errors
}

/** Without a pack, or with the Chinese one, the examples are Chinese with pinyin. */
export function lectureErrors(blocks: readonly LectureBlock[], pack?: LanguagePack): string[] {
  const other = pack && pack.code !== 'zh' ? pack : null
  const errors = blocks.length > LECTURE_LIMITS.blocks ? [`quá ${LECTURE_LIMITS.blocks} khối`] : []
  blocks.forEach((block, i) => errors.push(...blockErrors(block, other).map((error) => `khối ${i + 1}: ${error}`)))
  return errors
}
