import { Link, useLocation } from 'react-router'
import { t } from '../../i18n/index.ts'
import { useLanguagePack } from '../../languages/LanguagePackContext.ts'
import { NAVIGATION_ITEMS, type NavigationItem } from '../navigation.ts'

// Whole class names, so Tailwind sees them
const COLUMNS: Record<number, string> = { 3: 'grid-cols-3', 4: 'grid-cols-4', 5: 'grid-cols-5' }

/**
 * A single list of links that changes shape with the screen width:
 * a fixed bottom bar on mobile and a sidebar from `md` up.
 * That way we don't duplicate the navigation for each size.
 */
export function MainNavigation() {
  const { pathname } = useLocation()
  const { code, features } = useLanguagePack()
  const items = NAVIGATION_ITEMS.filter((item) => !item.feature || features.has(item.feature))
  // Not NavLink: it cannot mark an item active for extra prefixes (Study on /readings)
  const isActive = (item: NavigationItem) =>
    [item.path, ...(item.activePrefixes ?? [])].some((p) =>
      p === '/' ? pathname === '/' : pathname === p || pathname.startsWith(`${p}/`),
    )
  return (
    <nav
      aria-label={t('app.mainNavigation')}
      className="fixed inset-x-0 bottom-0 z-10 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] md:sticky md:top-0 md:flex md:h-screen md:flex-col md:w-60 md:shrink-0 md:border-t-0 md:border-r md:px-4 md:py-6"
    >
      <Link
        to="/"
        className="mb-8 hidden items-center gap-3 rounded-xl px-3 text-lg font-semibold tracking-tight md:flex"
      >
        <img src={`${import.meta.env.BASE_URL}logo.svg`} alt="" className="size-9" />
        {t('app.name')}
      </Link>

      {/* On mobile each link is exactly 3.5rem tall (--mobile-nav-height in index.css) */}
      <ul className={`grid ${COLUMNS[items.length] ?? 'grid-cols-5'} md:flex md:flex-col md:gap-1`}>
        {items.map((item) => {
          const active = isActive(item)
          return (
            <li key={item.path}>
              <Link
                to={item.path}
                aria-current={active ? 'page' : undefined}
                className={`flex h-14 flex-col items-center justify-center gap-0.5 px-1 text-[0.6875rem] font-medium tracking-tight transition-colors md:h-auto md:flex-row md:justify-start md:gap-3 md:rounded-xl md:px-3 md:py-2.5 md:text-base md:tracking-normal ${
                  active ? 'text-accent-strong md:bg-accent-soft' : 'text-ink-muted hover:text-ink md:hover:bg-paper'
                }`}
              >
                <span aria-hidden="true" className="font-hanzi text-xl leading-none">
                  {item.symbol[code]}
                </span>
                {t(item.labelKey)}
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
