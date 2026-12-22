import { useEffect, type ReactNode } from 'react'
import { Button } from '../components/ui/Button.tsx'
import { Loading } from '../components/ui/Loading.tsx'
import { ModalDialog } from '../components/ui/ModalDialog.tsx'
import { useToast } from '../components/ui/toastContext.ts'
import { useAccount } from '../features/account/accountContext.ts'
import { usePublishedContent } from '../features/content/contentContext.ts'
import { usePublishedCourses } from '../features/courses/usePublishedCourses.ts'
import { useCourseProgress } from '../features/courses/courseProgressContext.ts'
import { useProgress } from '../features/progress/progressContext.ts'
import { loadSyncState } from '../features/sync/syncState.ts'
import { t } from '../i18n/index.ts'
import { LanguageChooser } from './LanguageChooser.tsx'
import { languageName, languageOfProgress, useStudyLanguage } from './studyLanguage.ts'

/**
 * Nobody studies a language they did not choose: with courses in two languages, a newcomer picks one
 * before anything else. Who studied before there was a choice keeps their language. Also answers what
 * signing in brought (see accountLanguage.ts).
 */
export function StudyLanguageGate({ children }: { children: ReactNode }) {
  const { code, chosen, offered, set, accountNotice, clearAccountNotice } = useStudyLanguage()
  const { loading, user, syncStatus } = useAccount()
  const { courses, status } = usePublishedCourses({ anyLanguage: true })
  const { courseLanguages } = usePublishedContent()
  const { progress } = useProgress()
  const { progress: courseProgress } = useCourseProgress()
  const toast = useToast()

  // The account may bring a language: neither ask nor decide before its first sync
  const accountPending = loading || (user !== null && loadSyncState()?.userId !== user.id && (syncStatus === 'idle' || syncStatus === 'syncing'))
  // Cached courses count: a later sync must never take away the page (and the lesson) being used. A newcomer, who
  // studied nothing, can choose from the languages of the index while the courses are still on their way
  const fresh = Object.keys(progress.items).length === 0 && Object.keys(progress.writing).length === 0 && Object.keys(courseProgress).length === 0
  const contentReady = status === 'ready' || courses.length > 0 || (courseLanguages !== undefined && fresh)
  const studied = chosen === null && contentReady && !accountPending ? languageOfProgress(progress, courseProgress, courses) : null
  const choice = offered.length > 1
  useEffect(() => {
    if (!studied) return
    set(studied)
    if (choice) toast({ text: t('studyLanguage.migrated', { language: languageName(studied) }), link: { to: '/profile', label: t('nav.profile') } })
  }, [studied, choice, set, toast])

  // The device had chosen nothing: the account's language is already in use, only say it
  const arrived = accountNotice && accountNotice.device === undefined ? accountNotice.account : null
  useEffect(() => {
    if (!arrived) return
    toast({ text: t('studyLanguage.accountStudies', { language: languageName(arrived) }) })
    clearAccountNotice()
  }, [arrived, toast, clearAccountNotice])

  if (accountNotice?.device) {
    const { account, device } = accountNotice
    const keep = (language: typeof account) => {
      set(language)
      clearAccountNotice()
    }
    return (
      <ModalDialog title={t('studyLanguage.conflictTitle')}>
        <p>{t('studyLanguage.conflictText', { account: languageName(account), device: languageName(device) })}</p>
        <div className="flex flex-col gap-3">
          <Button variant="secondary" onClick={() => keep(account)}>
            {t('studyLanguage.followAccount', { language: languageName(account) })}
          </Button>
          <Button variant="secondary" onClick={() => keep(device)}>
            {t('studyLanguage.keepDevice', { language: languageName(device) })}
          </Button>
        </div>
      </ModalDialog>
    )
  }
  // `studied` turns up mid-lesson too, with a newcomer's first answer: already that language, nothing to redraw
  if (chosen !== null || studied === code) return children
  if (studied) return null // set in the effect above
  // Until the courses arrive nobody knows whether there is a choice
  if (!contentReady || (choice && accountPending)) return <Loading label={t('courses.loading')} shape="today" />
  return choice ? <LanguageChooser /> : children
}
