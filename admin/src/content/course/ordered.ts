import type { LessonContent } from '../../../../src/features/content/course.ts'

/** Rebuilt in the parser's key order: the course diff compares lessons as JSON. */
export function ordered(l: LessonContent): LessonContent {
  const { id, title, words, meanings, grammar, sentences, dialogue, questions, lecture } = l
  return {
    id,
    title,
    words,
    ...(meanings && Object.keys(meanings).length > 0 && { meanings }),
    grammar,
    sentences,
    dialogue,
    questions,
    ...(lecture && { lecture }),
  }
}
