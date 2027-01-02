import { grammarPoints } from '../../../../../src/data/grammar.ts'
import { emptyReading } from '../../../../../src/features/content/reading.ts'
import type { LessonContent } from '../../../../../src/features/content/course.ts'
import type { DictionaryStore } from '../../../../../src/features/dictionary/dictionaryStore.ts'
import { segmentSentence } from '../../../../../src/features/dictionary/segmentation.ts'
import { getStudyItemId, type StudyItemId } from '../../../../../src/features/dictionary/studyItem.ts'
import type { GrammarChoice, ImportLesson } from '../../../../../supabase/functions/ai-fill/courseImport.ts'
import { draftSentence, type Annotate } from '../../reading/readingDraft.ts'
import type { LessonWord } from '../../../../../src/features/content/course.ts'
import { draftKoreanSentence } from '../koreanDraft.ts'

export type ReviewItem = {
  lessonId: string
  kind: 'missing_word' | 'unmatched_grammar' | 'uncertain_pinyin' | 'ai_problem' | 'truncated' | 'ai_found'
  detail: string
}

export const LESSON_TEXT_LIMIT = 36000
/** An AI note that is work to do (a row with no translation), unlike the AI's other remarks */
export const MISSING_TRANSLATION = 'Thiếu bản dịch: '
const HAN = /\p{Script=Han}/u

/** The cleaned lines of pages from..to (1-based), each page opened by [pN]. */
export function lessonText(pages: string[][], from: number, to: number): { text: string; truncated: boolean } {
  const parts: string[] = []
  for (let n = from; n <= to; n++) parts.push(`[p${n}]\n${(pages[n - 1] ?? []).join('\n')}`)
  const text = parts.join('\n\n')
  return text.length > LESSON_TEXT_LIMIT ? { text: text.slice(0, LESSON_TEXT_LIMIT), truncated: true } : { text, truncated: false }
}

export function grammarCatalog(extra: GrammarChoice[]): GrammarChoice[] {
  const all = [...grammarPoints.map((g) => ({ slug: g.id, title: `${g.title} — ${g.pattern}` })), ...extra]
  const seen = new Set<string>()
  return all.filter((g) => !seen.has(g.slug) && seen.add(g.slug))
}

export async function assembleLesson(
  reply: ImportLesson,
  deps: { id: string; store: Pick<DictionaryStore, 'loadText' | 'wordIndex'>; annotate: Annotate },
): Promise<{ lesson: LessonContent; review: ReviewItem[] }> {
  const { id, store, annotate } = deps
  const review: ReviewItem[] = []
  const flag = (kind: ReviewItem['kind'], detail: string) => review.push({ lessonId: id, kind, detail })
  const index = store.wordIndex
  const lacksPinyin = (s: { words: { text: string; pinyin?: string }[] }) => s.words.some((w) => HAN.test(w.text) && w.pinyin === undefined)
  const flagged = new Set<string>()
  // Words whose pinyin was only guessed: filled anyway, and listed once each for the teacher to check
  const guessed = new Set<string>()
  // No guess from the engine (嗯): the dictionary's first reading of the character
  const firstReading = (char: string) => index.find(char).flatMap((i) => (i.kind === 'word' ? [] : i.entry.pinyin))[0]
  const draft = (zh: string) => {
    const s = draftSentence(zh, index, annotate)
    const guesses = annotate(zh).flatMap((token) => Array.from(token.text, () => (HAN.test(token.text) ? token.pinyin : undefined)))
    let offset = 0
    const words = s.words.map((w) => {
      const chars = Array.from(w.text)
      const at = offset
      offset += chars.length
      if (w.pinyin !== undefined || !HAN.test(w.text)) return w
      // draftSentence leaves only a lone 儿 after a hanzi blank: in textbooks that is erhua (喝点儿)
      const readings = w.text === '儿' ? ['r'] : chars.map((c, i) => guesses[at + i] ?? firstReading(c))
      if (readings.some((r) => !r)) return w
      guessed.add(w.text)
      return { ...w, pinyin: readings.join(' ') }
    })
    return { ...s, words }
  }
  // Speakers and the title repeat, so each distinct text is flagged once
  const label = (zh: string) => {
    const s = draft(zh)
    if (lacksPinyin(s) && !flagged.has(zh)) {
      flagged.add(zh)
      flag('uncertain_pinyin', zh)
    }
    return s
  }
  const sentence = (zh: string, vi: string) => {
    const s = draft(zh)
    if (lacksPinyin(s)) flag('uncertain_pinyin', zh)
    if (!vi) flag('ai_problem', `${MISSING_TRANSLATION}${zh}`)
    return { ...s, translation: { vi } }
  }

  await store.loadText([reply.vocabulary.map((v) => v.zh), reply.dialogue.map((d) => d.speaker + d.zh), reply.sentences.map((s) => s.zh), reply.dialogueTitle, reply.title.vi].flat().join('\n'))

  const words: StudyItemId[] = []
  const meanings: LessonContent['meanings'] = {}
  const addWord = (wordId: StudyItemId, vi?: string) => {
    if (words.includes(wordId)) return
    words.push(wordId)
    if (vi) meanings[wordId] = { vi }
  }
  const lookup = (zh: string) => {
    const found = index.find(zh)
    return found.find((i) => i.kind === 'word') ?? found[0]
  }
  for (const { zh, vi } of reply.vocabulary) {
    const item = lookup(zh)
    if (item) {
      addWord(getStudyItemId(item), vi)
      continue
    }
    // A phrase (很高兴认识你): its dictionary words, without the phrase's meaning
    const pieces = segmentSentence(zh, index)
      .filter((p) => HAN.test(p.text))
      .map((p) => lookup(p.text))
    if (pieces.length === 0 || pieces.some((p) => !p)) {
      flag('missing_word', zh)
      continue
    }
    pieces.forEach((p) => addWord(getStudyItemId(p!)))
  }

  const dialogue = reply.dialogue.length
    ? {
        ...emptyReading(),
        title: { ...label(HAN.test(reply.dialogueTitle) ? reply.dialogueTitle : '对话'), translation: { vi: reply.title.vi } },
        paragraphs: reply.dialogue.map((turn) => ({
          speaker: label(turn.speaker),
          sentences: [sentence(turn.zh, turn.vi)],
        })),
      }
    : null

  const sentences = reply.sentences.map((s) => sentence(s.zh, s.vi))
  guessed.forEach((word) => flag('uncertain_pinyin', word))
  reply.grammarUnmatched.forEach((g) => flag('unmatched_grammar', g))
  reply.problems.forEach((p) => flag('ai_problem', p))

  return {
    lesson: {
      id,
      title: reply.title,
      words,
      meanings,
      grammar: [...new Set(reply.grammar)],
      sentences,
      dialogue,
      questions: dialogue
        ? reply.questions.map((q) => ({ prompt: { vi: q.prompt }, options: q.options.map((vi) => ({ vi })), answer: q.answer }))
        : [],
    },
    review,
  }
}

/**
 * A Korean lesson from the AI's reply: its own vocabulary (no dictionary, no pinyin), and sentences split by
 * spaces with each word linked to its vocabulary word. A grammar point is a note for the teacher: the grammar
 * notes are Chinese ones.
 */
export function assembleKoreanLesson(reply: ImportLesson, id: string): { lesson: LessonContent; review: ReviewItem[] } {
  const review: ReviewItem[] = []
  const flag = (detail: string) => review.push({ lessonId: id, kind: 'ai_problem', detail })
  const vocab: LessonWord[] = []
  for (const { zh, vi } of reply.vocabulary) {
    const text = zh.trim()
    if (vocab.some((w) => w.text === text)) flag(`Từ "${text}" lặp lại trong bảng từ vựng: giữ nghĩa đầu`)
    else vocab.push({ text, meaning: { vi } })
  }
  const sentence = (zh: string, vi: string) => ({ ...draftKoreanSentence(zh, vocab), translation: { vi } })
  const dialogue = reply.dialogue.length
    ? {
        ...emptyReading(),
        title: { ...draftKoreanSentence(reply.dialogueTitle.trim() || '대화', vocab), translation: { vi: reply.title.vi } },
        paragraphs: reply.dialogue.map((turn) => ({
          ...(turn.speaker.trim() && { speaker: draftKoreanSentence(turn.speaker, vocab) }),
          sentences: [sentence(turn.zh, turn.vi)],
        })),
      }
    : null
  reply.grammarUnmatched.forEach((g) => flag(`Ngữ pháp của bài: ${g}`))
  reply.problems.forEach(flag)
  return {
    lesson: {
      id,
      title: reply.title,
      words: [],
      vocab,
      grammar: [],
      sentences: reply.sentences.map((s) => sentence(s.zh, s.vi)),
      dialogue,
      questions: dialogue ? reply.questions.map((q) => ({ prompt: { vi: q.prompt }, options: q.options.map((vi) => ({ vi })), answer: q.answer })) : [],
    },
    review,
  }
}
