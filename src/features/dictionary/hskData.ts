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
