import { useEffect, useRef, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router'
import { Button } from '../../../src/components/ui/Button.tsx'
import { useAdminAuth } from '../auth/adminAuthContext.ts'
import { countContentByStatus } from '../content/contentApi.ts'
import { text } from '../text.ts'

const toggleClasses = 'inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-lg hover:bg-paper'

const groupClasses = 'mt-4 mb-1 px-3 text-xs font-semibold tracking-wide text-ink-muted uppercase'

const linkClasses = ({ isActive }: { isActive: boolean }) =>
  `block rounded-xl px-3 py-2 font-medium transition-colors ${
    isActive ? 'bg-accent-soft text-accent-strong' : 'text-ink hover:bg-paper'
  }`

/** Desktop layout: sidebar on the left (navigation, account), page on the right. */
export function AdminLayout() {
  const auth = useAdminAuth()
  const pending = usePendingReviewCount()
  const [sidebar, setSidebar] = useSidebarShown()
  const showButton = useRef<HTMLButtonElement>(null)
  const hideButton = useRef<HTMLButtonElement>(null)
  // After a toggle the pressed button is gone: focus moves to the one that replaced it
  const toggled = useRef(false)
  useEffect(() => {
    if (!toggled.current) return
    toggled.current = false
    ;(sidebar ? hideButton : showButton).current?.focus()
  }, [sidebar])
  const toggle = (shown: boolean) => {
    toggled.current = true
    setSidebar(shown)
  }
  if (auth.status !== 'ready') return null

  return (
    <div className="flex min-h-screen bg-paper text-ink">
      {!sidebar && (
        <button
          ref={showButton}
          type="button"
          aria-label={text.sidebar.show}
          aria-expanded={false}
          onClick={() => toggle(true)}
          className={`${toggleClasses} fixed top-4 left-3 z-20 border border-line bg-surface shadow-sm`}
        >
          ☰
        </button>
      )}
      {sidebar && (
      <aside className="flex w-64 shrink-0 flex-col border-r border-line bg-surface p-4">
        <div className="mb-6 flex items-center gap-2 pl-3">
          <p className="text-lg font-semibold">{text.appName}</p>
          <button
            ref={hideButton}
            type="button"
            aria-label={text.sidebar.hide}
            aria-expanded={true}
            onClick={() => toggle(false)}
            className={`${toggleClasses} ml-auto`}
          >
            ☰
          </button>
        </div>
        <nav className="flex flex-col gap-1">
          <NavLink to="/" end className={linkClasses}>
            {text.navDashboard}
          </NavLink>
          <p className={groupClasses}>{text.navGroupContent}</p>
          <NavLink to="/courses" className={linkClasses}>
            {text.navCourses}
          </NavLink>
          <NavLink to="/topic-sets" className={linkClasses}>
            {text.navTopicSets}
          </NavLink>
          <NavLink to="/grammar" className={linkClasses}>
            {text.navGrammar}
          </NavLink>
          <NavLink to="/readings" className={linkClasses}>
            {text.navReadings}
          </NavLink>
          <NavLink to="/classes" className={linkClasses}>
            {text.navClasses}
          </NavLink>
          <NavLink to="/learner-stats" className={linkClasses}>
            {text.navLearnerStats}
          </NavLink>
          {auth.role === 'admin' && (
            <>
              <NavLink to="/review-queue" className={linkClasses}>
                {pending === null ? text.navReviewQueue : `${text.navReviewQueue} (${pending})`}
              </NavLink>
              <p className={groupClasses}>{text.navGroupSystem}</p>
              <NavLink to="/users" className={linkClasses}>
                {text.navUsers}
              </NavLink>
              <p className="mt-1 px-3 py-2 font-medium text-ink">{text.navAi}</p>
              {/* The parts of Cấu hình AI, set in under it */}
              <div className="ml-3 flex flex-col gap-1 border-l border-line pl-2">
                {(
                  [
                    ['/ai/providers', text.navAiProviders],
                    ['/ai/usage', text.navAiUsage],
                    ['/ai/learners', text.navAiLearners],
                    ['/ai/voice', text.navAiVoice],
                  ] as const
                ).map(([to, label]) => (
                  <NavLink key={to} to={to} className={linkClasses}>
                    {label}
                  </NavLink>
                ))}
              </div>
              <NavLink to="/sounds" className={linkClasses}>
                {text.navSounds}
              </NavLink>
            </>
          )}
        </nav>
        <div className="mt-auto flex flex-col gap-2 border-t border-line px-3 pt-4">
          <p className="truncate text-sm" title={auth.email}>
            {auth.email}
          </p>
          <p className="text-sm text-ink-muted">{text.roleNames[auth.role]}</p>
          <Button variant="secondary" onClick={() => void auth.signOut()}>
            {text.signOut}
          </Button>
        </div>
      </aside>
      )}
      {/* With the sidebar hidden, room on the left for the floating ☰ button */}
      <main className={`min-w-0 flex-1 p-8 ${sidebar ? '' : 'pl-16'}`}>
        <Outlet />
      </main>
    </div>
  )
}

/** Items waiting for review, for the admin's sidebar; null for teachers, while loading, or when it fails. */
function usePendingReviewCount(): number | null {
  const auth = useAdminAuth()
  const [count, setCount] = useState<number | null>(null)
  // Refetched on every page change, so publishing or sending back shows up in the count
  const { pathname } = useLocation()
  const client = auth.status === 'ready' && auth.role === 'admin' ? auth.client : null
  useEffect(() => {
    if (!client) return
    let cancelled = false
    countContentByStatus(client).then(
      (counts) => {
        if (!cancelled) setCount(counts.in_review)
      },
      () => {},
    )
    return () => {
      cancelled = true
    }
  }, [client, pathname])
  return client ? count : null
}

const SIDEBAR_KEY = 'vividhanzi.admin.sidebar'

/** Whether the sidebar is shown; remembered in this browser, shown by default. */
function useSidebarShown(): [boolean, (shown: boolean) => void] {
  const [shown, setShown] = useState(() => {
    try {
      return localStorage.getItem(SIDEBAR_KEY) !== 'hidden'
    } catch {
      return true
    }
  })
  const set = (next: boolean) => {
    setShown(next)
    try {
      localStorage.setItem(SIDEBAR_KEY, next ? 'shown' : 'hidden')
    } catch {
      // Storage unavailable (private mode): the choice lasts for this visit only
    }
  }
  return [shown, set]
}
