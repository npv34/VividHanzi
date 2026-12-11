import { useId } from 'react'
import { useLocation } from 'react-router'
import { Button } from '../../../components/ui/Button.tsx'
import { t } from '../../../i18n/index.ts'
import { isBusyPath } from '../busyPath.ts'
import { useWaitingUpdate } from '../serviceWorker.ts'

/** Offers to reload when a new version is waiting; never during a lesson or a session. */
export function UpdateBanner() {
  const titleId = useId()
  const { pathname } = useLocation()
  const apply = useWaitingUpdate()
  if (!apply || isBusyPath(pathname)) return null

  return (
    <aside
      aria-labelledby={titleId}
      className="fixed inset-x-3 bottom-[calc(var(--mobile-nav-height)+0.75rem)] z-20 flex items-center justify-between gap-3 rounded-2xl border border-line bg-surface p-4 shadow-lg md:inset-x-auto md:right-6 md:bottom-6 md:w-96"
    >
      <h2 id={titleId} className="font-semibold">
        {t('update.title')}
      </h2>
      <Button className="px-4 py-2 text-sm" onClick={apply}>
        {t('update.reload')}
      </Button>
    </aside>
  )
}
