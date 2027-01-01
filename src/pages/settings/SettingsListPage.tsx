import { LinkRow, LinkRows } from '../../components/ui/LinkRow.tsx'
import { PageHeader } from '../../components/ui/PageHeader.tsx'
import { useSettings } from '../../features/settings/settingsContext.ts'
import { t } from '../../i18n/index.ts'
import { useLanguagePack } from '../../languages/LanguagePackContext.ts'
import { languageTitle } from '../../languages/studyLanguage.ts'
import { SETTINGS_SECTIONS, type SettingsSection } from './sections.ts'

/** What belongs together on the list; the account is in Profile. */
const GROUPS: (SettingsSection['id'] | 'account')[][] = [
  ['studyLanguage', 'language', 'study', 'reminder', 'tones', 'sound', 'appearance'],
  ['account', 'app', 'data'],
  ['about'],
]

/** Settings: one row per section with what is chosen now; each opens its own page. */
export function SettingsListPage() {
  const { settings } = useSettings()
  const { code, features } = useLanguagePack()
  return (
    <>
      <PageHeader title={t('nav.settings')} />
      <div className="flex max-w-2xl flex-col gap-4">
        {GROUPS.map((group) => (
          <LinkRows key={group[0]}>
            {group.map((id) => {
              if (id === 'account') return <LinkRow key={id} to="/profile" title={t('account.title')} />
              const section = SETTINGS_SECTIONS.find((s) => s.id === id)!
              if (section.available === false) return null
              if (section.feature && !features.has(section.feature)) return null
              return <LinkRow key={id} to={`/settings/${id}`} title={t(section.titleKey)} value={id === 'studyLanguage' ? languageTitle(code) : section.value?.(settings)} />
            })}
          </LinkRows>
        ))}
      </div>
    </>
  )
}
