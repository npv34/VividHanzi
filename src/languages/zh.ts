import { wordPinyinProblem } from '../features/content/reading.ts'
import { splitSyllables } from '../lib/tones.ts'
import type { LanguagePack } from './types.ts'

const HAN = /\p{Script=Han}/u

export const zhPack: LanguagePack = {
  code: 'zh',
  name: { vi: 'Tiếng Trung', en: 'Chinese' },
  levelName: 'HSK',
  exerciseTypes: ['flashcard', 'meaning-choice', 'hanzi-choice', 'pinyin-choice', 'tone-choice', 'match-pinyin', 'match-meaning', 'writing'],
  features: new Set(['dictionary', 'todaysWord', 'writing', 'readings', 'topicSets', 'grammar', 'pronunciation', 'hskStats']),
  wordProblem(word) {
    const problem = wordPinyinProblem(word)
    if (problem === 'missing') return `"${word.text}" thiếu pinyin`
    if (problem === 'mismatch') {
      const hanzi = Array.from(word.text).filter((character) => HAN.test(character)).length
      return `"${word.text}" có ${hanzi} chữ Hán nhưng pinyin có ${splitSyllables(word.pinyin ?? '').length} âm tiết`
    }
    return null
  },
}
