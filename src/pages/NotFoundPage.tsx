import { useParams } from 'react-router'
import { ButtonLink } from '../components/ui/ButtonLink.tsx'
import { PageHeader } from '../components/ui/PageHeader.tsx'
import { Mascot } from '../components/ui/Mascot.tsx'
import { t } from '../i18n/index.ts'
import { useLanguagePack } from '../languages/LanguagePackContext.ts'

export function NotFoundPage() {
  // Only the entry pages have an :id: the word looked for, some with their reading (长[cháng])
  const word = useParams().id?.replace(/\[.*$/, '')
  const { features } = useLanguagePack()
  return (
    <>
      <PageHeader title={t('notFound.title')} description={t('notFound.description')} />
      <Mascot pose="wait" className="mb-6 w-28" />
      <div className="flex flex-wrap gap-3">
        {features.has('dictionary') && (
          <ButtonLink to={word ? `/dictionary?q=${encodeURIComponent(word)}` : '/dictionary'}>
            {word ? t('notFound.searchWord', { word }) : t('notFound.search')}
          </ButtonLink>
        )}
        <ButtonLink to="/" variant="secondary">
          {t('notFound.backHome')}
        </ButtonLink>
      </div>
    </>
  )
}
