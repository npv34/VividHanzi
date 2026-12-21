import { useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router'
import { Button } from '../components/ui/Button.tsx'
import type { ButtonVariant } from '../components/ui/buttonStyles.ts'
import { ModalDialog } from '../components/ui/ModalDialog.tsx'
import { useToast } from '../components/ui/toastContext.ts'
import { courseLanguage } from '../features/content/course.ts'
import { useCourseProgress } from '../features/courses/courseProgressContext.ts'
import { usePublishedCourses } from '../features/courses/usePublishedCourses.ts'
import { t } from '../i18n/index.ts'
import { languageName, languageTitle, otherLanguage, useStudyLanguage } from './studyLanguage.ts'

type SwitchLanguageButtonProps = {
  children: ReactNode
  /** Where to go once switched; Home otherwise, since this page can be about the old language. */
  then?: string
  variant?: ButtonVariant
  className?: string
}

/** Opens the question that changes the language being studied: nothing changes until it is confirmed. */
export function SwitchLanguageButton({ children, then = '/', variant = 'secondary', className }: SwitchLanguageButtonProps) {
  const { code, offered, set } = useStudyLanguage()
  const { courses } = usePublishedCourses({ anyLanguage: true })
  const { progress } = useCourseProgress()
  const navigate = useNavigate()
  const toast = useToast()
  const [open, setOpen] = useState(false)
  const to = otherLanguage(code)
  const names = { from: languageName(code), to: languageName(to) }
  const halfway = courses.some((c) => courseLanguage(c.course) === code && progress[c.slug]?.current !== undefined)

  if (!offered.includes(to)) {
    return (
      <div className="flex flex-col items-start gap-1">
        <Button variant={variant} className={className} disabled>
          {children}
        </Button>
        <p className="text-sm text-ink-muted">{t(navigator.onLine ? 'studyLanguage.noCourses' : 'studyLanguage.offline', { language: names.to })}</p>
      </div>
    )
  }

  const confirm = () => {
    setOpen(false)
    set(to)
    void navigate(then, { replace: true })
    toast({ text: t('studyLanguage.switched', names) })
  }
  return (
    <>
      <Button variant={variant} className={className} aria-haspopup="dialog" onClick={() => setOpen(true)}>
        {children}
      </Button>
      {open && (
        <ModalDialog title={t('studyLanguage.confirmTitle')} onClose={() => setOpen(false)}>
          <p className="text-lg font-medium">
            {languageTitle(code)} <span aria-hidden="true">→</span> {languageTitle(to)}
          </p>
          <p>{t('studyLanguage.confirmText', names)}</p>
          {halfway && <p>{t('studyLanguage.confirmHalfway', names)}</p>}
          <div className="flex flex-col gap-3">
            <Button variant="secondary" onClick={() => setOpen(false)}>
              {t('studyLanguage.stay', names)}
            </Button>
            <Button onClick={confirm}>{t('studyLanguage.switchTo', names)}</Button>
          </div>
        </ModalDialog>
      )}
    </>
  )
}
