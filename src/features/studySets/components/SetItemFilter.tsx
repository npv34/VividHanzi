import { useId, useState, type ReactNode } from 'react'
import { useSearchParams } from 'react-router'
import { FilterChips } from '../../../components/ui/FilterChips.tsx'
import { t } from '../../../i18n/index.ts'
import { fold, matchesSearch } from '../../dictionary/search.ts'
import { getStudyItemId, type StudyItem } from '../../dictionary/studyItem.ts'
import { setMeaningOf, type MeaningResolver } from '../../meanings/resolveMeaning.ts'
import { getDisplayStatus, type DisplayStatus } from '../../progress/progress.ts'
import { useProgress } from '../../progress/progressContext.ts'

const STATUSES: readonly DisplayStatus[] = ['new', 'learning', 'mastered', 'excluded']

type SetItemFilterProps = {
  items: readonly StudyItem[]
  meanings: MeaningResolver
  /** Renders the items that match; `filterKey` changes with the filter, to start its list again. */
  children: (items: readonly StudyItem[], filterKey: string) => ReactNode
}

/**
 * Search box and status filter over a set's items, in the set's order. Both are
 * kept in the URL (?q=...&status=learning), so coming back from an entry finds them as they were.
 */
export function SetItemFilter({ items, meanings, children }: SetItemFilterProps) {
  const { progress } = useProgress()
  const [searchParams, setSearchParams] = useSearchParams()
  const inputId = useId()
  // The text lives here and the URL follows: an input read from the URL breaks Chinese keyboards (see DictionaryPage)
  const [query, setQuery] = useState(searchParams.get('q') ?? '')
  const status = STATUSES.find((value) => value === searchParams.get('status'))
  const statusOf = (item: StudyItem) => getDisplayStatus(progress, getStudyItemId(item))

  const setParam = (name: 'q' | 'status', value: string | undefined) =>
    setSearchParams(
      (current) => {
        const params = new URLSearchParams(current)
        if (value) params.set(name, value)
        else params.delete(name)
        return params
      },
      { replace: true },
    )

  const text = fold(query.trim())
  const matches = items.filter(
    (item) =>
      (status === undefined || statusOf(item) === status) &&
      // The meaning written for the set is the one shown, and the dictionary may not have it
      (matchesSearch(item.entry, query) || fold(setMeaningOf(item, meanings) ?? '').includes(text)),
  )
  // "Not learning" is rare: offered only when the set has some
  const offered = STATUSES.filter((value) => value !== 'excluded' || status === value || items.some((item) => statusOf(item) === value))

  return (
    <>
      <div className="flex flex-col gap-3">
        <label htmlFor={inputId} className="font-medium">
          {t('sets.find')}
        </label>
        <input
          id={inputId}
          type="search"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value)
            setParam('q', event.target.value)
          }}
          placeholder={t('dictionary.searchPlaceholder')}
          autoComplete="off"
          className="w-full rounded-xl border border-line bg-surface px-4 py-2.5"
        />
        <FilterChips
          name="set-status"
          legend={t('sets.statusFilter')}
          options={[{ value: undefined, label: t('dictionary.kind.all') }, ...offered.map((value) => ({ value, label: t(`status.${value}`) }))]}
          selected={status}
          onSelect={(value) => setParam('status', value)}
        />
        <p className="text-sm text-ink-muted" aria-live="polite">
          {(text !== '' || status !== undefined) &&
            (matches.length === 0 ? t('sets.noMatches') : t('sets.matches', { count: matches.length, total: items.length }))}
        </p>
      </div>
      {matches.length > 0 && children(matches, `${status}|${query}`)}
    </>
  )
}
