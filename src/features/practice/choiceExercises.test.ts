import { describe, expect, it } from 'vitest'
import { hskDictionary } from '../dictionary/hskDictionary.ts'
import { listStudyItems, type StudyItem } from '../dictionary/studyItem.ts'
import { seededRandom } from '../../test/random.ts'
import {
  CHOICE_OPTION_COUNT,
  dictionaryLanguage,
  getMeaningClues,
  getMeaningLabel,
  getPinyinLabel,
  hanziChoiceDefinition,
  isCorrectOption,
  meaningChoiceDefinition,
  meaningText,
  pickDistractors,
  pickMeaningDistractors,
  pinyinChoiceDefinition,
} from './choiceExercises.ts'
import { dictionaryMeanings, type MeaningResolver } from '../meanings/resolveMeaning.ts'
import { shuffle } from '../../lib/random.ts'

function character(hanzi: string, pinyin: string[], meanings: string[]): StudyItem {
  return { kind: 'character', entry: { id: hanzi, hanzi, pinyin, meanings: { en: meanings }, hskLevel: 1 } }
}

function word(hanzi: string, pinyin: string, meanings: string[]): StudyItem {
  return { kind: 'word', entry: { id: hanzi, hanzi, pinyin, meanings: { en: meanings }, hskLevel: 1 } }
}

const hanziOf = (items: readonly StudyItem[]) => items.map((item) => item.entry.hanzi)

describe('getMeaningClues', () => {
  it('removes parentheses that quote the hanzi itself', () => {
    expect(getMeaningClues(character('大', ['dà'], ['big; large', 'eldest (as in 大姐)']))).toEqual([
      'big; large',
      'eldest',
    ])
  })

  it('discards meanings that still reveal the hanzi', () => {
    expect(getMeaningClues(character('漂', ['piào'], ['used in 漂亮']))).toEqual([])
  })

  it('keeps parentheses and hanzi that reveal nothing', () => {
    const item = character('你', ['nǐ'], ['you (informal, as opposed to courteous 您)'])
    expect(getMeaningClues(item)).toEqual(['you (informal, as opposed to courteous 您)'])
  })
})

describe('getMeaningLabel', () => {
  it('has two meanings at most, the second only if both are short', () => {
    expect(getMeaningLabel(word('钱', 'qián', ['money', 'coin', 'fee']))).toBe('money; coin')
    expect(getMeaningLabel(word('水', 'shuǐ', ['water', 'additional charges or income']))).toBe('water')
  })

  it('joins meanings while they fit', () => {
    // With the third one it would exceed 40 characters
    expect(getMeaningLabel(word('朋友', 'péng you', ['friend', 'companion', 'boyfriend or girlfriend']))).toBe(
      'friend; companion',
    )
    expect(getMeaningLabel(word('爱', 'ài', ['to love; to be fond of; to like', 'affection']))).toBe(
      'to love; to be fond of; to like',
    )
  })

  it('always includes the first meaning, even if it is long', () => {
    const long = 'plural marker for pronouns, and nouns referring to individuals'
    expect(getMeaningLabel(character('们', ['men'], [long, 'other']))).toBe(long)
  })
})

describe('getPinyinLabel', () => {
  it('uses the first reading of a character with several', () => {
    expect(getPinyinLabel(character('了', ['le', 'liǎo'], ['completed action marker']))).toBe('le')
  })
})

describe('pickDistractors', () => {
  const pool = [
    word('朋友', 'péng you', ['friend']),
    word('喜欢', 'xǐ huan', ['to like; to be fond of']),
    word('爱', 'ài', ['to love; to be fond of; to like']),
    word('老师', 'lǎo shī', ['teacher']),
    word('医生', 'yī shēng', ['doctor']),
    word('学生', 'xué sheng', ['student']),
    word('飞机', 'fēi jī', ['airplane']),
    character('好', ['hǎo'], ['good']),
  ]

  it('does not include the answer, another item kind or synonyms', () => {
    const distractors = pickDistractors('meaning-choice', pool[1]!, pool) // 喜欢

    expect(distractors).toHaveLength(CHOICE_OPTION_COUNT - 1)
    // 爱 shares "to like" and 好 is a character
    expect(hanziOf(distractors)).not.toContain('喜欢')
    expect(hanziOf(distractors)).not.toContain('爱')
    expect(hanziOf(distractors)).not.toContain('好')
  })

  it('falls back to the other item kind when its own kind runs short', () => {
    const small = [word('老师', 'lǎo shī', ['teacher']), word('学生', 'xué sheng', ['student']), character('好', ['hǎo'], ['good'])]
    expect(hanziOf(pickDistractors('meaning-choice', small[0]!, small))).toEqual(['学生', '好'])
  })

  it('prefers distractors with the same number of characters', () => {
    // 爱 has a single character: it goes to the end and is not needed
    expect(hanziOf(pickDistractors('meaning-choice', pool[0]!, pool))).toEqual(['喜欢', '老师', '医生'])
  })

  it('for pinyin discards identical readings', () => {
    const items = [
      character('是', ['shì'], ['to be']),
      character('事', ['shì'], ['matter']),
      character('了', ['le', 'liǎo'], ['completed action marker']),
      character('瞭', ['liǎo'], ['clear']),
      character('十', ['shí'], ['ten']),
      character('四', ['sì'], ['four']),
    ]
    const distractors = pickDistractors('pinyin-choice', items[0]!, items)

    // 事 reads the same as 是; 了 and 瞭 share liǎo, so only one of the two goes in
    expect(hanziOf(distractors)).toEqual(['了', '十', '四'])
  })

  it('does not repeat the same hanzi in hanzi options', () => {
    const items = [
      character('你', ['nǐ'], ['you']),
      character('好', ['hǎo'], ['good']),
      character('好', ['hào'], ['to be fond of']),
      character('他', ['tā'], ['he']),
      character('她', ['tā'], ['she']),
    ]
    const distractors = pickDistractors('hanzi-choice', items[0]!, items)

    expect(hanziOf(distractors)).toEqual(['好', '他', '她'])
  })
})

describe('multiple-choice definitions', () => {
  const pool = ['一', '二', '三', '四', '五', '六'].map((hanzi, index) =>
    character(hanzi, [`p${index}`], [`number ${index + 1}`]),
  )

  it.each([meaningChoiceDefinition, pinyinChoiceDefinition, hanziChoiceDefinition])(
    '$type creates four distinct options with the answer among them',
    (definition) => {
      const item = pool[0]!
      expect(definition.canBuild(item, pool)).toBe(true)

      const exercise = definition.build(item, pool, seededRandom(1), dictionaryMeanings)

      expect(exercise.type).toBe(definition.type)
      expect(exercise.options).toHaveLength(CHOICE_OPTION_COUNT)
      expect(new Set(exercise.options).size).toBe(CHOICE_OPTION_COUNT)
      expect(exercise.options.filter((option) => isCorrectOption(exercise, option))).toHaveLength(1)
    },
  )

  it('creates the same options with the same seed, and they change with other seeds', () => {
    const build = (seed: number) => hanziOf(meaningChoiceDefinition.build(pool[0]!, pool, seededRandom(seed), dictionaryMeanings).options)

    expect(build(1)).toEqual(build(1))
    expect(new Set([1, 2, 3, 4, 5].map((seed) => build(seed).join(''))).size).toBeGreaterThan(1)
  })

  it('cannot be built without enough distractors', () => {
    expect(meaningChoiceDefinition.canBuild(pool[0]!, pool.slice(0, CHOICE_OPTION_COUNT - 1))).toBe(false)
  })

  it('does not ask about meanings that reveal the hanzi', () => {
    const revealing = character('漂', ['piào'], ['used in 漂亮'])
    const withRevealing = [...pool, revealing]

    expect(meaningChoiceDefinition.canBuild(revealing, withRevealing)).toBe(false)
    expect(hanziChoiceDefinition.canBuild(revealing, withRevealing)).toBe(false)
    expect(pinyinChoiceDefinition.canBuild(revealing, withRevealing)).toBe(true)
  })
})

describe('with the HSK 1 dataset', () => {
  const pool = listStudyItems(hskDictionary)

  it('every item supports at least one multiple-choice exercise', () => {
    const definitions = [meaningChoiceDefinition, pinyinChoiceDefinition, hanziChoiceDefinition]
    const withoutChoice = pool.filter((item) => !definitions.some((definition) => definition.canBuild(item, pool)))

    expect(withoutChoice).toEqual([])
  })
})

describe('meaning source', () => {
  const pool = ['一', '二', '三', '四', '五', '六'].map((hanzi, index) =>
    character(hanzi, [`p${index}`], [`number ${index + 1}`]),
  )
  /** A resolver that has a set meaning (text by hanzi) for some items only. */
  const resolverOf = (texts: Record<string, string>): MeaningResolver => (item) => {
    const text = texts[item.entry.hanzi]
    return text === undefined ? dictionaryMeanings(item) : { text, source: 'set', lang: 'vi' }
  }
  const allSet = resolverOf({ 一: 'một', 二: 'hai', 三: 'ba', 四: 'bốn', 五: 'năm' })

  it('uses only set items as options when the answer has a set meaning', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const exercise = meaningChoiceDefinition.build(pool[0]!, pool, seededRandom(seed), allSet)

      expect(exercise.meaningSource).toBe('set')
      expect(exercise.options.every((option) => allSet(option).source === 'set')).toBe(true)
      expect(exercise.options).toHaveLength(CHOICE_OPTION_COUNT)
    }
  })

  it('falls back to dictionary meanings when there are too few set items', () => {
    const fewSet = resolverOf({ 一: 'một', 二: 'hai' })
    const exercise = meaningChoiceDefinition.build(pool[0]!, pool, seededRandom(1), fewSet)

    expect(exercise.meaningSource).toBe('dictionary')
    expect(exercise.options).toHaveLength(CHOICE_OPTION_COUNT)
  })

  it('never shows two set options with the same displayed text', () => {
    const duplicates = resolverOf({ 一: 'một', 二: 'Hai', 三: ' hai ', 四: 'bốn', 五: 'năm', 六: 'sáu' })
    for (let seed = 0; seed < 20; seed++) {
      const exercise = meaningChoiceDefinition.build(pool[0]!, pool, seededRandom(seed), duplicates)
      const texts = exercise.options.map((option) => duplicates(option).text.trim().toLowerCase())
      expect(new Set(texts).size).toBe(CHOICE_OPTION_COUNT)
    }
  })

  it('reports the answer source for hanzi-choice and dictionary for pinyin-choice', () => {
    expect(hanziChoiceDefinition.build(pool[0]!, pool, seededRandom(1), allSet).meaningSource).toBe('set')
    expect(hanziChoiceDefinition.build(pool[5]!, pool, seededRandom(1), allSet).meaningSource).toBe('dictionary')
    expect(pinyinChoiceDefinition.build(pool[0]!, pool, seededRandom(1), allSet).meaningSource).toBe('dictionary')
  })

  it('builds exactly what it builds today with dictionary meanings', () => {
    for (const seed of [1, 2, 3]) {
      const exercise = meaningChoiceDefinition.build(pool[0]!, pool, seededRandom(seed), dictionaryMeanings)
      const random = seededRandom(seed)
      const distractors = pickDistractors('meaning-choice', pool[0]!, shuffle(pool, random))
      const expected = shuffle([pool[0]!, ...distractors], random)
      expect(exercise.meaningSource).toBe('dictionary')
      expect(hanziOf(exercise.options)).toEqual(hanziOf(expected))
    }
  })

  describe('language of set meanings', () => {
    const mixed = (texts: Record<string, [string, 'vi' | 'en' | 'note']>): MeaningResolver => (item) => {
      const found = texts[item.entry.hanzi]
      return found ? { text: found[0], source: 'set', lang: found[1] } : dictionaryMeanings(item)
    }
    /** The languages of the texts the learner would see for the options. */
    const shownLanguages = (exercise: ReturnType<typeof meaningChoiceDefinition.build>, resolver: MeaningResolver) =>
      new Set(exercise.options.map((option) => (exercise.meaningSource === 'set' ? resolver(option).lang : 'dictionary')))

    it('never mixes languages when some set meanings fell back to the other language', () => {
      // setting en: four items have en, one only vi (picked as a fallback)
      const resolver = mixed({ 一: ['one', 'en'], 二: ['two', 'en'], 三: ['three', 'en'], 四: ['four', 'en'], 五: ['năm', 'vi'] })
      for (let seed = 0; seed < 40; seed++) {
        for (const answer of [pool[0]!, pool[4]!]) {
          const exercise = meaningChoiceDefinition.build(answer, pool, seededRandom(seed), resolver)
          expect(shownLanguages(exercise, resolver).size).toBe(1)
        }
      }
    })

    it('does not put a learner note next to teacher meanings', () => {
      const resolver = mixed({ 一: ['một', 'vi'], 二: ['hai', 'vi'], 三: ['ba', 'vi'], 四: ['bốn', 'vi'], 五: ['Book words', 'note'] })
      for (let seed = 0; seed < 40; seed++) {
        for (const answer of [pool[0]!, pool[4]!]) {
          const exercise = meaningChoiceDefinition.build(answer, pool, seededRandom(seed), resolver)
          expect(shownLanguages(exercise, resolver).size).toBe(1)
        }
      }
    })

    it('still uses set meanings when four share a language', () => {
      const resolver = mixed({ 一: ['one', 'en'], 二: ['two', 'en'], 三: ['three', 'en'], 四: ['four', 'en'], 五: ['năm', 'vi'] })
      const exercise = meaningChoiceDefinition.build(pool[0]!, pool, seededRandom(1), resolver)
      expect(exercise.meaningSource).toBe('set')
      expect(exercise.options.map((option) => option.entry.hanzi)).not.toContain('五')
    })
  })

  it('hanzi-choice with a set meaning never offers another item with the same set meaning', () => {
    const dup = resolverOf({ 一: 'một', 二: ' Một ', 三: 'ba', 四: 'bốn', 五: 'năm' })
    for (let seed = 0; seed < 30; seed++) {
      const exercise = hanziChoiceDefinition.build(pool[0]!, pool, seededRandom(seed), dup)
      expect(exercise.options.map((option) => option.entry.hanzi)).not.toContain('二')
      expect(exercise.options).toHaveLength(CHOICE_OPTION_COUNT)
    }
  })
})

describe('Vietnamese dictionary meanings', () => {
  const vi = (item: StudyItem, meanings: string[]): StudyItem => ({ ...item, entry: { ...item.entry, meanings: { ...item.entry.meanings, vi: meanings } } }) as StudyItem
  const cha = vi(word('爸爸', 'bà ba', ['dad']), ['cha'])
  const father = vi(word('父亲', 'fù qīn', ['father']), ['cha'])
  const mother = vi(word('妈妈', 'mā ma', ['mom']), ['mẹ'])
  const english = word('电脑', 'diàn nǎo', ['computer'])

  it('shows Vietnamese only when every item has it, so options never mix languages', () => {
    expect(dictionaryLanguage([cha, mother], 'vi')).toBe('vi')
    expect(dictionaryLanguage([cha, english], 'vi')).toBe('en')
    expect(dictionaryLanguage([cha, mother], 'en')).toBe('en')
    expect(meaningText(cha, 'dictionary', dictionaryMeanings, 'vi')).toBe('cha')
    expect(meaningText(cha, 'dictionary', dictionaryMeanings, 'en')).toBe('dad')
    expect(meaningText(english, 'dictionary', dictionaryMeanings, 'vi')).toBe('computer')
  })

  it('treats items with the same Vietnamese meaning as synonyms', () => {
    expect(hanziOf(pickDistractors('meaning-choice', cha, [father, mother]))).toEqual(['妈妈'])
  })

  it('prefers distractors that have Vietnamese when the answer has it', () => {
    const pool = [english, word('手机', 'shǒu jī', ['phone']), word('桌子', 'zhuō zi', ['table']), mother,
      vi(word('朋友', 'péng you', ['friend']), ['bạn']), vi(word('老师', 'lǎo shī', ['teacher']), ['giáo viên'])]
    const { distractors } = pickMeaningDistractors(cha, pool, dictionaryMeanings)
    expect(dictionaryLanguage([cha, ...distractors], 'vi')).toBe('vi')
    expect(hanziOf(pickMeaningDistractors(english, pool, dictionaryMeanings).distractors)).toEqual(['手机', '桌子', '妈妈'])
  })
})
