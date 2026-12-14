import { describe, expect, it } from 'vitest'
import { createDictionary } from '../dictionary/dictionary.ts'
import { getStudyItemId, listStudyItems, type StudyItem } from '../dictionary/studyItem.ts'
import { testCharacters, testWords } from '../dictionary/testData.ts'
import { seededRandom } from '../../test/random.ts'
import type { ExerciseDefinition } from './exerciseDefinitions.ts'
import { applyHskLevel, createEmptyProgress, introduceItem, markItemKnown, recordAnswer, recordWritingAnswer } from '../progress/progress.ts'
import type { ProgressData } from '../progress/types.ts'
import { hskStudyItems } from '../dictionary/hskDictionary.ts'
import { meaningChoiceDefinition } from './choiceExercises.ts'
import { matchMeaningDefinition } from './matchExercises.ts'
import {
  createSessionExercises,
  createSessionState,
  getCurrentExercise,
  isSessionFinished,
  selectSessionItems,
  createRetryExercise,
  getFirstAttemptResults,
  getLastAnswer,
  isRetry,
  pickDefinition,
  sessionReducer,
  summarizeResults,
} from './session.ts'
import type { Exercise } from './types.ts'
import { dictionaryMeanings, type MeaningResolver } from '../meanings/resolveMeaning.ts'

const pool = listStudyItems(createDictionary(testCharacters, testWords))

describe('createSessionExercises', () => {
  it('creates as many exercises as the requested size, without repeating items', () => {
    const exercises = createSessionExercises(pool, { size: 5, random: seededRandom(1), meanings: dictionaryMeanings })

    expect(exercises).toHaveLength(5)
    expect(new Set(exercises.map((exercise) => exercise.item)).size).toBe(5)
  })

  it('creates fewer exercises if there are not enough items', () => {
    expect(createSessionExercises(pool, { size: 100, random: seededRandom(1), meanings: dictionaryMeanings })).toHaveLength(pool.length)
  })

  it('creates the same session with the same seed', () => {
    const first = createSessionExercises(pool, { size: 4, random: seededRandom(3), meanings: dictionaryMeanings })
    const second = createSessionExercises(pool, { size: 4, random: seededRandom(3), meanings: dictionaryMeanings })

    expect(first).toEqual(second)
  })

  it('skips items for which no exercise can be built', () => {
    const onlyWords: ExerciseDefinition = {
      type: 'flashcard',
      canBuild: (item) => item.kind === 'word',
      build: (item) => ({ type: 'flashcard', item }),
    }
    const exercises = createSessionExercises(pool, { size: 100, random: seededRandom(1), definitions: [onlyWords], meanings: dictionaryMeanings })

    expect(exercises).toHaveLength(testWords.length)
    expect(exercises.every((exercise) => exercise.item.kind === 'word')).toBe(true)
  })
})

describe('createSessionExercises meanings', () => {
  it('passes the resolver down to build', () => {
    const resolver = dictionaryMeanings
    const seen: unknown[] = []
    const definition: ExerciseDefinition = {
      type: 'flashcard',
      canBuild: () => true,
      build: (item, _pool, _random, meanings) => {
        seen.push(meanings)
        return { type: 'flashcard', item }
      },
    }
    createSessionExercises(pool, { size: 2, definitions: [definition], meanings: resolver })
    expect(seen).toEqual([resolver, resolver])
  })
})

describe('createSessionExercises set meanings outside the distractor pool', () => {
  // Words that are not in HSK 1-4 (a topic set of them), with Vietnamese meanings written for the set
  const outside: StudyItem[] = ['甲', '乙', '丙', '丁', '戊'].map((hanzi, index) => ({
    kind: 'character',
    entry: { id: hanzi, hanzi, pinyin: [`p${index}`], meanings: { en: [`outside ${index}`] }, hskLevel: 1 },
  }))
  const viMeanings: MeaningResolver = (item) =>
    outside.includes(item)
      ? { text: `nghĩa ${item.entry.hanzi}`, source: 'set', lang: 'vi' }
      : dictionaryMeanings(item)

  it.each([
    ['meaning-choice', meaningChoiceDefinition],
    ['match-meaning', matchMeaningDefinition],
  ] as const)('%s uses the set meanings of the session items when the distractor pool has none', (type, definition) => {
    for (let seed = 1; seed <= 10; seed++) {
      const exercises = createSessionExercises(outside, {
        size: 5,
        random: seededRandom(seed),
        distractorPool: hskStudyItems,
        definitions: [definition],
        meanings: viMeanings,
      })
      expect(exercises).toHaveLength(5)
      for (const exercise of exercises) {
        if (exercise.type !== type || !('meaningSource' in exercise)) throw new Error('unexpected type')
        expect(exercise.meaningSource).toBe('set')
        const shown = 'items' in exercise ? exercise.items : 'options' in exercise ? exercise.options : []
        expect(shown.every((item) => outside.includes(item))).toBe(true)
      }
    }
  })
})

describe('createSessionExercises with matching', () => {
  const learnedIds = ['word:学生', 'word:老师', 'word:朋友', 'word:医生', 'word:谢谢', 'word:飞机'] as const
  const learnedItems = hskStudyItems.filter((item) => (learnedIds as readonly string[]).includes(getStudyItemId(item)))
  const options = (progress: ProgressData) => ({
    progress,
    size: 10,
    random: seededRandom(2),
    distractorPool: hskStudyItems,
    definitions: [matchMeaningDefinition],
    meanings: dictionaryMeanings,
  })

  it('takes the other three words from what the user has learned', () => {
    let progress = createEmptyProgress()
    for (const itemId of learnedIds) progress = introduceItem(progress, itemId, new Date())
    const exercises = createSessionExercises(learnedItems, options(progress))

    expect(exercises).toHaveLength(learnedIds.length)
    for (const exercise of exercises) {
      if (exercise.type !== 'match-meaning') throw new Error('expected a matching exercise')
      expect(exercise.items.every((item) => progress.items[getStudyItemId(item)] !== undefined)).toBe(true)
    }
  })

  it('falls back to all the vocabulary when too little is learned', () => {
    const [item] = learnedItems
    const progress = introduceItem(createEmptyProgress(), getStudyItemId(item!), new Date())
    const [exercise] = createSessionExercises([item!], options(progress))

    expect(exercise?.type).toBe('match-meaning')
    expect(exercise?.type === 'match-meaning' && exercise.items).toHaveLength(4)
  })
})

describe('selectSessionItems', () => {
  const monday = new Date(2026, 8, 28, 10, 0)
  const thursday = new Date(2026, 9, 1, 10, 0)
  const ids = (items: readonly StudyItem[]) => items.map(getStudyItemId).toSorted()

  // 你 and 好 were missed (already due); 谢 and 了 were answered correctly (due from tomorrow)
  let progress = createEmptyProgress()
  for (const [id, correct] of [
    ['char:你', false],
    ['char:好', false],
    ['char:谢', true],
    ['char:了', true],
  ] as const) {
    progress = recordAnswer(progress, id, correct, monday)
  }

  it('puts due reviews first', () => {
    expect(ids(selectSessionItems(pool, progress, monday, 2, seededRandom(1)))).toEqual(['char:你', 'char:好'])
  })

  it('then the new items', () => {
    expect(ids(selectSessionItems(pool, progress, monday, 5, seededRandom(1)))).toEqual(
      ['char:你', 'char:好', 'word:你好', 'word:好', 'word:谢谢'].toSorted(),
    )
  })

  it('takes the most frequent new items first', () => {
    const ranked = pool.map((item) =>
      item.kind === 'word' && item.entry.id === '谢谢' ? { ...item, entry: { ...item.entry, frequencyRank: 1 } } : item,
    )
    // Room for the 2 due reviews and 1 new item: always 谢谢, never at random
    for (const seed of [1, 2, 3]) {
      expect(ids(selectSessionItems(ranked, progress, monday, 3, seededRandom(seed)))).toContain('word:谢谢')
    }
  })

  it('and, if still short, the ones not yet due', () => {
    expect(selectSessionItems(pool, progress, monday, 100, seededRandom(1))).toHaveLength(pool.length)
  })

  it('basic items are never due and go after everything else', () => {
    // 你 was a due miss, but with HSK 3 it becomes basic
    const withBasic = applyHskLevel(progress, [{ itemId: 'char:你', hskLevel: 1 }], 3, monday)
    const items = pool.filter((item) => withBasic.items[getStudyItemId(item)] !== undefined)

    expect(ids(selectSessionItems(items, withBasic, thursday, 3, seededRandom(1)))).toEqual(
      ['char:好', 'char:谢', 'char:了'].toSorted(),
    )
  })

  it('when their date arrives, correctly answered items are also due reviews', () => {
    expect(ids(selectSessionItems(pool, progress, thursday, 4, seededRandom(1)))).toEqual(
      ['char:你', 'char:好', 'char:谢', 'char:了'].toSorted(),
    )
  })
})

describe('sessionReducer', () => {
  const exercises: Exercise[] = pool.slice(0, 2).map((item) => ({ type: 'flashcard', item }))
  // The progress when the exercise was shown, kept to undo the answer
  const shown = createEmptyProgress()

  it('on answering, stores the result and moves to the next exercise', () => {
    const state = sessionReducer(createSessionState(exercises), { type: 'answer', correct: true, progress: shown })

    expect(state.currentIndex).toBe(1)
    expect(state.results).toEqual([{ itemId: 'char:你', exerciseType: 'flashcard', correct: true }])
    expect(getCurrentExercise(state)).toBe(exercises[1])
  })

  it('finishes when all exercises have been answered correctly', () => {
    let state = createSessionState(exercises)
    state = sessionReducer(state, { type: 'answer', correct: true, progress: shown })
    expect(isSessionFinished(state)).toBe(false)

    state = sessionReducer(state, { type: 'answer', correct: true, progress: shown })
    expect(isSessionFinished(state)).toBe(true)
    expect(getCurrentExercise(state)).toBeUndefined()
  })

  it('asks a missed exercise again at the end until it is answered correctly', () => {
    let state = createSessionState(exercises)
    state = sessionReducer(state, { type: 'answer', correct: false, progress: shown })
    state = sessionReducer(state, { type: 'answer', correct: true, progress: shown })
    expect(isRetry(state)).toBe(true)
    expect(getCurrentExercise(state)?.item).toBe(exercises[0]!.item)

    state = sessionReducer(state, { type: 'answer', correct: false, progress: shown })
    expect(getCurrentExercise(state)?.item).toBe(exercises[0]!.item)

    state = sessionReducer(state, { type: 'answer', correct: true, progress: shown })
    expect(isSessionFinished(state)).toBe(true)
    expect(state.results).toHaveLength(4)
  })

  it('a skipped exercise leaves the session without a result', () => {
    let state = createSessionState(exercises)
    state = sessionReducer(state, { type: 'skip' })
    expect(getCurrentExercise(state)).toBe(exercises[1])
    expect(state.firstAttemptCount).toBe(1)

    state = sessionReducer(state, { type: 'answer', correct: true, progress: shown })
    expect(isSessionFinished(state)).toBe(true)
    expect(state.results).toHaveLength(1)
  })

  it('only the first attempts count for the score', () => {
    let state = createSessionState(exercises)
    state = sessionReducer(state, { type: 'answer', correct: false, progress: shown })
    state = sessionReducer(state, { type: 'answer', correct: true, progress: shown })
    state = sessionReducer(state, { type: 'answer', correct: true, progress: shown })

    expect(summarizeResults(getFirstAttemptResults(state))).toEqual({ total: 2, correct: 1, wrong: 1 })
  })

  it('goes back to the last answered exercise, as it was before answering it', () => {
    const start = createSessionState(exercises)
    const answered = recordAnswer(shown, 'char:你', false, new Date())
    let state = sessionReducer(start, { type: 'answer', correct: false, progress: shown })
    state = sessionReducer(state, { type: 'answer', correct: true, progress: answered })

    // From the retry of the missed exercise back to the second one
    expect(getLastAnswer(state)).toEqual({ itemId: getStudyItemId(exercises[1]!.item), progress: answered })
    state = sessionReducer(state, { type: 'back' })
    expect(state.currentIndex).toBe(1)
    expect(state.results).toHaveLength(1)

    // And to the first one: its retry and its result are gone
    expect(getLastAnswer(state)).toEqual({ itemId: getStudyItemId(exercises[0]!.item), progress: shown })
    state = sessionReducer(state, { type: 'back' })
    expect(state).toBe(start)
    expect(getLastAnswer(state)).toBeUndefined()
    expect(sessionReducer(state, { type: 'back' })).toBe(start)
  })

  it('can go back from the summary', () => {
    let state = createSessionState(exercises)
    state = sessionReducer(state, { type: 'answer', correct: true, progress: shown })
    state = sessionReducer(state, { type: 'answer', correct: true, progress: shown })
    expect(isSessionFinished(state)).toBe(true)

    state = sessionReducer(state, { type: 'back' })
    expect(getCurrentExercise(state)).toBe(exercises[1])
  })

  it('ignores answers once the session has finished', () => {
    const finished = { ...createSessionState(exercises), currentIndex: 2 }

    expect(sessionReducer(finished, { type: 'answer', correct: true, progress: shown })).toBe(finished)
  })
})

describe('createSessionExercises with writing', () => {
  const monday = new Date(2026, 8, 28, 10, 0)
  const thursday = new Date(2026, 9, 1, 10, 0)
  const thanks = pool.find((item) => item.kind === 'word' && item.entry.id === '谢谢')!
  // Read right once: 谢谢 can now be written, and its recognition is due again on Thursday
  const progress = recordAnswer(createEmptyProgress(), 'word:谢谢', true, monday)

  it('writes an item when it is its turn to be written', () => {
    const [exercise] = createSessionExercises([thanks], { progress, now: thursday, writing: true, distractorPool: pool, meanings: dictionaryMeanings })
    expect(exercise?.type).toBe('writing')
  })

  it('never with writing off, and not when its writing review is still ahead', () => {
    const [off] = createSessionExercises([thanks], { progress, now: thursday, distractorPool: pool, meanings: dictionaryMeanings })
    expect(off?.type).not.toBe('writing')

    const written = recordWritingAnswer(progress, 'word:谢谢', true, thursday)
    const [notDue] = createSessionExercises([thanks], { progress: written, now: thursday, writing: true, distractorPool: pool, meanings: dictionaryMeanings })
    expect(notDue?.type).not.toBe('writing')
  })
})

describe('createRetryExercise', () => {
  it('moves the options of a choice question so the answer is somewhere else', () => {
    const [item, ...others] = pool.slice(0, 4)
    const exercise: Exercise = { type: 'meaning-choice', item: item!, options: [item!, ...others], meaningSource: 'dictionary' }
    const retry = createRetryExercise(exercise)

    expect(retry.type === 'meaning-choice' && retry.options).toEqual([...others, item])
    expect(exercise.options[0]).toBe(item)
  })

  it('repeats a flashcard as it is', () => {
    const exercise: Exercise = { type: 'flashcard', item: pool[0]! }
    expect(createRetryExercise(exercise)).toBe(exercise)
  })
})

describe('summarizeResults', () => {
  it('counts correct and wrong answers', () => {
    const summary = summarizeResults([
      { itemId: 'char:你', exerciseType: 'flashcard', correct: true },
      { itemId: 'word:好', exerciseType: 'flashcard', correct: false },
      { itemId: 'word:谢谢', exerciseType: 'flashcard', correct: true },
    ])

    expect(summary).toEqual({ total: 3, correct: 2, wrong: 1 })
  })

  it('works with an empty session', () => {
    expect(summarizeResults([])).toEqual({ total: 0, correct: 0, wrong: 0 })
  })
})

describe('pickDefinition', () => {
  const item = pool.find((candidate) => candidate.kind === 'word')!
  const itemId = getStudyItemId(item)
  const definitions = [
    { type: 'meaning-choice', canBuild: () => true, build: () => ({ type: 'flashcard', item }) },
    { type: 'tone-choice', canBuild: () => true, build: () => ({ type: 'flashcard', item }) },
  ] as unknown as ExerciseDefinition[]

  it('picks evenly between skills that are equally known', () => {
    expect(pickDefinition(definitions, item, createEmptyProgress(), () => 0.49)?.type).toBe('meaning-choice')
    expect(pickDefinition(definitions, item, createEmptyProgress(), () => 0.51)?.type).toBe('tone-choice')
  })

  it('leans towards the weaker skill', () => {
    let progress = createEmptyProgress()
    for (let index = 0; index < 3; index++) progress = recordAnswer(progress, itemId, true, new Date(), { meaning: true })
    // Weights: meaning 1/4, tones 1 → meaning only below 0.2
    expect(pickDefinition(definitions, item, progress, () => 0.19)?.type).toBe('meaning-choice')
    expect(pickDefinition(definitions, item, progress, () => 0.21)?.type).toBe('tone-choice')
  })

  it('leans towards the learner\'s weak skill overall, keeping every type possible', () => {
    const factors = { meaning: 1, pinyin: 1, tones: 1.9 }
    // Weights: meaning 1, tones 1.9 → meaning only below 1/2.9
    expect(pickDefinition(definitions, item, createEmptyProgress(), () => 0.34, factors)?.type).toBe('meaning-choice')
    expect(pickDefinition(definitions, item, createEmptyProgress(), () => 0.35, factors)?.type).toBe('tone-choice')
  })
})

describe('createSessionExercises by difficulty', () => {
  const item = pool.find((candidate) => candidate.kind === 'word')!
  const itemId = getStudyItemId(item)
  const fake = (type: string) => ({ type, canBuild: () => true, build: () => ({ type, item }) }) as unknown as ExerciseDefinition
  const all = ['flashcard', 'meaning-choice', 'hanzi-choice', 'pinyin-choice', 'tone-choice'].map(fake)
  const rightTimes = (n: number) => {
    let progress = introduceItem(createEmptyProgress(), itemId, new Date())
    for (let i = 0; i < n; i++) progress = recordAnswer(progress, itemId, true, new Date(), { meaning: true })
    return progress
  }
  const types = (progress: ProgressData, definitions: ExerciseDefinition[], runs = 50) =>
    new Set(
      Array.from({ length: runs }, (_, seed) =>
        createSessionExercises([item], { progress, definitions, random: seededRandom(seed + 1), meanings: dictionaryMeanings, size: 1 }).map((e) => e.type),
      ).flat(),
    )

  it('asks a word never answered right only the easy types', () => {
    const asked = types(rightTimes(0), all)
    expect(asked.has('tone-choice') || asked.has('hanzi-choice') || asked.has('pinyin-choice')).toBe(false)
    expect(asked.size).toBeGreaterThan(0)
  })
  it('asks tones once the word was answered right twice', () => {
    expect(types(rightTimes(2), all).has('tone-choice')).toBe(true)
  })
  it('asks every type of a word marked known without an answer (HSK level, "I know this")', () => {
    expect(types(markItemKnown(createEmptyProgress(), itemId, new Date()), all).has('tone-choice')).toBe(true)
  })
  it('still asks the word when only hard types can be built', () => {
    expect(types(rightTimes(0), [fake('tone-choice'), fake('hanzi-choice')], 1).size).toBe(1)
  })
  it('does not filter a single-type session', () => {
    expect([...types(rightTimes(0), [fake('tone-choice')], 1)]).toEqual(['tone-choice'])
  })
})
