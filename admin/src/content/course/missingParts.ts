/**
 * The parts of a lesson "AI hoàn thiện khoá" can fill when they are empty
 * (docs/superpowers/specs/2026-12-20-complete-missing-parts-design.md).
 */
import type { LessonContent } from '../../../../src/features/content/course.ts'
import { withMissingBases } from './missingBases.ts'

export type PartId = 'vocab' | 'sentences' | 'dialogue'
export const PART_IDS: PartId[] = ['vocab', 'sentences', 'dialogue']
const PART_NAMES: Record<PartId, string> = { vocab: 'từ mới', sentences: 'câu mẫu', dialogue: 'hội thoại' }

const hasLecture = (lesson: LessonContent) => (lesson.lecture?.length ?? 0) > 0
const vocabCount = (lesson: LessonContent, korean: boolean) => (korean ? (lesson.vocab?.length ?? 0) : lesson.words.length)

const isEmpty = (lesson: LessonContent, part: PartId, korean: boolean) =>
  part === 'vocab' ? vocabCount(lesson, korean) === 0 : part === 'sentences' ? lesson.sentences.length === 0 : lesson.dialogue === null

/** The empty parts; none for a lesson that is only a lecture. */
export function missingParts(lesson: LessonContent, korean: boolean): PartId[] {
  if (hasLecture(lesson) && vocabCount(lesson, korean) === 0) return []
  return PART_IDS.filter((part) => isEmpty(lesson, part, korean))
}

export const needsLecture = (lesson: LessonContent): boolean => !hasLecture(lesson)

/** `now` with the parts of `need` it still lacks taken from `made`; the new dialogue brings its questions. */
export function mergeMissing(now: LessonContent, made: LessonContent, need: PartId[]): { lesson: LessonContent; added: PartId[] } {
  const korean = now.vocab !== undefined || made.vocab !== undefined
  const added = need.filter((part) => isEmpty(now, part, korean) && !isEmpty(made, part, korean))
  let lesson = now
  if (added.includes('vocab')) lesson = korean ? { ...lesson, vocab: made.vocab } : { ...lesson, words: made.words, meanings: { ...made.meanings, ...lesson.meanings } }
  if (added.includes('sentences')) lesson = { ...lesson, sentences: made.sentences }
  if (added.includes('dialogue')) {
    const seen = new Set(lesson.questions.map((q) => q.prompt.vi.trim().toLowerCase()))
    const fresh = made.questions.filter((q) => !seen.has(q.prompt.vi.trim().toLowerCase()))
    lesson = { ...lesson, dialogue: made.dialogue, questions: [...lesson.questions, ...fresh] }
  }
  // A Korean sentence links its words to the AI's vocab, which is not merged when the lesson has its own: add what it points at
  if (korean && added.some((part) => part !== 'vocab')) lesson = withMissingBases(lesson, made.vocab)
  return { lesson, added }
}

const BRIEF_LIMIT = 6000
const textOf = (words: { text: string }[]) => words.map((w) => w.text).join('')

/** What the AI is told in compose mode: the level, what the lesson has, and what to write. */
export function composeBrief(lesson: LessonContent, { level, need, words }: { level: number | null; need: PartId[]; words: string[] }): string {
  const sentences = lesson.sentences.slice(0, 6).map((s) => `- ${textOf(s.words)} — ${s.translation.vi}`)
  const turns = (lesson.dialogue?.paragraphs ?? [])
    .flatMap((p) => p.sentences.map((s) => `- ${p.speaker ? `${textOf(p.speaker.words)}: ` : ''}${textOf(s.words)} — ${s.translation.vi}`))
    .slice(0, 20)
  const lines = [
    `Trình độ: ${level ?? 'sơ cấp'}`,
    `Từ mới đã có: ${words.join(', ') || '(chưa có)'}`,
    `Câu mẫu đã có:\n${sentences.join('\n') || '(chưa có)'}`,
    `Hội thoại đã có:\n${turns.join('\n') || '(chưa có)'}`,
  ]
  // The line the prompt reads goes first, so cutting a long brief never loses it
  return [`Cần soạn: ${need.map((p) => PART_NAMES[p]).join(', ')}`, ...lines].join('\n\n').slice(0, BRIEF_LIMIT)
}

export const addedNote = (added: PartId[], fromBook: boolean): string =>
  `Bổ sung bởi AI (${fromBook ? 'theo sách' : 'AI tự soạn, không theo sách'}): ${added.map((p) => PART_NAMES[p]).join(', ')}`
