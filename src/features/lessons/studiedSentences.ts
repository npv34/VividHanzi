import type { CourseContent, LessonSentence } from '../content/course.ts'
import { HANGUL_PROGRESS } from '../hangul/groups.ts'
import { groupsOf, withLegacyParts } from '../courses/path.ts'
import type { CourseProgress } from '../courses/progress.ts'

type Courses = readonly { slug: string; course: CourseContent }[]

export interface StudiedSentence {
  slug: string
  lesson: string
  sentence: LessonSentence
  /** A line of the dialogue; otherwise one of the lesson's model sentences. */
  dialogue: boolean
}

const LETTERS = /[\p{Script=Han}\p{Script=Hangul}]/gu
/** Longer than this is hard to say in one go. */
const MAX_SPOKEN = 20
const MIN_SPOKEN = 2

export const sentenceText = (sentence: LessonSentence) => sentence.words.map((word) => word.text).join('')

/** The sentences of the lessons with a part done, each text once. */
export function studiedSentences(courses: Courses, progress: CourseProgress): StudiedSentence[] {
  const found = new Map<string, StudiedSentence>()
  for (const { slug, course } of courses) {
    const done = withLegacyParts(course, progress[slug], progress[HANGUL_PROGRESS])?.lessons ?? {}
    for (const { id, parts } of groupsOf(course)) {
      if (!parts.some((part) => done[part.id])) continue
      const add = (dialogue: boolean) => (sentence: LessonSentence) => {
        const text = sentenceText(sentence)
        if (!found.has(text)) found.set(text, { slug, lesson: id, sentence, dialogue })
      }
      parts.flatMap((part) => part.sentences).forEach(add(false))
      parts.flatMap((part) => part.dialogue?.paragraphs ?? []).flatMap((paragraph) => paragraph.sentences).forEach(add(true))
    }
  }
  return [...found.values()]
}

/** Those of a length to say aloud. */
export const speakable = (sentences: readonly StudiedSentence[]): LessonSentence[] =>
  sentences.flatMap(({ sentence }) => {
    const letters = sentenceText(sentence).match(LETTERS)?.length ?? 0
    return letters >= MIN_SPOKEN && letters <= MAX_SPOKEN ? [sentence] : []
  })

/** A sentence can be said from its meaning only when it has one. */
export const hasMeaning = (translation: LessonSentence['translation']): boolean => Object.values(translation).some((text) => text.trim() !== '')
