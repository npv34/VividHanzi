import type { Dictionary } from './dictionary.ts'
import { CHUNK_COUNT, getChunkIndex, getChunksFor, type DictionaryChunk } from './fullDictionary.ts'
import type { WordIndex } from './segmentation.ts'
import type { Character, Word } from './types.ts'
import { getStudyItem, listStudyItems, type StudyItem, type StudyItemId } from './studyItem.ts'

export type LoadChunk = (index: number) => Promise<DictionaryChunk>

/**
 * The dictionary the UI uses: HSK 1-4 (in the bundle) plus the chunks of
 * the full dictionary that have already loaded. Starts with just HSK and
 * grows as chunks are requested; never downloads one twice.
 *
 * Follows the useSyncExternalStore contract: `getSnapshot` returns the same
 * object while nothing changes, and a new one when a chunk arrives.
 */
export interface DictionaryStore {
  subscribe: (listener: () => void) => () => void
  getSnapshot: () => Dictionary
  /** The HSK 1-4 items, there once the dataset has loaded (see setBase). */
  readonly baseItems: readonly StudyItem[]
  /** Whether the HSK 1-4 dataset is in. */
  hasBase: () => boolean
  /** Adds the HSK 1-4 dataset, which loads after the first screen (see hskData.ts). Only the first call counts. */
  setBase: (base: Dictionary) => void
  /** All loaded items, computed once per dictionary version. */
  getItems: () => readonly StudyItem[]
  /** Whether all these items can be shown yet. */
  hasItems: (itemIds: readonly StudyItemId[]) => boolean
  /** Whether all chunks have been loaded. */
  isComplete: () => boolean
  /** Loads what's needed to show these items (HSK ones are already there). */
  loadItems: (itemIds: readonly StudyItemId[]) => Promise<void>
  /** Loads the whole dictionary, to search in it. */
  loadAll: () => Promise<void>
  /** Whether every entry that starts with a character of this text has loaded. */
  hasText: (text: string) => boolean
  /** Loads the entries starting with each character of this text, to split it into words. */
  loadText: (text: string) => Promise<void>
  /** The loaded entries by hanzi, to split sentences into words (see segmentation.ts). */
  wordIndex: WordIndex
  /**
   * Adds words from outside the dictionary (Korean lesson vocabulary); an id already there is kept. Meant to be
   * called while rendering, above the readers: it calls no subscriber, they read the new snapshot as they render.
   */
  addWords: (words: readonly Word[]) => void
  /** Tells the readers the snapshot changed (after addWords, outside rendering). */
  notify: () => void
}

const HAN = /\p{Script=Han}/u

/** Chunks holding every entry that starts with a character of the text. */
function getChunksOfText(text: string): number[] {
  const hanzi = Array.from(text).filter((symbol) => HAN.test(symbol))
  return [...new Set(hanzi.map(getChunkIndex))]
}

/** `base` is the HSK 1-4 dictionary, or null when it has not loaded yet (see setBase). */
export function createDictionaryStore(base: Dictionary | null, loadChunk: LoadChunk): DictionaryStore {
  // Copies: the HSK dictionary is left untouched
  const characters = new Map<string, Character>()
  const words = new Map<string, Word>()
  let snapshot: Dictionary = { characters, words }
  let baseItems: StudyItem[] = []
  let hasBase = false
  let items: { for: Dictionary; list: StudyItem[] } | undefined
  const requests = new Map<number, Promise<void>>()
  const loaded = new Map<number, DictionaryChunk>()
  const listeners = new Set<() => void>()

  // Hanzi → its entries (a word, a character, homographs), kept up to date as chunks arrive
  const byHanzi = new Map<string, StudyItem[]>()
  let longestHanzi = 1
  const addToIndex = (item: StudyItem) => {
    const entries = byHanzi.get(item.entry.hanzi)
    if (entries) entries.push(item)
    else byHanzi.set(item.entry.hanzi, [item])
    longestHanzi = Math.max(longestHanzi, Array.from(item.entry.hanzi).length)
  }

  const addBase = (dictionary: Dictionary) => {
    hasBase = true
    baseItems = listStudyItems(dictionary)
    // A chunk that loaded first keeps its entry, as it does when it loads after
    for (const [id, character] of dictionary.characters) if (!characters.has(id)) characters.set(id, character)
    for (const [id, word] of dictionary.words) if (!words.has(id)) words.set(id, word)
    baseItems.forEach(addToIndex)
    snapshot = { characters, words }
  }
  if (base) addBase(base)

  function load(index: number): Promise<void> {
    let request = requests.get(index)
    if (!request) {
      request = loadChunk(index).then(
        (chunk) => {
          for (const character of chunk.characters) {
            characters.set(character.id, character)
            addToIndex({ kind: 'character', entry: character })
          }
          for (const word of chunk.words) {
            words.set(word.id, word)
            addToIndex({ kind: 'word', entry: word })
          }
          loaded.set(index, chunk)
          snapshot = { characters, words }
          for (const listener of listeners) listener()
        },
        (error: unknown) => {
          // Can be retried later
          requests.delete(index)
          throw error
        },
      )
      requests.set(index, request)
    }
    return request
  }

  // Added words (Korean vocabulary): listed after the loaded chunks
  const added: Word[] = []

  const loadChunks = async (indexes: Iterable<number>) => {
    await Promise.all([...new Set(indexes)].map(load))
  }

  return {
    subscribe: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    getSnapshot: () => snapshot,
    get baseItems() {
      return baseItems
    },
    hasBase: () => hasBase,
    setBase: (dictionary) => {
      if (hasBase) return
      addBase(dictionary)
      for (const listener of listeners) listener()
    },
    // HSK first, then the chunks in order, whichever arrives first: results don't change order
    getItems: () => {
      if (items?.for !== snapshot) {
        const chunks = [...loaded].sort(([a], [b]) => a - b).map(([, chunk]) => chunk)
        items = {
          for: snapshot,
          list: [
            ...baseItems,
            ...chunks.flatMap((chunk) => chunk.characters.map((entry): StudyItem => ({ kind: 'character', entry }))),
            ...chunks.flatMap((chunk) => chunk.words.map((entry): StudyItem => ({ kind: 'word', entry }))),
            ...added.map((entry): StudyItem => ({ kind: 'word', entry })),
          ],
        }
      }
      return items.list
    },
    hasItems: (itemIds) => itemIds.every((itemId) => getStudyItem(snapshot, itemId) !== undefined),
    isComplete: () => loaded.size === CHUNK_COUNT,
    // Items already there (HSK, added words) need nothing; for the rest, their chunk and those of their characters
    loadItems: (itemIds) =>
      loadChunks(itemIds.filter((itemId) => !getStudyItem(snapshot, itemId)).flatMap(getChunksFor)),
    loadAll: () => loadChunks(Array.from({ length: CHUNK_COUNT }, (_, index) => index)),
    hasText: (text) => getChunksOfText(text).every((index) => loaded.has(index)),
    loadText: (text) => loadChunks(getChunksOfText(text)),
    wordIndex: {
      find: (hanzi) => byHanzi.get(hanzi) ?? [],
      longest: () => longestHanzi,
    },
    addWords: (list) => {
      const before = added.length
      for (const word of list) {
        // Also one that comes twice in this list: two courses can teach the same word
        if (words.has(word.id)) continue
        words.set(word.id, word)
        addToIndex({ kind: 'word', entry: word })
        added.push(word)
      }
      if (added.length > before) snapshot = { characters, words }
    },
    notify: () => {
      for (const listener of listeners) listener()
    },
  }
}
