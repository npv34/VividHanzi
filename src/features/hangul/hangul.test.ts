import { describe, expect, it } from 'vitest'
import { romanizeKorean } from '../speech/pronunciation/koreanTarget.ts'
import { isHangulWritable } from '../dictionary/hangulStrokes.ts'
import { seededRandom } from '../../lib/random.ts'
import { GROUPS, groupsTaughtIn, isFinal, letterText } from './groups.ts'
import { buildHangulSteps, buildLetterReview, compose, latinOf, LETTERS, lettersOf, soundAlike, syllable, type HangulQuestion, type HangulStep } from './hangul.ts'

const questions = (group: number, seed = 1, canSpeak = true) =>
  buildHangulSteps(GROUPS[group]!, { canSpeak, random: seededRandom(seed) }).flatMap((step) => (step.kind === 'question' ? [step.question] : []))
const stepsOf = <K extends HangulStep['kind']>(kind: K, group: number, seed = 1) =>
  buildHangulSteps(GROUPS[group]!, { canSpeak: true, random: seededRandom(seed) }).filter((step): step is Extract<HangulStep, { kind: K }> => step.kind === kind)
const FINALS = GROUPS.findIndex(({ id }) => id === 'finals-1')
const SEEDS = Array.from({ length: 30 }, (_, i) => i + 1)
const everyQuestion = GROUPS.flatMap((_, group) => SEEDS.flatMap((seed) => [...questions(group, seed), ...questions(group, seed, false)]))

describe('the letters', () => {
  it('are the 14 consonants and 10 vowels of the alphabet, then the 5 double ones and the 11 made of two', () => {
    expect(GROUPS.slice(0, 5).flatMap(({ letters }) => letters).filter((l) => LETTERS[l]!.kind === 'consonant')).toHaveLength(14)
    expect(GROUPS.slice(0, 5).flatMap(({ letters }) => letters).filter((l) => LETTERS[l]!.kind === 'vowel')).toHaveLength(10)
    expect(Object.keys(LETTERS).filter((letter) => !isFinal(letter))).toHaveLength(40)
    expect(Object.keys(LETTERS).filter(isFinal)).toHaveLength(7)
    // Each taught once
    expect(GROUPS.flatMap(({ letters }) => letters).toSorted()).toEqual(Object.keys(LETTERS).toSorted())
  })

  it('can all be written, and are heard in a real syllable with the sound shown', () => {
    for (const [letter, { kind, sound, example }] of Object.entries(LETTERS)) {
      expect(isHangulWritable(letterText(letter)), letter).toBe(true)
      expect(isHangulWritable(example), letter).toBe(true)
      const latin = romanizeKorean(example)
      // ㅇ is silent before a vowel
      expect(latin, letter).toBe(kind === 'vowel' ? sound : kind === 'final' ? `a${sound}` : letter === 'ㅇ' ? 'a' : `${sound}a`)
    }
  })

  it('a syllable is put together from a consonant and a vowel', () => {
    expect(syllable('ㄴ', 'ㅏ')).toBe('나')
    expect(syllable('ㅎ', 'ㅣ')).toBe('히')
    expect(syllable('ㄲ', 'ㅘ')).toBe('꽈')
    expect(syllable('ㄱ', 'ㅏ', '-ㅇ')).toBe('강')
    expect(compose(['ㄱ', 'ㅏ', '-ㅇ'])).toBe('강')
    expect(compose(['ㄱ', 'ㅏ', 'ㄱ'])).toBe('각')
    // No syllable: shown as they are
    expect(compose(['ㅏ', 'ㄱ'])).toBe('ㅏ ㄱ')
    expect(compose(['ㄱ'])).toBe('ㄱ')
    expect(compose([])).toBe('')
  })
})

describe('the steps of a group', () => {
  it('show and write each letter, then ask about every one of them', () => {
    const steps = buildHangulSteps(GROUPS[1]!, { canSpeak: true, random: seededRandom(3) })
    const { letters } = GROUPS[1]!
    expect(steps.slice(0, letters.length * 2).map((step) => ('letter' in step ? `${step.kind} ${step.letter}` : '?'))).toEqual(letters.flatMap((l) => [`letter ${l}`, `write ${l}`]))
    expect(questions(1).filter((q) => q.kind !== 'syllable').map((q) => q.answer).toSorted()).toEqual([...letters].toSorted())
  })

  it('syllables use only letters taught so far, and always one of this group', () => {
    for (const group of GROUPS.keys()) {
      if (group === FINALS) continue
      const known = new Set(GROUPS.slice(0, group + 1).flatMap(({ letters }) => letters))
      for (const seed of SEEDS)
        for (const question of questions(group, seed)) {
          if (question.kind !== 'syllable') continue
          expect(question.parts!.every((part) => known.has(part)), question.answer).toBe(true)
          expect(question.parts!.some((part) => GROUPS[group]!.letters.includes(part)), question.answer).toBe(true)
        }
    }
    // The first group has vowels only: nothing to put together yet
    expect(questions(0).some((q) => q.kind === 'syllable')).toBe(false)
    expect(questions(1).filter((q) => q.kind === 'syllable')).toHaveLength(2)
    expect(stepsOf('compose', 1)).toHaveLength(2)
  })

  it('every question has four options, the answer once, and no other that sounds the same', () => {
    for (const { options, answer, heard } of everyQuestion as HangulQuestion[]) {
      expect(new Set(options).size).toBe(4)
      expect(options.filter((option) => option === answer)).toHaveLength(1)
      for (const option of options) if (option !== answer) expect(soundAlike(option, answer), `${option} ${answer} ${heard}`).toBe(false)
    }
  })

  it('without a Korean voice nothing is asked by ear', () => {
    for (const group of GROUPS.keys()) expect(questions(group, 1, false).some((q) => q.heard)).toBe(false)
    expect(questions(1).some((q) => q.heard)).toBe(true)
  })
})

describe('putting a syllable together', () => {
  it('can be done with the tiles there, in one way only', () => {
    for (const group of GROUPS.keys())
      for (const seed of SEEDS)
        for (const { answer, parts, tiles } of stepsOf('compose', group, seed)) {
          expect(compose(parts)).toBe(answer)
          for (const part of parts) expect(tiles).toContain(part)
          // No other choice of tiles sounds like the answer
          const texts = tiles.map(letterText)
          const made = new Set<string>()
          for (const [i, a] of texts.entries())
            for (const [j, b] of texts.entries()) {
              if (i === j) continue
              if (parts.length === 2) made.add(compose([a, b]))
              else for (const [k, c] of texts.entries()) if (k !== i && k !== j) made.add(compose([a, b, c]))
            }
          expect([...made].filter((one) => /^[가-힣]$/u.test(one) && soundAlike(one, answer)), `${answer}: ${texts.join(' ')}`).toEqual([answer])
        }
  })
})

describe('matching', () => {
  it('pairs letters no two of which sound or are written alike', () => {
    for (const group of GROUPS.keys())
      for (const seed of SEEDS)
        for (const { letters, sounds } of stepsOf('match', group, seed)) {
          expect(new Set(letters.map(latinOf)).size).toBe(letters.length)
          expect(sounds.toSorted()).toEqual(letters.toSorted())
        }
    expect(stepsOf('match', 0)[0]!.letters).toHaveLength(4)
  })
})

describe('final consonants', () => {
  it('are each asked in a syllable, among the same syllable with other ends', () => {
    for (const seed of SEEDS) {
      const asked = questions(FINALS, seed)
      expect(asked.map(({ parts }) => parts![2]).toSorted()).toEqual([...GROUPS[FINALS]!.letters].toSorted())
      for (const { answer, options, parts } of asked) {
        expect(answer).toBe(syllable(parts![0]!, parts![1]!, parts![2]))
        for (const option of options) expect(GROUPS[FINALS]!.letters.map((end) => syllable(parts![0]!, parts![1]!, end))).toContain(option)
      }
    }
  })
  it('can be practised by someone who met no other letter', () => {
    const steps = buildLetterReview(['-ㄱ', '-ㄴ', '-ㄷ'], { canSpeak: true, random: seededRandom(1), known: [] })
    expect(steps.length).toBeGreaterThanOrEqual(3)
    for (const step of steps) expect(lettersOf(step)).toEqual(['ㄱ', 'ㅏ', expect.stringMatching(/^-/)])
  })
})

describe('groupsTaughtIn', () => {
  it('takes every letter of a group to be named; the final ones with 받침 too', () => {
    expect(groupsTaughtIn('Học ㅑ ㅕ ㅛ ㅠ')).toEqual(['vowels-2'])
    expect(groupsTaughtIn('Học ㅑ ㅕ ㅛ')).toEqual([])
    expect(groupsTaughtIn('ㄱ, ㄴ, ㄷ, ㄹ, ㅁ, ㅂ, ㅇ')).toEqual(['consonants-1'])
    expect(groupsTaughtIn('받침: ㄱ, ㄴ, ㄷ, ㄹ, ㅁ, ㅂ, ㅇ')).toEqual(['consonants-1', 'finals-1'])
  })
})
