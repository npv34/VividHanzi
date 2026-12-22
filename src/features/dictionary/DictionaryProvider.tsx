import { use, useEffect, useMemo, useState, type ReactNode } from 'react'
import { koreanStudyWords } from '../../languages/koreanWords.ts'
import { ContentContext } from '../content/contentContext.ts'
import { parseCourseContent } from '../content/course.ts'
import { DictionaryStoreContext } from './dictionaryContext.ts'
import { createDictionaryStore, type LoadChunk } from './dictionaryStore.ts'
import { hsk, isHskLoaded, loadHsk } from './hskData.ts'
import { loadDictionaryChunk } from './runtime/dictionaryService.ts'
import { useRuntimeSources } from './runtime/runtimeSourcesContext.ts'

type DictionaryProviderProps = {
  children: ReactNode
  /** Where the full dictionary chunks come from; by default, the data repository. */
  loadChunk?: LoadChunk
}

/** Gives the whole app the same dictionary: HSK 1-4 (loaded here, after the first screen) plus whatever loads from the full one. */
export function DictionaryProvider({ children, loadChunk }: DictionaryProviderProps) {
  const sources = useRuntimeSources()
  const [store] = useState(() =>
    createDictionaryStore(isHskLoaded() ? hsk().hskDictionary : null, loadChunk ?? ((index) => loadDictionaryChunk(sources, index))),
  )
  // No content provider (a dictionary on its own, in tests): no published courses
  const content = use(ContentContext)
  const items = content?.items
  // After the courses, which the first screen needs (the language chooser): on a slow network the two would share
  // it. A page that needs the dataset asks for it at once (HskGate).
  const coursesIn = !content || content.status === 'ready' || content.partial === true
  useEffect(() => {
    // A failure is retried by HskGate
    if (coursesIn && !store.hasBase()) loadHsk().then(({ hskDictionary }) => store.setBase(hskDictionary), () => {})
  }, [store, coursesIn])
  const korean = useMemo(
    () =>
      (items ?? []).flatMap((item) => {
        const course = item.kind === 'course' ? parseCourseContent(item.data) : null
        return course ? koreanStudyWords(course) : []
      }),
    [items],
  )
  // Korean lesson vocabulary joins the dictionary before anything below renders (see addWords; a word in twice is skipped)
  store.addWords(korean)
  // Readers that don't render with this provider (memoized, or mounted before the content) hear of it here
  useEffect(() => store.notify(), [store, korean])
  return <DictionaryStoreContext value={store}>{children}</DictionaryStoreContext>
}
