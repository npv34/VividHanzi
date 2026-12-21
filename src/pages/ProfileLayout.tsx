import { NavLink, Outlet } from 'react-router'
import { ButtonLink } from '../components/ui/ButtonLink.tsx'
import { PageHeader } from '../components/ui/PageHeader.tsx'
import { t, type MessageKey } from '../i18n/index.ts'

const PROFILE_TABS: readonly { path: string; labelKey: MessageKey }[] = [
  { path: '/profile', labelKey: 'profile.overviewTab' },
  { path: '/profile/stats', labelKey: 'profile.statsTab' },
]

/** Profile: Overview and Statistics tabs, as links so Back and bookmarks work. */
export function ProfileLayout() {
  return (
    <>
      <PageHeader
        title={t('nav.profile')}
        description={t('profile.description')}
        inlineActions
        actions={
          <ButtonLink to="/settings" variant="secondary">
            {t('nav.settings')}
          </ButtonLink>
        }
      />
      <nav aria-label={t('profile.tabs')} className="mb-4 sm:mb-6">
        <ul className="flex gap-1 border-b border-line">
          {PROFILE_TABS.map((tab) => (
            <li key={tab.path} className="flex-1 sm:flex-none">
              <NavLink
                to={tab.path}
                end
                className={({ isActive }) =>
                  `-mb-px block border-b-2 px-2 py-2.5 text-center font-medium whitespace-nowrap sm:px-4 ${
                    isActive ? 'border-accent text-accent-strong' : 'border-transparent text-ink-muted hover:text-ink'
                  }`
                }
              >
                {t(tab.labelKey)}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
      <Outlet />
    </>
  )
}
