import { shuffle, type RandomFn } from '../../lib/random.ts'
import { hasDuplicateOptions, type LessonContent, type LessonSentence } from '../content/course.ts'
import { partKind, type PartKind } from '../courses/lessonParts.ts'
import type { AskBlock, SayBlock } from '../content/lecture.ts'
import type { ReadingContent } from '../content/reading.ts'
import type { StudyItem, StudyItemId } from '../dictionary/studyItem.ts'
import { noteAbout } from '../grammar/grammar.ts'
import type { GrammarNote } from '../grammar/types.ts'
import type { MeaningResolver } from '../meanings/resolveMeaning.ts'
import { meaningChoiceDefinition } from '../practice/choiceExercises.ts'
import { matchMeaningDefinition } from '../practice/matchExercises.ts'
import type { Exercise } from '../practice/types.ts'
import { buildFillBlank, buildListenChoice, buildListenMeaning, buildPictureChoice, buildSentenceOrder } from './exercises.ts'
import type { LessonExercise } from './types.ts'

/** The part of the lesson a step belongs to, shown on the progress line. */
export type LessonSection = 'lecture' | 'vocab' | 'grammar' | 'sentences' | 'dialogue' | 'check' | 'recall'

type StepBody =
  | { kind: 'intro'; item: StudyItem }
  | { kind: 'grammar'; note: GrammarNote }
  | { kind: 'practice'; exercise: Exercise }
  | { kind: 'lesson'; exercise: LessonExercise }
  | { kind: 'writing'; item: StudyItem }
  | { kind: 'dialogue'; reading: ReadingContent }
  /** Say a sentence: listen, record, play back. Never graded. */
  | { kind: 'speak'; sentence: LessonSentence }
  | { kind: 'lecture'; block: SayBlock }
  | { kind: 'lecture-ask'; block: AskBlock }

export type LessonStep = StepBody & { section: LessonSection }

export interface LessonStepDeps {
  items: (id: StudyItemId) => StudyItem | undefined
  grammar: (slug: string) => GrammarNote | undefined
  pool: readonly StudyItem[]
  canSpeak: boolean
  /** The device can record the microphone (see canRecord): adds the speak step. */
  canRecord?: boolean
  random: RandomFn
  meanings: MeaningResolver
  /** What surrounds a part of a lesson (see aroundLesson). */
  around?: LessonAround
}

export interface LessonAround {
  /** Sentences whose meanings can be wrong options, in groups, the nearest first. */
  sentences: readonly (readonly LessonSentence[])[]
  /** The grammar notes of the whole lesson: a vocabulary part has its sentences but not its notes. */
  grammar: readonly string[]
}

const MAX_STEPS = 15
// Whatever the number of words (a textbook lesson has 20-30), room for the dialogue, its questions and grammar
const MIN_OTHER_STEPS = 9
// As many words as a match shows: each one is about the words just taught
const MATCH_EVERY = 4
const MAX_LISTEN_ORDERS = 2
// What can be written or said: Chinese characters or Hangul blocks
const WRITTEN = /[\p{Script=Han}\uac00-\ud7a3\u3131-\u3163]/u

/** Lower is kept first. Intros are never dropped; teacher-written content outranks per-word drills. */
const RANK = { intro: 0, teacher: 1, grammar: 2, speak: 4, writing: 5, match: 6, order: 7, drill: 8 } as const

export const MAX_SPEAK_STEPS = 5

/** Steps of one part, by the kind in its id. An id without a suffix gets every kind of step but the check. */
export function buildLessonSteps(lesson: LessonContent, deps: LessonStepDeps, maxSteps = MAX_STEPS): LessonStep[] {
  const kind = partKind(lesson.id)
  if (kind === 'review') return quizSteps(lesson, deps, TEST_OUT_QUESTIONS).map((step) => ({ ...step, section: 'check' }))
  if (kind === 'speak') {
    const spoken = deps.canRecord ? lesson.sentences.filter((s) => s.words.some((w) => WRITTEN.test(w.text))) : []
    return spoken.slice(0, MAX_SPEAK_STEPS).map((sentence) => ({ kind: 'speak', sentence, section: 'sentences' }))
  }
  return [...lectureSteps(lesson, deps), ...buildContentSteps(lesson, deps, kind === 'grammar' ? Infinity : maxSteps, kind)]
}

/** Outside buildContentSteps: a lecture is never cut to MAX_STEPS and never asked in a quiz. */
function lectureSteps({ lecture = [] }: LessonContent, { canSpeak }: LessonStepDeps): LessonStep[] {
  return lecture.flatMap((block): LessonStep[] => {
    if (block.type === 'say') return [{ kind: 'lecture', block, section: 'lecture' }]
    // Nothing to hear without a voice; two identical options would both be right
    if ((block.listen && !canSpeak) || hasDuplicateOptions(block.question)) return []
    return [{ kind: 'lecture-ask', block, section: 'lecture' }]
  })
}

export const dialogueSentences = ({ dialogue }: LessonContent): LessonSentence[] => dialogue?.paragraphs.flatMap((paragraph) => paragraph.sentences) ?? []

/** A question on a sentence with the note that explains it, if the lesson has one. */
export function withNote(exercise: LessonExercise, notes: readonly GrammarNote[]): LessonExercise {
  if (exercise.type !== 'fill-blank' && exercise.type !== 'sentence-order') return exercise
  const { words, blank } = exercise.sentence
  const note = noteAbout(exercise.type === 'fill-blank' ? words.slice(blank, blank! + 1) : words, notes)
  return note ? { ...exercise, note } : exercise
}

function buildContentSteps(lesson: LessonContent, deps: LessonStepDeps, maxSteps: number, kind: PartKind | null): LessonStep[] {
  const all = kind === null
  const has = (...kinds: PartKind[]) => all || kinds.includes(kind)
  const { pool, canSpeak, random, meanings } = deps
  const words = lesson.words.flatMap((id) => deps.items(id) ?? [])
  const hanzi = words.map((item) => item.entry.hanzi)
  const notes = [...new Set([...lesson.grammar, ...(deps.around?.grammar ?? [])])].flatMap((slug) => deps.grammar(slug) ?? [])
  const steps: LessonStep[] = []
  const ranks: number[] = []
  const add = (step: StepBody, rank: number, section: LessonSection) => {
    steps.push({ ...step, section })
    ranks.push(rank)
  }
  const lessonStep = (exercise: LessonExercise | null, rank: number, section: LessonSection) => {
    if (exercise) add({ kind: 'lesson', exercise: withNote(exercise, notes) }, rank, section)
  }

  // Options come from the lesson's own words (in its language) when there are enough, else from the whole pool
  const poolFor = (canBuild: (from: readonly StudyItem[]) => boolean) => (canBuild(words) ? words : pool)

  const wordsToTeach = has('vocab') ? words : []
  wordsToTeach.forEach((item, index) => {
    add({ kind: 'intro', item }, RANK.intro, 'vocab')
    const practice = (): StepBody | null => {
      const from = poolFor((p) => meaningChoiceDefinition.canBuild(item, p))
      return meaningChoiceDefinition.canBuild(item, from)
        ? { kind: 'practice', exercise: meaningChoiceDefinition.build(item, from, random, meanings) }
        : null
    }
    const listen = (): StepBody | null => {
      const exercise = canSpeak ? (buildListenChoice(item, words, random) ?? buildListenChoice(item, pool, random)) : null
      return exercise && { kind: 'lesson', exercise }
    }
    const picture = (): StepBody | null => {
      const exercise = buildPictureChoice(item, words, random) ?? buildPictureChoice(item, pool, random)
      return exercise && { kind: 'lesson', exercise }
    }
    // A word with a picture is drilled with pictures (few words have one, and they stick best);
    // it is kept ahead of the other drills. Else meaning and listening alternate, each the other's fallback.
    const pictured = picture()
    const pair = canSpeak && index % 2 === 1 ? [listen, practice] : [practice, listen]
    const step = pictured ?? pair.reduce<StepBody | null>((found, build) => found ?? build(), null)
    if (step) add(step, pictured ? RANK.order : RANK.drill, 'vocab')
    // Kept ahead of the drills: the last words of a part would have no exercise when those are cut
    const matchFrom = [words.slice(Math.max(0, index + 1 - MATCH_EVERY), index + 1), words.slice(0, index + 1)].find((p) => matchMeaningDefinition.canBuild(item, p))
    if (((index + 1) % MATCH_EVERY === 0 || index === words.length - 1) && matchFrom) {
      add({ kind: 'practice', exercise: matchMeaningDefinition.build(item, matchFrom, random, meanings) }, RANK.match, 'vocab')
    }
  })

  const blanks = has('grammar') && lesson.grammar.length > 0 ? lesson.sentences.flatMap((sentence) => buildFillBlank(sentence, hanzi, random) ?? []) : []
  for (const slug of has('grammar') ? lesson.grammar : []) {
    const note = deps.grammar(slug)
    if (!note) continue
    add({ kind: 'grammar', note }, RANK.grammar, 'grammar')
    // The sentence that practises this note, if there is one
    const at = blanks.findIndex((b) => b.type === 'fill-blank' && (note.word === b.answer || note.alsoShownOn?.includes(b.answer)))
    if (at >= 0) lessonStep(blanks.splice(at, 1)[0]!, RANK.grammar, 'grammar')
  }
  // The others after the notes, published or not
  for (const blank of blanks) lessonStep(blank, RANK.grammar, 'grammar')

  let hasRead = false
  const others = [[...lesson.sentences, ...dialogueSentences(lesson)], ...(deps.around?.sentences ?? [])]
  ;(has('vocab') ? lesson.sentences : []).forEach((sentence, i) => {
    // Before the sentence is seen: what it means is part of the next question
    const meaning = canSpeak && i === 0 ? buildListenMeaning(sentence, others, random) : null
    // Kept like the first sentence to order: a full part would otherwise have nothing but words to hear
    lessonStep(meaning, RANK.writing, 'sentences')
    const read = buildSentenceOrder(sentence, hanzi, random, false)
    lessonStep(read, read && !hasRead ? RANK.writing : RANK.order, 'sentences')
    if (read) hasRead = true
    // No distractor tiles by ear: 他 and 她 sound the same.
    if (canSpeak && !meaning && i < MAX_LISTEN_ORDERS) lessonStep(buildSentenceOrder(sentence, [], random, true), RANK.order, 'sentences')
  })

  const writing = has('vocab') ? words.find((item) => WRITTEN.test(item.entry.hanzi)) : undefined
  if (writing) add({ kind: 'writing', item: writing }, RANK.writing, 'sentences')
  const spoken = all && deps.canRecord ? lesson.sentences.find((s) => s.words.some((w) => WRITTEN.test(w.text))) : undefined
  if (spoken) add({ kind: 'speak', sentence: spoken }, RANK.speak, 'sentences')
  if (has('text') && lesson.dialogue) add({ kind: 'dialogue', reading: lesson.dialogue }, RANK.teacher, 'dialogue')
  // Questions are about the dialogue: without one there is nothing to read
  const dialogue = has('text') ? lesson.dialogue : null
  for (const question of dialogue ? lesson.questions : []) {
    // Two identical options would both be right; the dialogue goes along, to read or hear again
    if (dialogue && !hasDuplicateOptions(question)) lessonStep({ type: 'comprehension', question, dialogue }, RANK.teacher, 'dialogue')
  }

  // Keep by priority (stable, so later exercises go first), then show in generated order.
  const intros = ranks.filter((priority) => priority === 0).length
  const budget = Math.max(maxSteps, intros + MIN_OTHER_STEPS)
  const keep = new Set<number>()
  ranks
    .map((priority, index) => ({ index, priority }))
    .sort((a, b) => a.priority - b.priority || a.index - b.index)
    .forEach(({ index, priority }) => {
      if (priority === 0 || keep.size < budget) keep.add(index)
    })
  return steps.filter((_, index) => keep.has(index))
}

export const TEST_OUT_QUESTIONS = 10

/** Only the graded question steps (no intro, grammar, dialogue, writing), shuffled. */
export function quizSteps(lesson: LessonContent, deps: LessonStepDeps, count: number): LessonStep[] {
  const questions = buildContentSteps(lesson, deps, Infinity, null).filter((step) => step.kind === 'practice' || step.kind === 'lesson')
  return shuffle(questions, deps.random).slice(0, count)
}

export { canTestOut, MIN_QUIZ_QUESTIONS } from '../courses/lessonParts.ts'
