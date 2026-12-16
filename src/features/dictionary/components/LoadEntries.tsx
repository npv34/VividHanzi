import type { ReactNode } from 'react'
import { Loading } from '../../../components/ui/Loading.tsx'
import { t } from '../../../i18n/index.ts'
import { useLoadItems } from '../dictionaryContext.ts'
import type { StudyItemId } from '../studyItem.ts'

type LoadEntriesProps = {
  itemIds: readonly StudyItemId[]
  children: ReactNode
  /** Shown while they load, instead of the usual outline. */
  fallback?: ReactNode
}

/**
 * Shows `children` once the entries for these items have loaded.
 * HSK 1-4 ones are always there; full dictionary ones are
 * requested the first time (a custom set, an entry page).
 */
export function LoadEntries({ itemIds, children, fallback }: LoadEntriesProps) {
  const status = useLoadItems(itemIds)
  if (status === 'loading') {
    return fallback ?? <Loading label={t('dictionary.loadingEntries')} shape="list" />
  }
  if (status === 'error') {
    return (
      <p role="alert" className="text-ink-muted">
        {t('dictionary.entriesUnavailable')}
      </p>
    )
  }
  return children
}
