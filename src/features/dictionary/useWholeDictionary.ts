import { useEffect, useState } from 'react'
import { readJson, writeJson } from '../../lib/storage.ts'

/** Set once the full dictionary has been downloaded here: it is stored, so from then on every search can use it. */
const FULL_DICTIONARY_KEY = 'hanzivocab.fullDictionary'

/**
 * Whether searches cover the whole dictionary (about 5 MB to download once) or HSK 1-4 only, and how to ask for it.
 * Once it has been downloaded on this device, always.
 */
export function useWholeDictionary(complete: boolean): [whole: boolean, askForWhole: () => void] {
  const [whole, setWhole] = useState(() => readJson(FULL_DICTIONARY_KEY) === true)
  const downloaded = whole && complete
  useEffect(() => {
    if (downloaded) writeJson(FULL_DICTIONARY_KEY, true)
  }, [downloaded])
  return [whole, () => setWhole(true)]
}

