import { useMemo } from 'react'
import { useDictionary, useDictionaryStore } from '../features/dictionary/dictionaryContext.ts'
import { hskStudyItems, hskWordItems } from '../features/dictionary/hskDictionary.ts'
import type { StudyItem } from '../features/dictionary/studyItem.ts'
import { useProgress } from '../features/progress/progressContext.ts'
import type { ProgressData } from '../features/progress/types.ts'
import { useLanguagePack } from './LanguagePackContext.ts'
import { progressInLanguage } from './practice.ts'
import { HANGUL } from './script.ts'

/** The progress review and practice pick from: the words and mistakes of the language being studied. */
export function useStudyProgress(): ProgressData {
  const { progress } = useProgress()
  const { code } = useLanguagePack()
  return useMemo(() => progressInLanguage(progress, code), [progress, code])
}

/**
 * Words to practise and wrong answers to pick from, in the language being studied: HSK for Chinese, the published
 * courses' vocabulary for Korean.
 */
export function useLanguageWords(): { words: readonly StudyItem[]; distractors: readonly StudyItem[] } {
  const { code } = useLanguagePack()
  const store = useDictionaryStore()
  // The snapshot: Korean words arrive with the published content
  const dictionary = useDictionary()
  return useMemo(() => {
    if (code === 'zh') return { words: hskWordItems, distractors: hskStudyItems }
    const korean = store.getItems().filter((item) => item.kind === 'word' && HANGUL.test(item.entry.hanzi))
    return { words: korean, distractors: korean }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the snapshot changes when Korean words arrive; getItems reads it
  }, [code, store, dictionary])
}
