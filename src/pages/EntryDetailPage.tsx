import { Link, Navigate, useParams, useSearchParams } from 'react-router'
import { Button } from '../components/ui/Button.tsx'
import { Card } from '../components/ui/Card.tsx'
import { PageHeader } from '../components/ui/PageHeader.tsx'
import { CustomNotesView } from '../features/customSets/components/CustomNotesView.tsx'
import { useCustomSet } from '../features/customSets/customSetsContext.ts'
import { EntryDetails } from '../features/dictionary/components/EntryDetails.tsx'
import { LoadEntries } from '../features/dictionary/components/LoadEntries.tsx'
import { useDictionary } from '../features/dictionary/dictionaryContext.ts'
import { getStudyItem, getStudyItemId, type StudyItem, type StudyItemId } from '../features/dictionary/studyItem.ts'
import { ItemProgressCard } from '../features/progress/components/ItemProgressCard.tsx'
import { isExcluded } from '../features/progress/progress.ts'
import { useProgress } from '../features/progress/progressContext.ts'
import { useStudySets } from '../features/studySets/useStudySets.ts'
import { getSetPath } from '../features/studySets/setPaths.ts'
import { getSetsWithItem } from '../features/studySets/studySets.ts'
import { buttonClasses } from '../components/ui/buttonStyles.ts'
import { SpeakButton } from '../features/speech/SpeakButton.tsx'
import { useCanSpeak } from '../features/speech/useCanSpeak.ts'
import { t } from '../i18n/index.ts'
import { FeatureRoute } from '../app/FeatureRoute.tsx'
import { getEntryPath } from '../features/dictionary/entryPaths.ts'
import { describeEntry } from '../features/dictionary/entryDescription.ts'
import { NotFoundPage } from './NotFoundPage.tsx'
import { HANGUL } from '../languages/script.ts'

/**
 * Entry page for a character (/characters/好) or a word (/vocabulary/你好).
 * If it is not from HSK 1-4, its chunk of the full dictionary is loaded first.
 */
export function EntryDetailPage({ kind }: { kind: StudyItem['kind'] }) {
  const { id = '' } = useParams()
  const itemId: StudyItemId = kind === 'character' ? `char:${id}` : `word:${id}`
  // A Korean word has no dictionary entry (its meaning lives in its lesson)
  if (HANGUL.test(id)) return <Navigate to="/" replace />
  return (
    <FeatureRoute feature="dictionary">
      <LoadEntries itemIds={[itemId]}>
        <Entry itemId={itemId} />
      </LoadEntries>
    </FeatureRoute>
  )
}

function Entry({ itemId }: { itemId: StudyItemId }) {
  const dictionary = useDictionary()
  const { progress, setItemExcluded, introduceItem } = useProgress()
  // Opened from a custom set (?set=custom-...): also shows the user's notes in that set
  const [searchParams] = useSearchParams()
  const customSet = useCustomSet(searchParams.get('set') ?? undefined)
  const item = getStudyItem(dictionary, itemId)
  const speaks = useCanSpeak()

  if (!item) return <NotFoundPage />

  const isCharacter = item.kind === 'character'
  return (
    <>
      <Link
        to={customSet ? `/study/sets/${encodeURIComponent(customSet.id)}` : '/dictionary'}
        className="mb-2 inline-flex min-h-11 items-center text-sm text-ink-muted hover:text-accent"
      >
        <span aria-hidden="true">← </span>
        {customSet ? t('session.backToSet', { name: customSet.name }) : t('dictionary.backToDictionary')}
      </Link>
      <PageHeader
        title={item.entry.hanzi}
        titleLang="zh-Hans"
        documentTitle={describeEntry(item).title}
        description={t(isCharacter ? 'practice.kind.character' : 'practice.kind.word')}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {speaks && (
              <SpeakButton text={item.entry.hanzi} label={t('dictionary.listen')} className={`${buttonClasses()} border-2 border-transparent`}>
                {t('dictionary.listen')}
              </SpeakButton>
            )}
            {progress.items[itemId] ? (
              <span className="px-2 text-ink-muted">{t('dictionary.inReview')}</span>
            ) : (
              <Button variant="secondary" onClick={() => {
                  introduceItem(itemId)
                  if (isExcluded(progress, itemId)) setItemExcluded(itemId, false)
                }}>
                {t('dictionary.addToReview')}
              </Button>
            )}
          </div>
        }
      />
      <div className="flex max-w-3xl flex-col gap-4 sm:gap-6">
        <EntryDetails item={item} dictionary={dictionary} opener={{ getHref: getEntryPath }} />
        {customSet?.itemIds.includes(getStudyItemId(item)) && <CustomNotesView set={customSet} item={item} />}
        <ItemProgressCard
          item={progress.items[itemId]}
          now={new Date()}
          excluded={isExcluded(progress, itemId) ? { onLearnAfterAll: () => setItemExcluded(itemId, false) } : undefined}
        />
        <StudySetsOfItem item={item} />
      </div>
    </>
  )
}

/** The sets the item is in (it can be in several: 苹果 in HSK 1 and in "Food & drink"). */
function StudySetsOfItem({ item }: { item: StudyItem }) {
  const studySets = useStudySets()
  const sets = getSetsWithItem(studySets, getStudyItemId(item))
  if (sets.length === 0) return null
  return (
    <Card>
      <h2 className="mb-3 text-lg font-semibold">{t('dictionary.inSets')}</h2>
      <ul className="flex flex-wrap gap-2">
        {sets.map((set) => (
          <li key={set.id}>
            <Link
              to={getSetPath(set)}
              className="inline-flex min-h-11 items-center rounded-full border border-line bg-paper px-3 py-1 md:min-h-0 hover:border-accent"
            >
              {set.name}
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  )
}
