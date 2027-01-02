import { describe, expect, it } from 'vitest'
import { addDays } from '../../lib/dates.ts'
import { seededRandom } from '../../lib/random.ts'
import type { StudyItem, StudyItemId } from '../dictionary/studyItem.ts'
import { dictionaryMeanings } from '../meanings/resolveMeaning.ts'
import { createEmptyProgress, markItemKnown, recordAnswer, setItemExcluded } from '../progress/progress.ts'
import { mixInOldWords, pickOldWords } from './oldWords.ts'
import type { LessonStep } from './steps.ts'

const now = new Date(2026, 8, 28, 18)
const ago = (days: number) => addDays(now, -days)
const entry = (hanzi: string, en: string) => ({ kind: 'word', entry: { id: hanzi, hanzi, pinyin: 'x', meanings: { en: [en] } } }) as unknown as StudyItem

describe('pickOldWords', () => {
  const answered = (id: StudyItemId, days: number, progress = createEmptyProgress()) => recordAnswer(progress, id, true, ago(days))

  it('takes due words, the ones most likely forgotten first, at most three', () => {
    let progress = createEmptyProgress()
    for (const [id, days] of [['word:山', 3], ['word:水', 20], ['word:书', 9], ['word:茶', 5], ['word:狗', 1]] as const) progress = answered(id, days, progress)
    expect(pickOldWords(progress, [], 'zh', now)).toEqual(['word:水', 'word:书', 'word:茶'])
  })

  it('leaves out the words of the lesson, of another language, excluded, or never answered', () => {
    let progress = answered('word:山', 9)
    progress = setItemExcluded(answered('word:水', 9, progress), 'word:水', true, now)
    progress = markItemKnown(answered('word:사과', 9, progress), 'word:书', ago(60))
    expect(pickOldWords(progress, ['word:山'], 'zh', now)).toEqual([])
    expect(pickOldWords(progress, ['word:山'], 'ko', now)).toEqual(['word:사과'])
  })
})

describe('mixInOldWords', () => {
  const words = ['他', '爱', '吃', '大', '好', '书'].map((hanzi, i) => entry(hanzi, `m${i}`))
  const steps = words.flatMap((item): LessonStep[] => [
    { kind: 'intro', item, section: 'vocab' },
    { kind: 'writing', item, section: 'vocab' },
  ])
  const old = [entry('山', 'mountain'), entry('水', 'water'), entry('茶', 'tea')]
  const mix = (from: LessonStep[], oldWords = old) => mixInOldWords(from, oldWords, { pool: [...words, ...old], random: seededRandom(1), meanings: dictionaryMeanings })

  it('spreads a question on each through the lesson, never first nor between a word and its exercise', () => {
    const mixed = mix(steps)
    const at = mixed.flatMap((step, i) => (step.section === 'recall' ? [i] : []))
    expect(at).toHaveLength(3)
    expect(mixed.filter((step) => step.section !== 'recall')).toEqual(steps)
    for (const i of at) {
      expect(mixed[i - 1]?.kind).toBe('writing')
      expect(mixed[i]).toMatchObject({ kind: 'practice', exercise: { type: 'meaning-choice' } })
    }
    expect(at[2]! - at[0]!).toBeGreaterThan(4)
  })

  it('adds one for every four steps at most', () => {
    expect(mix(steps.slice(0, 8)).filter((step) => step.section === 'recall')).toHaveLength(2)
    expect(mix(steps.slice(0, 2))).toEqual(steps.slice(0, 2))
  })
})
