import { describe, expect, it } from 'vitest'
import { seededRandom } from '../../lib/random.ts'
import type { LessonSentence } from '../content/course.ts'
import { hskDictionary } from '../dictionary/hskDictionary.ts'
import { getStudyItem, type StudyItem, type StudyItemId } from '../dictionary/studyItem.ts'
import {
  buildDictation,
  buildFillBlank,
  buildListenChoice,
  buildListenMeaning,
  buildListenTones,
  buildPictureChoice,
  buildSentenceOrder,
  isChoiceCorrect,
  isDictationCorrect,
  isSentenceOrderCorrect,
  tonePairOf,
} from './exercises.ts'
import type { LessonExercise } from './types.ts'

const sentence = (texts: string[], blank?: number): LessonSentence => ({
  words: texts.map((text) => ({ text })),
  translation: { vi: 'x' },
  ...(blank === undefined ? {} : { blank }),
})
type Order = Extract<LessonExercise, { type: 'sentence-order' }>
const order = (s: LessonSentence, extra: string[] = []) => buildSentenceOrder(s, extra, seededRandom(1), false) as Order

describe('buildSentenceOrder', () => {
  it('skips punctuation and adds at most 2 distractors that share no text with a real tile', () => {
    const ex = order(sentence(['我', '爱', '你', '。']), ['我', '他', '她', '们', '你'])
    expect(ex.tiles).not.toContain('。')
    expect(ex.tiles.filter((t) => t === '我')).toHaveLength(1)
    expect(ex.tiles.length).toBe(5)
    expect(new Set(ex.tiles).size).toBe(ex.tiles.length)
  })
  it('returns null for punctuation-only, a single tile, or more than 12 tiles', () => {
    expect(order(sentence(['。', '！']))).toBeNull()
    expect(order(sentence(['我', '。']))).toBeNull()
    expect(order(sentence(Array(13).fill('我')))).toBeNull()
  })
  it('rejects extra tiles overlapping the real ones, in both directions', () => {
    expect(order(sentence(['你', '好', '吗']), ['你好']).tiles).toHaveLength(3)
    expect(order(sentence(['你好', '吗']), ['你', '好']).tiles).toHaveLength(2)
  })
  it('builds with exactly 2 and 12 tiles; 13 is null', () => {
    expect(order(sentence(['我', '你']))).not.toBeNull()
    expect(order(sentence(Array(12).fill('我')))).not.toBeNull()
    expect(order(sentence(Array(13).fill('我')))).toBeNull()
  })
  it('treats a word mixing hanzi and punctuation as one tile', () => {
    const ex = order(sentence(['你好，', '吗']))
    expect(ex.tiles).toHaveLength(2)
    expect(isSentenceOrderCorrect(ex, ['你好，', '吗'])).toBe(true)
    expect(isSentenceOrderCorrect(ex, ['吗', '你好，'])).toBe(false)
  })
  it('is deterministic', () => {
    const s = sentence(['我', '爱', '你'])
    expect(order(s, ['他', '她']).tiles).toEqual(order(s, ['他', '她']).tiles)
  })
})

describe('isSentenceOrderCorrect', () => {
  it('accepts swapping two identical tiles and rejects wrong order or distractors', () => {
    const ex = order(sentence(['我', '和', '我']), ['他'])
    expect(isSentenceOrderCorrect(ex, ['我', '和', '我'])).toBe(true)
    expect(isSentenceOrderCorrect(ex, ['和', '我', '我'])).toBe(false)
    expect(isSentenceOrderCorrect(ex, ['我', '和', '他'])).toBe(false)
  })
  it('ignores punctuation in the sentence', () => {
    expect(isSentenceOrderCorrect(order(sentence(['我', '爱', '你', '。'])), ['我', '爱', '你'])).toBe(true)
  })
})

describe('buildFillBlank', () => {
  it('rejects a blank with non-Han characters', () => {
    expect(buildFillBlank(sentence(['嗯，', '你'], 0), ['他', '她', '们', '它'], seededRandom(2))).toBeNull()
  })
  const s = sentence(['我', '爱', '你'], 1)
  it('has the answer once, three distinct distractors', () => {
    const ex = buildFillBlank(s, ['爱', '他', '他', '她', '们', '我'], seededRandom(2)) as Extract<LessonExercise, { type: 'fill-blank' }>
    expect(ex.answer).toBe('爱')
    expect(ex.options).toHaveLength(4)
    expect(ex.options.filter((o) => o === '爱')).toHaveLength(1)
    expect(new Set(ex.options).size).toBe(4)
    expect(isChoiceCorrect(ex, '爱')).toBe(true)
    expect(isChoiceCorrect(ex, '他')).toBe(false)
  })
  it('returns null without blank, with a bad blank, or too few distractors', () => {
    expect(buildFillBlank(sentence(['我', '爱']), ['a', '他', '她', '们'], seededRandom(2))).toBeNull()
    expect(buildFillBlank(sentence(['我'], 5), ['他', '她', '们', '它'], seededRandom(2))).toBeNull()
    expect(buildFillBlank(s, ['爱', '他', '他', '她'], seededRandom(2))).toBeNull()
  })
})

describe('isChoiceCorrect', () => {
  it('grades comprehension by index', () => {
    const ex: LessonExercise = { type: 'comprehension', question: { prompt: { vi: 'q' }, options: [{ vi: 'a' }, { vi: 'b' }], answer: 1 } }
    expect(isChoiceCorrect(ex, 1)).toBe(true)
    expect(isChoiceCorrect(ex, 0)).toBe(false)
  })
  it('grades listen-choice by study item id', () => {
    const item = { kind: 'word', entry: { id: 'a', hanzi: '爱' } } as unknown as StudyItem
    const other = { kind: 'word', entry: { id: 'b', hanzi: '他' } } as unknown as StudyItem
    const ex: LessonExercise = { type: 'listen-choice', item, options: [item, other] }
    expect(isChoiceCorrect(ex, item)).toBe(true)
    expect(isChoiceCorrect(ex, other)).toBe(false)
  })
})

const mk = (id: string, hanzi: string, pinyin: string, meaning: string) =>
  ({ kind: 'word', entry: { id, hanzi, pinyin, meanings: { en: [meaning] } } }) as unknown as StudyItem

describe('buildListenChoice', () => {
  const item = mk('a', '他', 'tā', 'he')
  const homophone = mk('h', '她', 'tā', 'she')
  const others = [mk('b', '爱', 'ài', 'love'), mk('c', '吃', 'chī', 'eat'), mk('d', '大', 'dà', 'big'), mk('e', '好', 'hǎo', 'good')]
  it('builds 4 options and never offers a homophone', () => {
    for (let seed = 0; seed < 30; seed++) {
      const ex = buildListenChoice(item, [homophone, ...others], seededRandom(seed)) as Extract<LessonExercise, { type: 'listen-choice' }>
      expect(ex.options).toHaveLength(4)
      expect(ex.options).toContain(item)
      expect(ex.options).not.toContain(homophone)
    }
  })
  it('fills up from the preferred pools in turn, still without homophones or shared meanings', () => {
    const sameMeaning = mk('s', '喜', 'xǐ', 'love')
    for (let seed = 0; seed < 30; seed++) {
      const ex = buildListenChoice(item, others, seededRandom(seed), [[homophone, others[0]!], [sameMeaning, others[1]!]]) as Extract<LessonExercise, { type: 'listen-choice' }>
      expect(ex.options).toHaveLength(4)
      expect(ex.options).toEqual(expect.arrayContaining([item, others[0], others[1]]))
      expect(ex.options).not.toContain(homophone)
      expect(ex.options).not.toContain(sameMeaning)
    }
  })
  it('returns null when there are not enough distractors', () => {
    const item = { kind: 'word', entry: { id: 'a', hanzi: '爱', pinyin: 'ai', meanings: 'love' } } as unknown as StudyItem
    expect(buildListenChoice(item, [item], seededRandom(1))).toBeNull()
  })

  it('asks Korean words too: having no pinyin does not make them sound the same', () => {
    const korean = [['사과', 'apple'], ['우유', 'milk'], ['학생', 'student'], ['물', 'water']].map(([text, en]): StudyItem => ({ kind: 'word', entry: { id: text!, hanzi: text!, pinyin: '', meanings: { en: [en!] } } }))
    const exercise = buildListenChoice(korean[0]!, korean, seededRandom(1))
    expect(exercise?.type === 'listen-choice' && exercise.options).toHaveLength(4)
  })
})

describe('buildPictureChoice', () => {
  const [apple, cat, book, tea, sun] = [
    mk('1', '苹果', 'píng guǒ', 'apple'), mk('2', '猫', 'māo', 'cat'), mk('3', '书', 'shū', 'book'), mk('4', '茶', 'chá', 'tea'),
    mk('5', '太阳', 'tài yáng', 'sun'),
  ]
  const fine = mk('6', '晴', 'qíng', 'sunny') // same picture as 太阳
  const plain = mk('7', '爱', 'ài', 'love')
  const exercise = (item: StudyItem, pool: StudyItem[], seed = 1) =>
    buildPictureChoice(item, pool, seededRandom(seed)) as Extract<LessonExercise, { type: 'picture-choice' }> | null

  it('builds 4 options with the answer and distinct pictures', () => {
    for (let seed = 0; seed < 30; seed++) {
      const ex = exercise(sun, [fine, plain, apple, cat, book, tea], seed)!
      expect(ex.options).toHaveLength(4)
      expect(ex.options).toContain(sun)
      expect(ex.options).not.toContain(fine)
      expect(ex.options).not.toContain(plain)
    }
  })
  it('is null for a word without a picture, or without 3 other pictured words', () => {
    expect(exercise(plain, [apple, cat, book, tea])).toBeNull()
    expect(exercise(apple, [cat, book, plain])).toBeNull()
    expect(exercise(sun, [fine, cat, book])).toBeNull()
  })
  it('grades by study item id', () => {
    const ex = exercise(apple, [cat, book, tea])!
    expect(isChoiceCorrect(ex, apple)).toBe(true)
    expect(isChoiceCorrect(ex, cat)).toBe(false)
  })
})

describe('Korean sentences', () => {
  it('fills a Korean blank, with distractors from the other Hangul words', () => {
    const exercise = buildFillBlank(sentence(['사과를', '먹어요', '.'], 0), ['먹어요', '배를', '물을', '.'], seededRandom(1))
    expect(exercise && exercise.type === 'fill-blank' && exercise.answer).toBe('사과를')
    expect(exercise && exercise.type === 'fill-blank' && [...exercise.options].sort()).toEqual(['물을', '배를', '사과를', '먹어요'].sort())
  })
  it('orders the Hangul words of a sentence, not its punctuation', () => {
    const exercise = order(sentence(['사과를', '먹어요', '.']))
    expect([...exercise.tiles].sort()).toEqual(['먹어요', '사과를'])
  })
})

describe('listening for tones', () => {
  const word = (id: StudyItemId) => getStudyItem(hskDictionary, id)!

  it('asks the tones of two-syllable words, not those said with other tones', () => {
    expect(tonePairOf(word('word:老师'))).toBe('3-1')
    expect(tonePairOf(word('word:谢谢'))).toBe('4-5')
    // Said 2-3; 不 and 一 follow the next tone
    expect(tonePairOf(word('word:可以'))).toBeUndefined()
    expect(tonePairOf(word('word:不过'))).toBeUndefined()
    expect(tonePairOf(word('word:一起'))).toBeUndefined()
    expect(tonePairOf(word('word:水'))).toBeUndefined()
    expect(tonePairOf(word('word:不客气'))).toBeUndefined()
  })

  it('offers pairs one tone away, never 3-3 (heard as 2-3)', () => {
    for (let seed = 1; seed < 20; seed++) {
      const exercise = buildListenTones(word('word:朋友'), seededRandom(seed))
      if (exercise?.type !== 'listen-tones') throw new Error('not built')
      expect(exercise.answer).toBe('2-5')
      expect(new Set(exercise.options).size).toBe(4)
      expect(exercise.options).toContain('2-5')
      expect(exercise.options).not.toContain('3-3')
      for (const option of exercise.options) expect(option.startsWith('2-') || option.endsWith('-5')).toBe(true)
      expect(isChoiceCorrect(exercise, '2-5')).toBe(true)
      expect(isChoiceCorrect(exercise, exercise.options.find((o) => o !== '2-5')!)).toBe(false)
    }
    const nextTo33 = buildListenTones(word('word:老师'), seededRandom(3))
    if (nextTo33?.type !== 'listen-tones') throw new Error('not built')
    expect(nextTo33.options).not.toContain('3-3')
  })
})

describe('dictation', () => {
  const said: LessonSentence = {
    words: [{ text: '我', pinyin: 'wǒ' }, { text: '喝', pinyin: 'hē' }, { text: '绿茶', pinyin: 'lǜ chá' }, { text: '。' }],
    translation: { vi: 'Tôi uống trà xanh.' },
  }

  it('takes the characters, or the pinyin with or without tones', () => {
    for (const typed of ['我喝绿茶', '我 喝 绿茶。', 'wǒ hē lǜ chá', 'wo he lv cha', 'Wo3 he1 lu4 cha2', 'wohelucha'])
      expect(isDictationCorrect(said, typed), typed).toBe(true)
    for (const typed of ['我喝红茶', '我喝', 'wo he cha', '', '   ']) expect(isDictationCorrect(said, typed), typed).toBe(false)
  })

  it('wants the characters when a word has no pinyin, and Hangul in Korean', () => {
    const noPinyin = { ...said, words: said.words.map(({ text }) => ({ text })) }
    expect(isDictationCorrect(noPinyin, 'wo he lv cha')).toBe(false)
    expect(isDictationCorrect(noPinyin, '我喝绿茶')).toBe(true)
    const korean: LessonSentence = { words: [{ text: '사과를' }, { text: '먹어요' }, { text: '.' }], translation: { vi: 'Ăn táo.' } }
    expect(isDictationCorrect(korean, '사과를 먹어요')).toBe(true)
    expect(isDictationCorrect(korean, '사과 먹어요')).toBe(false)
  })

  it('is asked of sentences short enough to keep in mind', () => {
    expect(buildDictation(said)).toEqual({ type: 'dictation', sentence: said })
    const long = { ...said, words: Array.from('我们今天下午一起去图书馆看书').map((text) => ({ text })) }
    expect(buildDictation(long)).toBeNull()
    expect(buildDictation({ ...said, words: [{ text: '好' }, { text: '。' }] })).toBeNull()
  })
})

describe('buildListenMeaning', () => {
  const said = (text: string, vi: string, pinyin?: string): LessonSentence => ({
    words: text.split(' ').map((word, i) => ({ text: word, ...(pinyin && { pinyin: pinyin.split(' ')[i]! }) })),
    translation: { vi },
  })
  const target = said('他 是 学生', 'Anh ấy là học sinh')
  const others = [said('你 好', 'Xin chào'), said('我 喝 茶', 'Tôi uống trà'), said('我 爱 你', 'Tôi yêu bạn'), said('再见', 'Tạm biệt')]
  const build = (near: LessonSentence[], far: LessonSentence[] = [], of = target) =>
    buildListenMeaning(of, [near, far], seededRandom(1)) as Extract<LessonExercise, { type: 'listen-meaning' }> | null

  it('offers the meaning of the sentence and three others, one of them right', () => {
    const ex = build([target, ...others])!
    expect(ex.options).toHaveLength(4)
    expect(ex.options.filter((_, index) => isChoiceCorrect(ex, index))).toEqual([target.translation])
  })
  it('takes the nearest sentences first', () => {
    const ex = build(others.slice(0, 2), [said('不 是', 'Không phải')])!
    expect(ex.options.map((o) => o.vi)).toEqual(expect.arrayContaining(['Xin chào', 'Tôi uống trà', 'Không phải']))
  })
  it('never offers a sentence said alike, nor the same meaning twice', () => {
    const near = [said('她 是 学生', 'Cô ấy là học sinh'), said('他 是 学生 。', 'Khác'), said('您 好', ' xin chào '), ...others]
    const texts = build(near)!.options.map((o) => o.vi.trim().toLowerCase())
    expect(texts).not.toContain('cô ấy là học sinh')
    expect(texts).not.toContain('khác')
    expect(new Set(texts).size).toBe(4)
    const shi = said('他 事', 'Việc của anh ấy', 'tā shì')
    expect(build([shi, ...others.slice(0, 2)], [], said('她 是', 'Là cô ấy', 'tā shì'))).toBeNull()
  })
  it('needs a meaning and enough other sentences', () => {
    expect(build(others.slice(0, 2))).toBeNull()
    expect(build(others, [], said('他 是 学生', ' '))).toBeNull()
    expect(build([said('一', ''), ...others.slice(0, 2)])).toBeNull()
  })
})
