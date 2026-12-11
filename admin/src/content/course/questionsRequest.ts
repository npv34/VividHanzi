import type { LessonContent, LessonQuestion } from '../../../../src/features/content/course.ts'
import type { ReadingContent, ReadingContentSentence } from '../../../../src/features/content/reading.ts'
import type { DraftQuestion, QuestionsRequest } from '../../../../supabase/functions/ai-fill/reviewFixes.ts'

export const QUESTIONS_TARGET = 4
const textOf = (s: ReadingContentSentence) => s.words.map((w) => w.text).join('')

/** The dialogue as the AI reads it, within the server's bounds: 60 turns and `budget` characters in all. */
function turnsOf(dialogue: ReadingContent, budget: number) {
  const out: { speaker: string; zh: string; vi: string }[] = []
  let used = 0
  for (const p of dialogue.paragraphs) {
    const speaker = (p.speaker ? textOf(p.speaker) : '').slice(0, 20)
    for (const s of p.sentences) {
      const zh = textOf(s)
      const vi = s.translation.vi
      if (zh === '' || zh.length > 300 || vi.length > 300) continue
      used += speaker.length + zh.length + vi.length
      if (out.length === 60 || used > budget) return out
      out.push({ speaker, zh, vi })
    }
  }
  return out
}

/** What to ask the AI for the lesson's missing comprehension questions; null when it has no dialogue to read or enough questions. */
export function questionsRequest(lesson: LessonContent): QuestionsRequest | null {
  const existing = lesson.questions.map((q) => q.prompt.vi).filter((p) => p !== '' && p.length <= 300).slice(0, 10)
  const turns = lesson.dialogue ? turnsOf(lesson.dialogue, 20000 - existing.join('').length) : []
  if (turns.length === 0 || lesson.questions.length >= QUESTIONS_TARGET) return null
  return { dialogue: turns, existing, count: QUESTIONS_TARGET - lesson.questions.length }
}

/** The AI's questions added after the existing ones, leaving out any whose prompt is already there. */
export function appendQuestions(questions: LessonQuestion[], made: DraftQuestion[]): LessonQuestion[] {
  const seen = new Set(questions.map((q) => q.prompt.vi.trim().toLowerCase()))
  const fresh = made.filter((q) => !seen.has(q.prompt.trim().toLowerCase()))
  return [...questions, ...fresh.map((q) => ({ prompt: { vi: q.prompt }, options: q.options.map((vi) => ({ vi })), answer: q.answer }))]
}
