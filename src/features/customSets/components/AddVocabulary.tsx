import { useId, useState } from 'react'
import { Button } from '../../../components/ui/Button.tsx'
import { t } from '../../../i18n/index.ts'
import { EntryLabel } from '../../dictionary/components/EntryLabel.tsx'
import { formatPinyin } from '../../dictionary/dictionary.ts'
import { getStudyItemId } from '../../dictionary/studyItem.ts'
import { useDictionaryStore } from '../../dictionary/dictionaryContext.ts'
import { SearchAllButton } from '../../dictionary/components/DictionarySearch.tsx'
import { useWholeDictionary } from '../../dictionary/useWholeDictionary.ts'
import { useDictionarySearch } from '../../dictionary/useDictionarySearch.ts'
import type { StudySet } from '../../studySets/types.ts'
import { useCustomSets } from '../customSetsContext.ts'

/** Maximum number of results shown; to see others, the search is refined. */
const RESULT_LIMIT = 20

/**
 * Search box to add items to a custom set. It uses the same search as the
 * dictionary: HSK 1-4, and the rest of CC-CEDICT once asked for (see useWholeDictionary),
 * and adds the item's id: never a copy.
 */
export function AddVocabulary({ set }: { set: StudySet }) {
  const { addItem } = useCustomSets()
  const [query, setQuery] = useState('')
  const inputId = useId()
  const [whole, askForWhole] = useWholeDictionary(useDictionaryStore().isComplete())
  const { results, status, dictionary } = useDictionarySearch(query, { limit: RESULT_LIMIT, whole })

  return (
    <section aria-labelledby={`${inputId}-title`} className="flex flex-col gap-3">
      <h2 id={`${inputId}-title`} className="text-lg font-semibold">
        {t('custom.addVocabulary')}
      </h2>
      <p className="text-sm text-ink-muted">{t('custom.addHint')}</p>
      <label htmlFor={inputId} className="sr-only">
        {t('dictionary.search')}
      </label>
      <input
        id={inputId}
        type="search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder={t('dictionary.searchPlaceholder')}
        autoComplete="off"
        className="w-full rounded-xl border border-line bg-surface px-4 py-2.5"
      />
      {status === 'too-short' && <p className="text-sm text-ink-muted">{t('dictionary.queryTooShort')}</p>}
      {status === 'ready' && dictionary === 'hsk' && <SearchAllButton onClick={askForWhole} />}
      {status !== 'idle' && (dictionary === 'loading' || dictionary === 'error') && (
        <p className="text-sm text-ink-muted" role="status">
          {t(dictionary === 'loading' ? 'dictionary.loadingFull' : 'dictionary.fullUnavailable')}
        </p>
      )}
      {results.length > 0 && (
        <ul aria-label={t('dictionary.results')} className="divide-y divide-line rounded-2xl border border-line bg-surface">
          {results.map((item) => {
            const itemId = getStudyItemId(item)
            const inSet = set.itemIds.includes(itemId)
            return (
              <li key={itemId} className="flex items-center justify-between gap-3 px-4 py-2.5">
                <EntryLabel entry={item.entry} withMeaning />
                {inSet ? (
                  <span className="shrink-0 text-sm text-ink-muted">{t('custom.inSet')}</span>
                ) : (
                  <Button
                    variant="secondary"
                    className="shrink-0 px-3 py-1.5 text-sm"
                    aria-label={t('custom.addNamed', { hanzi: item.entry.hanzi, pinyin: formatPinyin(item.entry) })}
                    onClick={() => addItem(set.id, itemId)}
                  >
                    {t('custom.add')}
                  </Button>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
