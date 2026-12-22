import { describe, expect, it } from 'vitest'
import { createChunkLoader, qieWord } from '../../test/dictionaryChunks.ts'
import { createDictionary } from './dictionary.ts'
import { createDictionaryStore } from './dictionaryStore.ts'
import { CHUNK_COUNT, getChunkIndex } from './fullDictionary.ts'
import { getStudyItem } from './studyItem.ts'
import { testCharacters, testWords } from './testData.ts'

const base = createDictionary(testCharacters, testWords)

describe('createDictionaryStore', () => {
  it('starts with HSK and requests nothing for HSK items', async () => {
    const load = createChunkLoader()
    const store = createDictionaryStore(base, load)

    await store.loadItems(['char:你', 'word:谢谢'])

    expect(load.requested).toEqual([])
    expect(store.hasItems(['char:你'])).toBe(true)
    expect(store.hasItems(['word:企鹅'])).toBe(false)
  })

  it('loads only the chunks of the word and its characters, once', async () => {
    const load = createChunkLoader()
    const store = createDictionaryStore(base, load)
    const before = store.getSnapshot()

    await Promise.all([store.loadItems(['word:企鹅']), store.loadItems(['word:企鹅'])])

    expect(load.requested).toEqual([getChunkIndex('企'), getChunkIndex('鹅')])
    expect(store.getSnapshot()).not.toBe(before)
    expect(getStudyItem(store.getSnapshot(), 'word:企鹅')?.entry).toEqual(qieWord)
    expect(getStudyItem(store.getSnapshot(), 'char:鹅')?.entry.meanings.en).toEqual(['goose'])
    // The HSK dictionary does not change
    expect(getStudyItem(base, 'word:企鹅')).toBeUndefined()
  })

  it('notifies listeners when a chunk arrives', async () => {
    const store = createDictionaryStore(base, createChunkLoader())
    let calls = 0
    const unsubscribe = store.subscribe(() => calls++)
    await store.loadItems(['word:企鹅'])
    unsubscribe()
    expect(calls).toBe(2)
  })

  it('loads everything for search: HSK first, then the chunks in order', async () => {
    const load = createChunkLoader()
    const store = createDictionaryStore(base, load)
    expect(store.isComplete()).toBe(false)

    await store.loadAll()

    expect(store.isComplete()).toBe(true)
    expect(load.requested).toHaveLength(CHUNK_COUNT)
    const hanzi = store.getItems().map((item) => item.entry.hanzi)
    expect(hanzi.slice(0, store.baseItems.length)).toEqual(store.baseItems.map((item) => item.entry.hanzi))
    expect(hanzi.slice(store.baseItems.length)).toEqual(['企', '鹅', '企鹅'])
    expect(store.getItems()).toBe(store.getItems())
  })

  it('if a chunk fails, it can be requested again', async () => {
    let fail = true
    const working = createChunkLoader()
    const store = createDictionaryStore(base, async (index) => {
      if (fail) throw new Error('offline')
      return working(index)
    })

    await expect(store.loadItems(['word:企鹅'])).rejects.toThrow('offline')
    fail = false
    await store.loadItems(['word:企鹅'])
    expect(store.hasItems(['word:企鹅'])).toBe(true)
  })

  it('loads the chunks of every character of a text and indexes their entries by hanzi', async () => {
    const load = createChunkLoader()
    const store = createDictionaryStore(base, load)
    expect(store.wordIndex.find('你好').map((item) => item.kind)).toEqual(['word'])
    expect(store.wordIndex.find('好').map((item) => item.kind)).toEqual(['character', 'word'])
    expect(store.hasText('我看企鹅。')).toBe(false)

    await store.loadText('我看企鹅。')

    expect(load.requested).toEqual(['我', '看', '企', '鹅'].map(getChunkIndex))
    expect(store.hasText('我看企鹅。')).toBe(true)
    expect(store.wordIndex.find('企鹅')[0]?.entry).toEqual(qieWord)
    expect(store.wordIndex.longest()).toBe(2)
  })

  it('takes in words from outside the dictionary (Korean lesson vocabulary), never over an existing one', () => {
    const store = createDictionaryStore(base, createChunkLoader())
    const heard: number[] = []
    store.subscribe(() => heard.push(1))
    const apple = { id: '사과', hanzi: '사과', pinyin: '', meanings: { en: ['apple'] } }
    const thanks = { id: '谢谢', hanzi: '谢谢', pinyin: '', meanings: { en: ['overwritten'] } }
    store.addWords([apple, thanks])
    expect(getStudyItem(store.getSnapshot(), 'word:사과')?.entry.hanzi).toBe('사과')
    expect(store.getItems().some((item) => item.entry.id === '사과')).toBe(true)
    expect(store.wordIndex.find('사과')).toHaveLength(1)
    expect(getStudyItem(store.getSnapshot(), 'word:谢谢')?.entry.meanings.en).not.toEqual(['overwritten'])
    // Called while rendering: subscribers read the new snapshot as they render, so none is called
    expect(heard).toEqual([])
  })

  it('takes the HSK dataset when it arrives after the first screen', () => {
    const store = createDictionaryStore(null, createChunkLoader())
    let calls = 0
    store.subscribe(() => calls++)
    expect(store.hasBase()).toBe(false)
    expect(store.hasItems(['word:谢谢'])).toBe(false)

    store.setBase(base)
    store.setBase(base)

    expect(store.hasBase()).toBe(true)
    expect(store.hasItems(['char:你', 'word:谢谢'])).toBe(true)
    expect(store.baseItems).toHaveLength(base.characters.size + base.words.size)
    expect(store.wordIndex.find('谢谢')).toHaveLength(1)
    expect(calls).toBe(1)
  })
})
