import { PageHeader } from '../../components/ui/PageHeader.tsx'
import { TOPIC_CURATION_NOTE } from '../../data/topics.ts'
import { useStudySets } from '../../features/studySets/useStudySets.ts'
import { SetCard } from '../../features/studySets/components/SetCard.tsx'
import { listSetsOfType } from '../../features/studySets/studySets.ts'
import type { StudySetType } from '../../features/studySets/types.ts'
import { t } from '../../i18n/index.ts'

/** List of sets of one type (HSK or topics). New sets show up automatically. */
export function SetListPage({ type }: { type: Exclude<StudySetType, 'custom'> }) {
  const sets = listSetsOfType(useStudySets(), type).filter((set) => !set.retired)
  return (
    <>
      <PageHeader title={t(type === 'hsk' ? 'study.hskTitle' : 'study.topicsTitle')} description={type === 'hsk' ? t('study.hskIntro') : TOPIC_CURATION_NOTE} />
      <ul className="grid gap-3 sm:gap-4 md:grid-cols-2">
        {sets.map((set) => (
          <li key={set.id} className="flex">
            <div className="flex-1">
              <SetCard set={set} />
            </div>
          </li>
        ))}
      </ul>
    </>
  )
}
