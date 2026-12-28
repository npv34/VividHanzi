import { useId, useMemo, useState, type ReactNode, type Ref } from 'react'
import { Button } from '../../../components/ui/Button.tsx'
import { t } from '../../../i18n/index.ts'
import { useDictionaryStore } from '../dictionaryContext.ts'
import { useDictionarySearch } from '../useDictionarySearch.ts'
import { useWholeDictionary } from '../useWholeDictionary.ts'
import { getStudyItemId, type StudyItem } from '../studyItem.ts'
import type { HskLevel } from '../types.ts'
import { useStudyProgress } from '../../../languages/useStudyProgress.ts'
import { browseItems } from '../search.ts'
import { EntryLabel } from './EntryLabel.tsx'
import { EntryLink, type EntryOpener } from './EntryLink.tsx'

/** Results shown at once; the rest, with "Show more". */
const PAGE_SIZE = 50

/** The button that asks for the whole dictionary, while only HSK 1-4 has been searched. */
export function SearchAllButton({ onClick }: { onClick: () => void }) {
  return (
    <div className="flex flex-col items-start gap-1">
      <Button variant="secondary" onClick={onClick}>
        {t('dictionary.searchAll')}
      </Button>
      <p className="text-sm text-ink-muted">{t('dictionary.searchAllHint')}</p>
    </div>
  )
}

type DictionarySearchProps = {
  /** Only characters or only words; without it, both. */
  kind?: StudyItem['kind']
  /** Only this HSK level; without it, the whole dictionary. */
  level?: HskLevel
  query: string
  onQueryChange: (query: string) => void
  opener: EntryOpener
  /** With no search, lists HSK 1-4 (the page) or shows nothing (the study panel). */
  listAllWhenEmpty?: boolean
  inputRef?: Ref<HTMLInputElement>
  /** Filters shown between the box and the results. */
  children?: ReactNode
}

/**
 * Dictionary search box: hanzi, pinyin (with or without tones) or English. Used
 * by the Dictionary page and the study sessions panel. HSK 1-4 and the words learned are searched, and the
 * full dictionary (about 5 MB) only once the learner asks for it, then always. Searches run when typing stops (useDictionarySearch).
 */
export function DictionarySearch({
  kind,
  level,
  query,
  onQueryChange,
  opener,
  listAllWhenEmpty = false,
  inputRef,
  children,
}: DictionarySearchProps) {
  const inputId = useId()
  const hasQuery = query.trim() !== ''
  const { baseItems } = useDictionaryStore()
  const [whole, askForWhole] = useWholeDictionary(useDictionaryStore().isComplete())
  const learned = useStudyProgress().items
  const search = useDictionarySearch(query, { kind, level, whole, learned })
  const allItems = useMemo(
    () => (listAllWhenEmpty ? browseItems(baseItems, { kind, level }) : []),
    [baseItems, kind, level, listAllWhenEmpty],
  )
  const results = hasQuery ? search.results : allItems
  // While typing, the previous results stay visible
  const showCount = hasQuery
    ? search.status === 'ready' || (search.status === 'pending' && results.length > 0)
    : listAllWhenEmpty
  // The number of visible results resets to PAGE_SIZE with each new search or filter
  const searchKey = `${kind}|${level}|${query}`
  const [shown, setShown] = useState({ searchKey, count: PAGE_SIZE })
  const count = shown.searchKey === searchKey ? shown.count : PAGE_SIZE

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1.5">
        <label htmlFor={inputId} className="font-medium">
          {t('dictionary.search')}
        </label>
        <input
          ref={inputRef}
          id={inputId}
          type="search"
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
          placeholder={t('dictionary.searchPlaceholder')}
          autoComplete="off"
          className="w-full rounded-xl border border-line bg-surface px-4 py-2.5"
        />
      </div>

      {children}

      {search.status === 'too-short' && <p className="text-sm text-ink-muted">{t('dictionary.queryTooShort')}</p>}
      {search.status === 'pending' && results.length === 0 && (
        <p className="text-sm text-ink-muted" role="status">
          {t('dictionary.searching')}
        </p>
      )}
      {showCount && (
        <p className="text-sm text-ink-muted" aria-live="polite">
          {results.length === 0
            ? level === undefined
              ? t(search.dictionary === 'hsk' ? 'dictionary.noResultsHsk' : 'dictionary.noResults')
              : t('dictionary.noResultsLevel', { level })
            : t(hasQuery || level !== undefined ? 'dictionary.showing' : 'dictionary.showingHsk', { count: Math.min(count, results.length), total: results.length })}
        </p>
      )}
      {!hasQuery && !listAllWhenEmpty && <p className="text-sm text-ink-muted">{t('dictionary.typeToSearch')}</p>}
      {level === undefined && search.dictionary === 'hsk' && search.status !== 'idle' && search.status !== 'too-short' && (
        <SearchAllButton onClick={askForWhole} />
      )}
      {hasQuery && level === undefined && (search.dictionary === 'loading' || search.dictionary === 'error') && (
        <p className="text-sm text-ink-muted" role="status">
          {t(search.dictionary === 'loading' ? 'dictionary.loadingFull' : 'dictionary.fullUnavailable')}
        </p>
      )}

      {results.length > 0 && (
        <ul
          aria-label={t('dictionary.results')}
          className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface"
        >
          {results.slice(0, count).map((item) => (
            <li key={getStudyItemId(item)}>
              <EntryLink
                item={item}
                opener={opener}
                className="flex w-full items-center justify-between gap-3 px-3 py-2.5 hover:bg-paper sm:gap-4 sm:px-4 sm:py-3"
              >
                <EntryLabel entry={item.entry} withMeaning />
                <span className="shrink-0 text-xs text-ink-muted">
                  {t(item.kind === 'character' ? 'practice.kind.character' : 'practice.kind.word')}
                  {item.entry.hskLevel !== undefined && ` · ${t('dictionary.hskLevelValue', { level: item.entry.hskLevel })}`}
                </span>
              </EntryLink>
            </li>
          ))}
        </ul>
      )}
      {count < results.length && (
        <Button variant="secondary" className="self-start" onClick={() => setShown({ searchKey, count: count + PAGE_SIZE })}>
          {t('sets.showMore')}
        </Button>
      )}
    </div>
  )
}
