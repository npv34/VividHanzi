import { Link, useParams } from 'react-router'
import { Card } from '../../components/ui/Card.tsx'
import { PageHeader } from '../../components/ui/PageHeader.tsx'
import { t } from '../../i18n/index.ts'
import { useLanguagePack } from '../../languages/LanguagePackContext.ts'
import { OtherLanguageNotice } from '../../languages/OtherLanguageNotice.tsx'
import { NotFoundPage } from '../NotFoundPage.tsx'
import { SETTINGS_SECTIONS } from './sections.ts'

/** One section of the settings: /settings/language. */
export function SettingsSectionPage() {
  const { section: id } = useParams()
  const section = SETTINGS_SECTIONS.find((s) => s.id === id)
  const { features } = useLanguagePack()
  if (!section || section.available === false) return <NotFoundPage />
  if (section.feature && !features.has(section.feature)) return <OtherLanguageNotice kind="feature" />
  return (
    <>
      <Link to="/settings" className="mb-2 inline-flex min-h-11 items-center text-accent-strong hover:underline">
        ← {t('nav.settings')}
      </Link>
      <PageHeader title={t(section.titleKey)} />
      <Card className="max-w-2xl">
        <section.Content />
      </Card>
    </>
  )
}
