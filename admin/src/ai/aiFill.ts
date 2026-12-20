import type { GrammarContent, GrammarContentExample } from '../../../src/features/content/grammar.ts'
import type { StudyItemId } from '../../../src/features/dictionary/studyItem.ts'
import type { CourseContent, LessonContent } from '../../../src/features/content/course.ts'
import type { ReadingContent, ReadingContentSentence } from '../../../src/features/content/reading.ts'
import type { TopicSetContent } from '../../../src/features/content/topicSet.ts'
import { LIMITS, type AiFillItem } from '../../../supabase/functions/ai-fill/request.ts'
import { ordered } from '../content/course/ordered.ts'
import { getSentence, meaningWith, setWord, updateSentence, type SentenceKey } from '../content/reading/readingEdits.ts'

export type AiFillResult = { id: string; vi: string }

const isBlank = (text: string | undefined) => text === undefined || text.trim() === ''
const textOf = (sentence: ReadingContentSentence) => sentence.words.map((word) => word.text).join('')

export function sentenceKeys(content: ReadingContent): SentenceKey[] {
  const keys: SentenceKey[] = ['title']
  content.paragraphs.forEach((paragraph, p) => {
    if (paragraph.speaker) keys.push(`p${p}-speaker`)
    paragraph.sentences.forEach((_, s) => keys.push(`p${p}-${s}`))
  })
  content.questions.forEach((_, q) => keys.push(`q${q}`))
  return keys
}

export function readingBlanks(content: ReadingContent): AiFillItem[] {
  const items: AiFillItem[] = []
  for (const key of sentenceKeys(content)) {
    const sentence = getSentence(content, key)
    if (!sentence) continue
    const text = textOf(sentence)
    sentence.words.forEach((word, i) => {
      if (!word.pinyin?.trim() || !isBlank(word.meaning?.vi) || word.text.length > LIMITS.zh) return
      items.push({ id: `${key}:w${i}`, zh: word.text, pinyin: word.pinyin, context: text.slice(0, LIMITS.context) })
    })
    if (isBlank(sentence.translation.vi) && text.trim() !== '' && text.length <= LIMITS.zh) {
      items.push({ id: `${key}:t`, zh: text })
    }
  }
  content.vocabulary.forEach((word, i) => {
    if (!word.pinyin?.trim() || !isBlank(word.meaning?.vi) || word.text.length > LIMITS.zh) return
    items.push({ id: `v${i}`, zh: word.text, pinyin: word.pinyin })
  })
  return items
}

/** Fills only what is blank in `content` now; unknown ids are ignored and the first result for an id wins. */
function applyEach(results: AiFillResult[], apply: (id: string, vi: string) => boolean): number {
  const seen = new Set<string>()
  let filled = 0
  for (const { id, vi } of results) {
    if (seen.has(id)) continue
    seen.add(id)
    if (vi.trim() !== '' && apply(id, vi.trim())) filled++
  }
  return filled
}

export function applyReadingFill(content: ReadingContent, results: AiFillResult[]): { content: ReadingContent; filled: number } {
  let next = content
  const filled = applyEach(results, (id, vi) => {
    const vocab = /^v(\d+)$/.exec(id)
    if (vocab) {
      const index = Number(vocab[1])
      const word = next.vocabulary[index]
      if (!word || !isBlank(word.meaning?.vi)) return false
      next = { ...next, vocabulary: next.vocabulary.map((w, i) => (i === index ? { ...w, meaning: meaningWith(w, 'vi', vi) } : w)) }
      return true
    }
    const match = /^(.+):(t|w(\d+))$/.exec(id)
    const key = match?.[1] as SentenceKey | undefined
    const sentence = key && getSentence(next, key)
    if (!match || !key || !sentence) return false
    if (match[2] === 't') {
      if (!isBlank(sentence.translation.vi)) return false
      next = updateSentence(next, key, (s) => ({ ...s, translation: { ...s.translation, vi } }))
      return true
    }
    const index = Number(match[3])
    const word = sentence.words[index]
    if (!word || !isBlank(word.meaning?.vi)) return false
    next = updateSentence(next, key, (s) => setWord(s, index, { meaning: meaningWith(word, 'vi', vi) }))
    return true
  })
  return { content: next, filled }
}

export function topicSetBlanks(
  content: TopicSetContent,
  describe: (id: StudyItemId) => { zh: string; pinyin?: string } | undefined,
): AiFillItem[] {
  const items: AiFillItem[] = []
  // The name and description are translated from their English, like a grammar title
  for (const field of ['name', 'description'] as const) {
    const en = content[field].en?.trim()
    if (isBlank(content[field].vi) && en && en.length <= LIMITS.en) items.push({ id: field, zh: content.icon.trim() || '主题', en })
  }
  for (const id of new Set(content.itemIds)) {
    if (!isBlank(content.meanings[id]?.vi)) continue
    const info = describe(id)
    if (!info || info.zh.trim() === '' || info.zh.length > LIMITS.zh) continue
    items.push({ id: `item:${id}`, zh: info.zh, ...(info.pinyin && { pinyin: info.pinyin }) })
  }
  return items
}

export function applyTopicSetFill(content: TopicSetContent, results: AiFillResult[]): { content: TopicSetContent; filled: number } {
  const meanings = { ...content.meanings }
  const fields = { name: content.name, description: content.description }
  const filled = applyEach(results, (id, vi) => {
    if (id === 'name' || id === 'description') {
      if (!isBlank(fields[id].vi)) return false
      fields[id] = { ...fields[id], vi }
      return true
    }
    if (!id.startsWith('item:')) return false
    const itemId = id.slice(5) as StudyItemId
    if (!content.itemIds.includes(itemId) || !isBlank(meanings[itemId]?.vi)) return false
    meanings[itemId] = { ...meanings[itemId], vi }
    return true
  })
  return { content: filled === 0 ? content : { ...content, ...fields, meanings }, filled }
}

/** Blank English meanings, taken from the dictionary (no AI needed): what the editor shows beside each word. */
export function topicSetEnglishBlanks(content: TopicSetContent, englishOf: (id: StudyItemId) => string | undefined): StudyItemId[] {
  return [...new Set(content.itemIds)].filter((id) => isBlank(content.meanings[id]?.en) && !isBlank(englishOf(id)))
}

export function fillTopicSetEnglish(content: TopicSetContent, englishOf: (id: StudyItemId) => string | undefined): { content: TopicSetContent; filled: number } {
  const ids = topicSetEnglishBlanks(content, englishOf)
  if (ids.length === 0) return { content, filled: 0 }
  const meanings = { ...content.meanings }
  for (const id of ids) meanings[id] = { vi: meanings[id]?.vi ?? '', en: englishOf(id)!.trim() }
  return { content: { ...content, meanings }, filled: ids.length }
}

const sizeOf = (item: AiFillItem) => item.zh.length + (item.pinyin?.length ?? 0) + (item.context?.length ?? 0)

export function chunkItems(items: AiFillItem[]): AiFillItem[][] {
  const batches: AiFillItem[][] = []
  let batch: AiFillItem[] = []
  let total = 0
  for (const item of items) {
    if (batch.length >= LIMITS.items || total + sizeOf(item) > LIMITS.total) {
      batches.push(batch)
      batch = []
      total = 0
    }
    batch.push(item)
    total += sizeOf(item)
  }
  if (batch.length > 0) batches.push(batch)
  return batches
}

type GrammarFillState = { fields: GrammarContent; examples: { key: string; example: GrammarContentExample }[] }

/** Blank Vietnamese title/explanation (translated from their English) and example translations. */
export function grammarBlanks({ fields, examples }: GrammarFillState): AiFillItem[] {
  const items: AiFillItem[] = []
  const word = fields.word.trim()
  for (const id of ['title', 'explanation'] as const) {
    const en = fields[id].en?.trim()
    if (word && word.length <= LIMITS.zh && en && en.length <= LIMITS.en && isBlank(fields[id].vi)) items.push({ id, zh: word, en })
  }
  for (const { key, example } of examples) {
    const zh = example.zh.trim()
    if (!zh || zh.length > LIMITS.zh || !isBlank(example.translation.vi)) continue
    const en = example.translation.en?.trim()
    items.push({ id: `ex:${key}`, zh, ...(en && en.length <= LIMITS.en ? { en } : {}) })
  }
  return items
}

export function applyGrammarFill(state: GrammarFillState, results: AiFillResult[]): { state: GrammarFillState; filled: number } {
  let { fields, examples } = state
  const filled = applyEach(results, (id, vi) => {
    if (id === 'title' || id === 'explanation') {
      if (!isBlank(fields[id].vi)) return false
      fields = { ...fields, [id]: { ...fields[id], vi } }
      return true
    }
    const key = id.startsWith('ex:') ? id.slice(3) : undefined
    const target = examples.find((e) => e.key === key)
    if (!target || !isBlank(target.example.translation.vi)) return false
    examples = examples.map((e) => (e === target ? { ...e, example: { ...e.example, translation: { ...e.example.translation, vi } } } : e))
    return true
  })
  return { state: { fields, examples }, filled }
}

const sentenceText = (words: { text: string }[]) => words.map((w) => w.text).join('')

/** Blank word meanings, sentence translations and dialogue cells; ids start with `L<lessonId>:`. */
export function courseBlanks(course: CourseContent, hanziOf: (id: StudyItemId) => string | undefined): AiFillItem[] {
  const items: AiFillItem[] = []
  for (const lesson of course.chapters.flatMap((c) => c.lessons)) {
    for (const id of lesson.words) {
      const zh = hanziOf(id)
      if (zh && zh.length <= LIMITS.zh && isBlank(lesson.meanings?.[id]?.vi)) items.push({ id: `L${lesson.id}:w:${id}`, zh })
    }
    // A Korean lesson's own vocabulary
    // An empty row (being typed) is not sent, and a word twice (배 the pear, 배 the boat) once: the function refuses both
    const asked = new Set<string>()
    for (const word of lesson.vocab ?? []) {
      if (word.text.trim() === '' || asked.has(word.text) || word.text.length > LIMITS.zh || !isBlank(word.meaning.vi)) continue
      asked.add(word.text)
      items.push({ id: `L${lesson.id}:v:${word.text}`, zh: word.text, word: true })
    }
    lesson.sentences.forEach((sentence, i) => {
      const zh = sentenceText(sentence.words)
      if (zh.trim() !== '' && zh.length <= LIMITS.zh && isBlank(sentence.translation.vi)) items.push({ id: `L${lesson.id}:s${i}`, zh })
    })
    if (lesson.dialogue) items.push(...readingBlanks(lesson.dialogue).map((item) => ({ ...item, id: `L${lesson.id}:d:${item.id}` })))
  }
  return items
}

export function applyCourseFill(course: CourseContent, results: AiFillResult[]): { content: CourseContent; filled: number } {
  let next = course
  const edit = (lessonId: string, change: (lesson: LessonContent) => LessonContent | null) => {
    let done = false
    next = {
      ...next,
      chapters: next.chapters.map((c) => ({
        ...c,
        lessons: c.lessons.map((l) => {
          const changed = l.id === lessonId ? change(l) : null
          if (!changed) return l
          done = true
          return ordered(changed)
        }),
      })),
    }
    return done
  }
  const filled = applyEach(results, (id, vi) => {
    const lesson = next.chapters.flatMap((c) => c.lessons).find((l) => id.startsWith(`L${l.id}:`))
    if (!lesson) return false
    const rest = id.slice(lesson.id.length + 2)
    if (rest.startsWith('w:')) {
      const itemId = rest.slice(2) as StudyItemId
      if (!lesson.words.includes(itemId) || !isBlank(lesson.meanings?.[itemId]?.vi)) return false
      return edit(lesson.id, (l) => ({ ...l, meanings: { ...l.meanings, [itemId]: { ...l.meanings?.[itemId], vi } } }))
    }
    if (rest.startsWith('v:')) {
      const text = rest.slice(2)
      if (!(lesson.vocab ?? []).some((w) => w.text === text && isBlank(w.meaning.vi))) return false
      return edit(lesson.id, (l) => ({ ...l, vocab: (l.vocab ?? []).map((w) => (w.text === text && isBlank(w.meaning.vi) ? { ...w, meaning: { ...w.meaning, vi } } : w)) }))
    }
    if (rest.startsWith('d:')) {
      if (!lesson.dialogue) return false
      const result = applyReadingFill(lesson.dialogue, [{ id: rest.slice(2), vi }])
      return result.filled > 0 && edit(lesson.id, (l) => ({ ...l, dialogue: result.content }))
    }
    const index = /^s(\d+)$/.exec(rest) ? Number(rest.slice(1)) : -1
    const sentence = lesson.sentences[index]
    if (!sentence || !isBlank(sentence.translation.vi)) return false
    return edit(lesson.id, (l) => ({
      ...l,
      sentences: l.sentences.map((s, i) => (i === index ? { ...s, translation: { ...s.translation, vi } } : s)),
    }))
  })
  return { content: next, filled }
}
