import { useId, useState } from 'react'
import { useLocation } from 'react-router'
import { Button } from '../../../components/ui/Button.tsx'
import { t } from '../../../i18n/index.ts'
import { useCourseProgress } from '../../courses/courseProgressContext.ts'
import { useProgress } from '../../progress/progressContext.ts'
import { isBusyPath } from '../busyPath.ts'
import { useWaitingUpdate } from '../serviceWorker.ts'
import { useInstallPrompt } from '../useInstallPrompt.ts'
import { IosInstallSteps } from './IosInstallSteps.tsx'

/**
 * Prompt to add the app to the home screen. It appears above the navigation
 * bar, blocks nothing and, once dismissed, doesn't come back (Settings still
 * offers installation). It waits until the learner has finished something
 * (an answer or a course lesson), and doesn't appear during a session or a
 * lesson, so it won't cover the buttons, nor in Settings, which already has
 * its own install section.
 */
export function InstallBanner() {
  const titleId = useId()
  // On the iPhone the steps are long: folded, so the banner doesn't cover the page
  const [stepsOpen, setStepsOpen] = useState(false)
  const { pathname } = useLocation()
  const { mode, dismissed, install, dismiss } = useInstallPrompt()
  const { progress } = useProgress()
  const { progress: courses } = useCourseProgress()
  const waitingUpdate = useWaitingUpdate()

  const finishedSomething =
    // Answers make the day's activity; an item added from the word page does not
    Object.keys(progress.activity).length > 0 || Object.values(courses).some((c) => Object.keys(c.lessons).length > 0)
  const hidden =
    !finishedSomething ||
    isBusyPath(pathname) ||
    pathname.startsWith('/settings')
  // The update banner takes the same spot
  if (!mode || dismissed || hidden || waitingUpdate) return null

  return (
    <aside
      aria-labelledby={titleId}
      className="fixed inset-x-3 bottom-[calc(var(--mobile-nav-height)+0.75rem)] z-20 flex flex-col gap-3 rounded-2xl border border-line bg-surface p-3 shadow-lg md:p-4 md:inset-x-auto md:right-6 md:bottom-6 md:w-96"
    >
      <div className="flex items-center gap-3">
        <img src={`${import.meta.env.BASE_URL}icons/icon-192.png`} alt="" className="size-11 shrink-0 rounded-xl" />
        <div>
          <h2 id={titleId} className="font-semibold">
            {t('install.title')}
          </h2>
          {(mode !== 'ios' || stepsOpen) && <p className="text-sm text-ink-muted">{t('install.description')}</p>}
        </div>
      </div>
      {mode === 'ios' && stepsOpen && <IosInstallSteps />}
      <div className="flex justify-end gap-2">
        <Button variant="secondary" className="px-4 py-2 text-sm" onClick={dismiss}>
          {t(mode === 'ios' && stepsOpen ? 'install.gotIt' : 'install.notNow')}
        </Button>
        {mode === 'ios' && !stepsOpen && (
          <Button className="px-4 py-2 text-sm" onClick={() => setStepsOpen(true)}>
            {t('install.howTo')}
          </Button>
        )}
        {mode === 'native' && (
          <Button className="px-4 py-2 text-sm" onClick={() => void install()}>
            {t('install.install')}
          </Button>
        )}
      </div>
    </aside>
  )
}
