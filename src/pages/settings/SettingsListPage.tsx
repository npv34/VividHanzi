import { Link } from 'react-router'
import { PageHeader } from '../../components/ui/PageHeader.tsx'
import { useSettings } from '../../features/settings/settingsContext.ts'
import { t } from '../../i18n/index.ts'
import { SETTINGS_SECTIONS, type SettingsSection } from './sections.ts'

/** What belongs together on the list; the account is in Profile. */
const GROUPS: (SettingsSection['id'] | 'account')[][] = [
  ['language', 'study', 'tones', 'sound', 'appearance'],
  ['account', 'app', 'data'],
  ['about'],
]

/** Settings: one row per section with what is chosen now; each opens its own page. */
export function SettingsListPage() {
  const { settings } = useSettings()
  return (
    <>
      <PageHeader title={t('nav.settings')} />
      <div className="flex max-w-2xl flex-col gap-4">
        {GROUPS.map((group) => (
          <ul key={group[0]} className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
            {group.map((id) => {
              if (id === 'account') return <Row key={id} to="/profile" title={t('account.title')} />
              const section = SETTINGS_SECTIONS.find((s) => s.id === id)!
              return <Row key={id} to={`/settings/${id}`} title={t(section.titleKey)} value={section.value?.(settings)} />
            })}
          </ul>
        ))}
      </div>
    </>
  )
}

function Row({ to, title, value }: { to: string; title: string; value?: string }) {
  return (
    <li>
      <Link to={to} className="flex min-h-14 items-center gap-3 px-4 py-3 hover:bg-accent-soft focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent">
        <span className="flex-1 font-medium">{title}</span>{' '}
        {value && <span className="text-ink-muted">{value}</span>}
        <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="size-5 shrink-0 text-ink-muted">
          <path d="m9 18 6-6-6-6" />
        </svg>
      </Link>
    </li>
  )
}
