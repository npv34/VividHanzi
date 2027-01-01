/**
 * Lesson questions in the book of mistakes (see progress/mistakes.ts): which
 * question a step asks, and the step built again later from the courses
 * published now. Pure functions.
 */
import { WORD_IMAGES } from '../../data/wordImages.ts'
import type { RandomFn } from '../../lib/random.ts'
import { hasDuplicateOptions, type CourseContent, type LessonContent, type LessonQuestion, type LessonSentence } from '../content/course.ts'
import type { AskBlock } from '../content/lecture.ts'
import { pickLocalized } from '../content/localized.ts'
import type { ContentLanguage } from '../content/types.ts'
import type { ReadingContent } from '../content/reading.ts'
import { lessonIdOf } from '../courses/lessonParts.ts'
import { courseLessons, findGroup } from '../courses/path.ts'
import { getStudyItemId, type StudyItem, type StudyItemId } from '../dictionary/studyItem.ts'
import type { GrammarNote } from '../grammar/types.ts'
import { hanziOfId } from '../practice/writing.ts'
import { getMistakesToReview, parseQuestionKey, questionKey, type QuestionRef } from '../progress/mistakes.ts'
import type { Mistakes } from '../progress/types.ts'
import { buildDictation, buildFillBlank, buildListenChoice, buildListenMeaning, buildListenTones, buildPictureChoice, buildSentenceOrder } from './exercises.ts'
import { reorderQuestion } from './session.ts'
import { sentenceText, type StudiedSentence } from './studiedSentences.ts'
import { dialogueSentences, withNote, type LessonAround, type LessonStep } from './steps.ts'
import type { LessonExercise } from './types.ts'

/** Saved in the learner's progress: never rename one. */
export type QuestionKind =
  | 'listen-choice'
  | 'picture-choice'
  | 'sentence-order'
  | 'listen-order'
  | 'fill-blank'
  | 'comprehension'
  | 'lecture-ask'
  | 'lecture-listen'
  | 'listen-tones'
  | 'dictation'
  | 'listen-meaning'

const LISTENING: ReadonlySet<string> = new Set<QuestionKind>(['listen-choice', 'listen-order', 'lecture-listen', 'listen-tones', 'dictation', 'listen-meaning'])

const blankWord = ({ words, blank }: LessonSentence) => (blank === undefined ? '' : (words[blank]?.text ?? ''))
/** The blank is marked in place and its word follows: one sentence can be asked with different blanks. */
const blankText = (sentence: LessonSentence) =>
  `${sentence.words.map((word, index) => (index === sentence.blank ? '＿' : word.text)).join('')}\n${blankWord(sentence)}`
/** With what is heard and the right answer: quizzes often share a prompt ("Listen and choose"). */
const askText = ({ prompt, options, answer }: LessonQuestion, listen = '') =>
  [pickLocalized(prompt, 'vi'), listen, pickLocalized(options[answer], 'vi')].join('\n')

/** The question a step asks; undefined for a step that is not one, or whose answers are kept by word (practice, writing). */
function refOfStep(step: LessonStep): { kind: QuestionKind; text: string } | undefined {
  if (step.kind === 'lecture-ask') return { kind: step.block.listen ? 'lecture-listen' : 'lecture-ask', text: askText(step.block.question, step.block.listen) }
  if (step.kind !== 'lesson') return undefined
  const { exercise } = step
  switch (exercise.type) {
    case 'listen-choice':
    case 'listen-tones':
    case 'picture-choice':
      return { kind: exercise.type, text: getStudyItemId(exercise.item) }
    case 'dictation':
    case 'listen-meaning':
      return { kind: exercise.type, text: sentenceText(exercise.sentence) }
    case 'sentence-order':
      return { kind: exercise.listen ? 'listen-order' : 'sentence-order', text: sentenceText(exercise.sentence) }
    case 'fill-blank':
      return { kind: 'fill-blank', text: blankText(exercise.sentence) }
    case 'comprehension':
      return { kind: 'comprehension', text: askText(exercise.question) }
  }
}

const isAboutWord = (kind: string) => kind === 'listen-choice' || kind === 'listen-tones' || kind === 'picture-choice'

/** The key of a step's question, the same whichever part of the lesson asks it; about a word, whichever lesson. */
export function keyOfStep(step: LessonStep, course: string, lessonId: string): string | undefined {
  const ref = refOfStep(step)
  return ref && questionKey(isAboutWord(ref.kind) ? ref : { ...ref, course, lesson: lessonIdOf(lessonId) })
}

/**
 * Questions to hear: a model sentence (dialogue lines are not asked) to put in order, to type or to understand, a word to pick or
 * whose tones to pick. Each sentence and word comes in every kind: the session asks it in one (see askedAbout).
 */
export const listeningQuestions = (sentences: readonly StudiedSentence[], words: readonly StudyItemId[]) => ({
  sentences: sentences
    .filter(({ dialogue }) => !dialogue)
    .flatMap(({ slug, lesson, sentence }) =>
      (['listen-order', 'dictation', 'listen-meaning'] as const).map((kind) => questionKey({ kind, text: sentenceText(sentence), course: slug, lesson })),
    ),
  words: words.flatMap((text) => (['listen-choice', 'listen-tones'] as const).map((kind) => questionKey({ kind, text }))),
})

/** What a question asks about, whatever its kind: two keys with the same one ask about the same sentence or word. */
export const askedAbout = (key: string): string | undefined => parseQuestionKey(key)?.text

export const isListeningQuestion = (key: string): boolean => LISTENING.has(parseQuestionKey(key)?.kind ?? '')

/** The word a question is about, for listening and picture questions. */
export function wordOfQuestion(key: string): StudyItemId | undefined {
  const ref = parseQuestionKey(key)
  return ref && isAboutWord(ref.kind) ? (ref.text as StudyItemId) : undefined
}

type Courses = readonly { slug: string; course: CourseContent }[]

/** What surrounds a part of a lesson: the sentences of its lesson, then of the rest of the course, and its lesson's notes. */
export function aroundLesson(courses: Courses, slug: string | undefined, partId: string): LessonAround {
  const course = courses.find((c) => c.slug === slug)?.course
  const all = course ? courseLessons(course) : []
  const isNear = (part: LessonContent) => lessonIdOf(part.id) === lessonIdOf(partId)
  const near = all.filter(isNear)
  const sentencesOf = (parts: LessonContent[]) => parts.flatMap((part) => [...part.sentences, ...dialogueSentences(part)])
  return { sentences: [sentencesOf(near), sentencesOf(all.filter((part) => !isNear(part)))], grammar: [...new Set(near.flatMap((part) => part.grammar))] }
}
type Source =
  | { type: 'sentence'; sentence: LessonSentence; words: string[] }
  | { type: 'comprehension'; question: LessonQuestion; dialogue: ReadingContent }
  | { type: 'ask'; block: AskBlock }

function findSource({ kind, text, course: slug, lesson }: QuestionRef, courses: Courses): Source | undefined {
  const course = courses.find((c) => c.slug === slug)?.course
  const parts = course ? courseLessons(course).filter((part) => lessonIdOf(part.id) === lesson) : []
  switch (kind as QuestionKind) {
    case 'sentence-order':
    case 'listen-order':
    case 'dictation':
    case 'listen-meaning':
    case 'fill-blank': {
      const textOf = kind === 'fill-blank' ? blankText : sentenceText
      const sentence = parts.flatMap((part) => part.sentences).find((s) => textOf(s) === text)
      return sentence && { type: 'sentence', sentence, words: parts.flatMap((part) => part.words).map(hanziOfId) }
    }
    case 'comprehension':
      for (const { dialogue, questions } of parts) {
        const question = dialogue && questions.find((q) => askText(q) === text && !hasDuplicateOptions(q))
        if (question) return { type: 'comprehension', question, dialogue }
      }
      return undefined
    case 'lecture-ask':
    case 'lecture-listen': {
      const block = parts
        .flatMap((part) => part.lecture ?? [])
        .find((b): b is AskBlock => b.type === 'ask' && askText(b.question, b.listen) === text && !hasDuplicateOptions(b.question))
      return block && { type: 'ask', block }
    }
    default:
      return undefined
  }
}

/** Every word of the first lesson that teaches this one. */
function lessonWordsWith(id: StudyItemId, courses: Courses): StudyItemId[] {
  for (const { course } of courses) {
    const lessons = courseLessons(course)
    const found = lessons.find((part) => part.words.includes(id))
    if (found) return [...new Set(lessons.filter((part) => lessonIdOf(part.id) === lessonIdOf(found.id)).flatMap((part) => part.words))]
  }
  return []
}

export interface RebuildDeps {
  courses: Courses
  items: (id: StudyItemId) => StudyItem | undefined
  /** Where the other options of a question about a word come from. */
  pool: readonly StudyItem[]
  learned: readonly StudyItem[]
  canSpeak: boolean
  random: RandomFn
  /** A published note by its slug, to explain a wrong answer. */
  grammar?: (slug: string) => GrammarNote | undefined
}

/** The question as a step with its options in another order; null when it was edited or removed, or can't be asked here. */
export function rebuildQuestion(key: string, { courses, items, pool, learned, canSpeak, random, grammar }: RebuildDeps): LessonStep | null {
  const ref = parseQuestionKey(key)
  if (!ref || (LISTENING.has(ref.kind) && !canSpeak)) return null
  const asStep = (exercise: LessonExercise | null): LessonStep | null => exercise && { kind: 'lesson', exercise, section: 'check' }
  if (isAboutWord(ref.kind)) {
    const id = ref.text as StudyItemId
    const item = items(id)
    if (!item) return null
    if (ref.kind === 'picture-choice') return asStep(buildPictureChoice(item, pool, random))
    if (ref.kind === 'listen-tones') return asStep(buildListenTones(item, random))
    // Words of any level would be easy to rule out
    return asStep(buildListenChoice(item, pool, random, [lessonWordsWith(id, courses).flatMap((word) => items(word) ?? []), learned]))
  }
  const source = findSource(ref, courses)
  switch (source?.type) {
    case undefined:
      return null
    case 'ask':
      return { kind: 'lecture-ask', block: { ...source.block, question: reorderQuestion(source.block.question, random) }, section: 'check' }
    case 'comprehension':
      return asStep({ type: 'comprehension', question: reorderQuestion(source.question, random), dialogue: source.dialogue })
    case 'sentence': {
      const { sentence, words } = source
      const around = aroundLesson(courses, ref.course, ref.lesson!)
      const explained = (exercise: LessonExercise | null) => asStep(exercise && withNote(exercise, around.grammar.flatMap((slug) => grammar?.(slug) ?? [])))
      if (ref.kind === 'listen-meaning') return asStep(buildListenMeaning(sentence, around.sentences, random))
      if (ref.kind === 'fill-blank') return explained(buildFillBlank(sentence, words, random))
      if (ref.kind === 'dictation') return asStep(buildDictation(sentence))
      const listen = ref.kind === 'listen-order'
      // No distractor tiles by ear, as in the lesson
      return explained(buildSentenceOrder(sentence, listen ? [] : words, random, listen))
    }
  }
}

interface Availability {
  courses: Courses
  canSpeak: boolean
  /** Is the word's entry here, or could it still be downloaded? */
  mayHaveEntry: (id: StudyItemId) => boolean
}

/** Will rebuildQuestion give a step? For Home, which loads no entries: one not here yet counts as there. */
export function isQuestionAvailable(key: string, { courses, canSpeak, mayHaveEntry }: Availability): boolean {
  const word = wordOfQuestion(key)
  if (word === undefined) return rebuildQuestion(key, { courses, canSpeak, items: () => undefined, pool: [], learned: [], random: () => 0 }) !== null
  // The general pool always has enough other options
  return mayHaveEntry(word) && (isListeningQuestion(key) ? canSpeak : WORD_IMAGES[hanziOfId(word)] !== undefined)
}

export interface QuestionText {
  kind: QuestionKind
  /** What was asked, or the word it is about. */
  prompt: string
  /** The right answer, when the prompt doesn't already give it. */
  answer?: string
  translation?: string
  word?: StudyItemId
  /** Where it was asked; a question about a word belongs to no lesson. */
  lesson?: { slug: string; id: string; title: string }
}

/** A question of the book to read, not to answer; null when it was edited or removed. */
export function describeQuestion(key: string, courses: Courses, language: ContentLanguage): QuestionText | null {
  const ref = parseQuestionKey(key)
  if (!ref) return null
  const kind = ref.kind as QuestionKind
  if (isAboutWord(kind)) return { kind, prompt: hanziOfId(ref.text as StudyItemId), word: ref.text as StudyItemId }
  const source = findSource(ref, courses)
  if (!source) return null
  const course = courses.find((c) => c.slug === ref.course)!.course
  const lesson = { slug: ref.course!, id: ref.lesson!, title: pickLocalized(findGroup(course, ref.lesson!)!.title, language) }
  if (source.type === 'sentence') {
    const { sentence } = source
    const translation = pickLocalized(sentence.translation, language)
    return kind === 'fill-blank'
      ? { kind, prompt: blankText(sentence).split('\n')[0]!, answer: blankWord(sentence), translation, lesson }
      : { kind, prompt: sentenceText(sentence), translation, lesson }
  }
  const { prompt, options, answer } = source.type === 'ask' ? source.block.question : source.question
  const heard = source.type === 'ask' && source.block.listen ? ` ${source.block.listen}` : ''
  return { kind, prompt: pickLocalized(prompt, language) + heard, answer: pickLocalized(options[answer], language), lesson }
}

export type WeakGroup = 'listening' | 'grammar' | 'order' | 'reading'

/** Picture questions and lecture quizzes to read are about no skill of their own. */
const GROUPS: readonly { group: WeakGroup; kinds: ReadonlySet<string> }[] = [
  { group: 'listening', kinds: LISTENING },
  { group: 'grammar', kinds: new Set<QuestionKind>(['fill-blank']) },
  { group: 'order', kinds: new Set<QuestionKind>(['sentence-order']) },
  { group: 'reading', kinds: new Set<QuestionKind>(['comprehension']) },
]
const MIN_WEAK_QUESTIONS = 2

/** What the questions to ask again have in common, the largest group first; grammar with the word missed most. */
export function weakPoints(mistakes: Mistakes, now: Date): { group: WeakGroup; word?: string }[] {
  const toReview = getMistakesToReview(mistakes, now).flatMap((key) => {
    const ref = parseQuestionKey(key)
    return ref ? [{ ...ref, wrong: mistakes[key]!.wrong }] : []
  })
  return GROUPS.map(({ group, kinds }) => ({ group, questions: toReview.filter(({ kind }) => kinds.has(kind)) }))
    .filter(({ questions }) => questions.length >= MIN_WEAK_QUESTIONS)
    .toSorted((a, b) => b.questions.length - a.questions.length)
    .map(({ group, questions }) => {
      if (group !== 'grammar') return { group }
      const wrongBy = new Map<string, number>()
      for (const { text, wrong } of questions) {
        const word = text.slice(text.lastIndexOf('\n') + 1)
        wrongBy.set(word, (wrongBy.get(word) ?? 0) + wrong)
      }
      return { group, word: [...wrongBy].toSorted(([, a], [, b]) => b - a)[0]![0] }
    })
}
