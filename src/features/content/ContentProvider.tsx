import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { getSupabaseConfig, type SupabaseConfig } from '../account/supabase.ts'
import { loadHsk, openedOnPage } from '../dictionary/hskData.ts'
import { useRuntimeSources } from '../dictionary/runtime/runtimeSourcesContext.ts'
import { ContentContext, type PublishedContentState } from './contentContext.ts'
import { readManifest, syncPublishedContent } from './contentSync.ts'
import { fetchPublishedData, fetchPublishedIndex, fetchPublishedKind } from './publishedSource.ts'

type ContentProviderProps = {
  children: ReactNode
  /** Supabase project; `undefined` reads it from the environment, `null` turns syncing off. */
  config?: SupabaseConfig | null
}

/** Gives the app the content published in Supabase, cached for offline use. */
export function ContentProvider({ children, config }: ContentProviderProps) {
  const { cache, fetchFn } = useRuntimeSources()
  const [resolved] = useState(() => (config === undefined ? getSupabaseConfig() : config))
  const [state, setState] = useState<PublishedContentState>({
    items: [],
    status: resolved ? 'idle' : 'ready',
    cacheRead: !resolved,
  })

  useEffect(() => {
    let active = true
    // Show what is cached right away, before the sync finishes
    void readManifest(cache).then(
      (items) => {
        if (active)
          setState((current) =>
            current.status === 'ready' || current.items.length > 0 ? { ...current, cacheRead: true } : { items, status: 'syncing', cacheRead: true },
          )
      },
      () => active && setState((current) => ({ ...current, cacheRead: true })),
    )
    if (!resolved) return () => void (active = false)

    const sync = () => {
      setState((current) => ({ ...current, status: 'syncing' }))
      syncPublishedContent({
        loadIndex: () => fetchPublishedIndex(resolved, fetchFn),
        loadData: (ids) => fetchPublishedData(resolved, fetchFn, ids),
        loadKind: (which) => fetchPublishedKind(resolved, fetchFn, which),
        onIndex: (index) =>
          active &&
          setState((current) => ({
            ...current,
            courseLanguages: [...new Set(index.filter((entry) => entry.kind === 'course').map((entry) => entry.language ?? 'zh'))],
          })),
        onCourses: (items) => active && setState((current) => ({ ...current, items, cacheRead: true, partial: true })),
        cache,
        now: () => Date.now(),
      }).then(
        (items) => active && setState({ items, status: 'ready', cacheRead: true }),
        () => active && setState(({ partial: _partial, ...current }) => ({ ...current, status: 'ready' })),
      )
    }
    // Opened on a page, the HSK dataset first: on a slow network the two would share it, and a page such as the
    // dictionary needs no courses. Home's first screen needs the courses first (see DictionaryProvider).
    if (openedOnPage()) void loadHsk().catch(() => {}).then(() => active && sync())
    else sync()
    window.addEventListener('online', sync)
    return () => {
      active = false
      window.removeEventListener('online', sync)
    }
  }, [resolved, cache, fetchFn])

  const value = useMemo(() => state, [state])
  return <ContentContext value={value}>{children}</ContentContext>
}
