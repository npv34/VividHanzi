import type * as HskModule from './hskDictionary.ts'

export type HskData = typeof HskModule

let data: HskData | undefined
let request: Promise<HskData> | undefined

/**
 * Loads the HSK 1-4 dataset, which is its own file so the first screen (the language chooser, the app's frame)
 * does not wait for it. <DictionaryProvider> starts it; the pages wait for it (see HskGate).
 */
export function loadHsk(): Promise<HskData> {
  request ??= import('./hskDictionary.ts').then(
    (module) => (data = module),
    (error: unknown) => {
      // Can be retried (offline on a first visit)
      request = undefined
      throw error
    },
  )
  return request
}

export const isHskLoaded = (): boolean => data !== undefined

/** The loaded dataset. Only for code that runs under HskGate (the pages) or after loadHsk. */
export function hsk(): HskData {
  if (!data) throw new Error('The HSK dataset is used before it loaded (see loadHsk and HskGate)')
  return data
}

/**
 * Whether the app was opened on a page other than Home (a link to the dictionary, a word, a lesson). Every page waits
 * for the dataset; only Home's first screen (the language chooser) does without it.
 */
export function openedOnPage(): boolean {
  const path = window.location.pathname.slice(import.meta.env.BASE_URL.length - 1)
  return path !== '' && path !== '/'
}
