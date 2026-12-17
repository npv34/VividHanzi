import { ButtonLink } from '../../components/ui/ButtonLink.tsx'
import { PageHeader } from '../../components/ui/PageHeader.tsx'
import { SetCard } from '../../features/studySets/components/SetCard.tsx'
import { listSetsOfType } from '../../features/studySets/studySets.ts'
import { useStudySets } from '../../features/studySets/useStudySets.ts'
import { t } from '../../i18n/index.ts'

/** My sets: the sets the user has created. */
export function CustomSetListPage() {
  const sets = listSetsOfType(useStudySets(), 'custom')
  return (
    <>
      <PageHeader
        title={t('custom.title')}
        description={t('custom.intro')}
        actions={
          <div className="flex flex-wrap gap-2">
            <ButtonLink to="/study/custom/import" variant="secondary">
              {t('custom.import')}
            </ButtonLink>
            <ButtonLink to="/study/custom/new">{t('custom.create')}</ButtonLink>
          </div>
        }
      />
      {sets.length === 0 ? (
        <p className="text-ink-muted">{t('custom.empty')}</p>
      ) : (
        <ul className="grid gap-3 sm:gap-4 md:grid-cols-2">
          {sets.map((set) => (
            <li key={set.id} className="flex">
              <div className="flex-1">
                <SetCard set={set} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
