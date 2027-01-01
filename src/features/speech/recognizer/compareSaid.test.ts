import { describe, expect, it } from 'vitest'
import type { LessonSentence } from '../../content/course.ts'
import { compareSaid, hanziNumbers } from './compareSaid.ts'

const sentence = (...words: [text: string, pinyin?: string][]): LessonSentence => ({ words: words.map(([text, pinyin]) => ({ text, ...(pinyin && { pinyin }) })), translation: { vi: '' } })
const she = sentence(['她', 'tā'], ['喜欢', 'xǐ huan'], ['喝', 'hē'], ['茶', 'chá'], ['。'])

describe('hanziNumbers', () => {
  it.each([
    ['8月21日', '八月二十一日'],
    ['一天有24个小时', '一天有二十四个小时'],
    ['50步笑100步', '五十步笑一百步'],
    ['10个', '十个'],
    ['105块', '一百零五块'],
    ['2024年', '二零二四年'],
    ['1500人', '一千五百人'],
  ])('%s → %s', (digits, hanzi) => expect(hanziNumbers(digits)).toBe(hanzi))
})

describe('compareSaid', () => {
  it('the same sounds are the same sentence: 他 for 她, no punctuation', async () => {
    expect(await compareSaid('他喜欢喝茶', she)).toEqual({ same: true, said: [true, true, true, true, true] })
  })

  it('a number written in digits is the one of the sentence', async () => {
    const day = sentence(['八月', 'bā yuè'], ['二十一', 'èr shí yī'], ['日', 'rì'])
    expect((await compareSaid('8月21日。', day)).same).toBe(true)
  })

  it('otherwise tells which characters were said, in order', async () => {
    expect(await compareSaid('我喜欢茶。', she)).toEqual({ same: false, said: [false, true, true, false, true] })
  })

  it('said the whole sentence and more is not the same', async () => {
    expect(await compareSaid('她喜欢喝茶吗', she)).toEqual({ same: false, said: [true, true, true, true, true] })
  })

  it('nothing recognized says nothing', async () => {
    expect(await compareSaid('', she)).toEqual({ same: false, said: [false, false, false, false, false] })
  })

  it('Korean goes by words, whatever the spaces, and reads digits both ways', async () => {
    const family = sentence(['가족이'], [' '], ['네'], [' '], ['명'], [' '], ['있어요'], ['.'])
    expect(await compareSaid('가족이 네명 있어요.', family)).toEqual({ same: true, said: [true, true, true, true] })
    expect((await compareSaid('가족이 4명 있어요', family)).same).toBe(true)
    expect(await compareSaid('가족이 있어요', family)).toEqual({ same: false, said: [true, false, false, true] })
  })

  it.each([
    ['我去。', sentence(['我', 'wǒ'], ['去', 'qù'], ['KTV'])],
    ['我叫Anna', sentence(['我', 'wǒ'], ['叫', 'jiào'], ['David'])],
    ['我有个苹果', sentence(['我', 'wǒ'], ['有', 'yǒu'], ['3'], ['个', 'gè'], ['苹果', 'píng guǒ'])],
    ['시에 만나요', sentence(['3시에'], [' '], ['만나요'])],
    ['打五十折', sentence(['打', 'dǎ'], ['50%'], ['折', 'zhé'])],
    ['저는 학생 100', sentence(['저는'], [' '], ['학생'])],
  ])('"%s" is not the same as a sentence with other letters or numbers', async (text, other) => {
    expect((await compareSaid(text, other)).same).toBe(false)
  })

  it.each([
    ['我去ktv', sentence(['我', 'wǒ'], ['去', 'qù'], ['KTV'])],
    ['我有3个苹果', sentence(['我', 'wǒ'], ['有', 'yǒu'], ['3'], ['个', 'gè'], ['苹果', 'píng guǒ'])],
    ['2点半', sentence(['两', 'liǎng'], ['点', 'diǎn'], ['半', 'bàn'])],
    ['我有200本书', sentence(['我', 'wǒ'], ['有', 'yǒu'], ['两百', 'liǎng bǎi'], ['本', 'běn'], ['书', 'shū'])],
    ['50%', sentence(['百分之五十', 'bǎi fēn zhī wǔ shí'])],
    ['10시30분', sentence(['열'], [' '], ['시'], [' '], ['삼십'], [' '], ['분'])],
    ['100원이에요', sentence(['백'], [' '], ['원이에요'])],
    ['3000원이에요', sentence(['삼천'], [' '], ['원이에요'])],
    ['15000원', sentence(['만'], [' '], ['오천'], [' '], ['원'])],
    ['3시에 만나요', sentence(['3시에'], [' '], ['만나요'])],
  ])('"%s" is the sentence, its numbers written another way', async (text, same) => {
    expect((await compareSaid(text, same)).same).toBe(true)
  })

  it('二 said for 两 is not the same when it was not a digit', async () => {
    expect((await compareSaid('二点半', sentence(['两', 'liǎng'], ['点', 'diǎn'], ['半', 'bàn']))).same).toBe(false)
  })
})
