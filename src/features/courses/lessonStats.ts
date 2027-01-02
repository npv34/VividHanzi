/** What a lesson holds and about how long it takes, for the lesson page (docs/superpowers/specs/2026-12-14-courses-ui-design.md). */
import type { LessonContent } from '../content/course.ts'
import { GROUPS } from '../hangul/groups.ts'
import { MAX_SPEAK_STEPS, TEST_OUT_QUESTIONS } from '../lessons/steps.ts'
import type { LessonGroup } from './coursePath.ts'
import { partKind } from './lessonParts.ts'

export const MINUTES_PER_WORD = 1
export const MINUTES_PER_LECTURE_BLOCK = 1
export const MINUTES_PER_ITEM = 0.5

const HAN = /\p{Script=Han}/u

/**
 * Items in a part, as the lesson asks them. The review and speaking parts hold the whole
 * lesson, so their counts follow how the lesson builds those steps (capped like it).
 */
export function partCount(part: LessonContent, publishedGrammarIds: ReadonlySet<string>): number | undefined {
  switch (partKind(part.id)) {
    case 'vocab':
      return part.words.length
    case 'grammar':
      return part.grammar.filter((id) => publishedGrammarIds.has(id)).length
    case 'text':
      return part.dialogue?.paragraphs.reduce((n, paragraph) => n + paragraph.sentences.length, 0) ?? 0
    case 'lecture':
      return part.lecture?.length ?? 0
    case 'review':
      return Math.min(TEST_OUT_QUESTIONS, part.words.length + part.questions.length + part.sentences.length)
    case 'speak':
      return Math.min(MAX_SPEAK_STEPS, part.sentences.filter((s) => s.words.some((w) => HAN.test(w.text))).length)
    case 'letters':
      return GROUPS.find(({ id }) => id === part.hangul)?.letters.length ?? 0
    default:
      return undefined
  }
}

/** About how long one part takes, not rounded. */
export function partMinutes(part: LessonContent, publishedGrammarIds: ReadonlySet<string>): number {
  const kind = partKind(part.id)
  return (partCount(part, publishedGrammarIds) ?? 0) * (kind === 'vocab' || kind === 'letters' ? MINUTES_PER_WORD : kind === 'lecture' ? MINUTES_PER_LECTURE_BLOCK : MINUTES_PER_ITEM)
}

/** About how long the required parts take: rounded up to 5 minutes, at least 5. The lecture counts, even when optional; speaking is not counted. */
export function lessonMinutes(group: LessonGroup, publishedGrammarIds: ReadonlySet<string>): number {
  const minutes = group.parts.filter((part) => partKind(part.id) !== 'speak').reduce((sum, part) => sum + partMinutes(part, publishedGrammarIds), 0)
  return Math.max(5, Math.ceil(minutes / 5) * 5)
}
