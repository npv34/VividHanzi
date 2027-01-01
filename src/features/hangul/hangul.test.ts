import { describe, expect, it } from 'vitest'
import { romanizeKorean } from '../speech/pronunciation/koreanTarget.ts'
import { isHangulWritable } from '../dictionary/hangulStrokes.ts'
import { seededRandom } from '../../lib/random.ts'
import { GROUPS, LETTERS, buildHangulSteps, soundAlike, syllable, type HangulQuestion } from './hangul.ts'

const questions = (group: number, seed = 1, canSpeak = true) =>
  buildHangulSteps(GROUPS[group]!, { canSpeak, random: seededRandom(seed) }).flatMap((step) => (step.kind === 'question' ? [step.question] : []))
const SEEDS = Array.from({ length: 30 }, (_, i) => i + 1)
const everyQuestion = GROUPS.flatMap((_, group) => SEEDS.flatMap((seed) => [...questions(group, seed), ...questions(group, seed, false)]))

describe('the letters', () => {
  it('are the 14 consonants and 10 vowels of the alphabet, then the 5 double ones and the 11 made of two', () => {
    expect(GROUPS.slice(0, 5).flatMap(({ letters }) => letters).filter((l) => LETTERS[l]!.kind === 'consonant')).toHaveLength(14)
    expect(GROUPS.slice(0, 5).flatMap(({ letters }) => letters).filter((l) => LETTERS[l]!.kind === 'vowel')).toHaveLength(10)
    expect(Object.keys(LETTERS)).toHaveLength(40)
    // Each taught once
    expect(GROUPS.flatMap(({ letters }) => letters).toSorted()).toEqual(Object.keys(LETTERS).toSorted())
  })

  it('can all be written, and are heard in a real syllable with the sound shown', () => {
    for (const [letter, { kind, sound, example }] of Object.entries(LETTERS)) {
      expect(isHangulWritable(letter), letter).toBe(true)
      const latin = romanizeKorean(example)
      // ㅇ is silent before a vowel
      expect(latin, letter).toBe(kind === 'vowel' ? sound : letter === 'ㅇ' ? 'a' : `${sound}a`)
    }
  })

  it('a syllable is put together from a consonant and a vowel', () => {
    expect(syllable('ㄴ', 'ㅏ')).toBe('나')
    expect(syllable('ㅎ', 'ㅣ')).toBe('히')
    expect(syllable('ㄲ', 'ㅘ')).toBe('꽈')
  })
})

describe('the steps of a group', () => {
  it('show and write each letter, then ask about every one of them', () => {
    const steps = buildHangulSteps(GROUPS[1]!, { canSpeak: true, random: seededRandom(3) })
    const { letters } = GROUPS[1]!
    expect(steps.slice(0, letters.length * 2).map((step) => (step.kind === 'question' ? '?' : `${step.kind} ${step.letter}`))).toEqual(letters.flatMap((l) => [`letter ${l}`, `write ${l}`]))
    expect(questions(1).filter((q) => q.kind !== 'syllable').map((q) => q.answer).toSorted()).toEqual([...letters].toSorted())
  })

  it('syllables use only letters taught so far, and always one of this group', () => {
    for (const group of GROUPS.keys()) {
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
    expect(questions(1).filter((q) => q.kind === 'syllable')).toHaveLength(4)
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
