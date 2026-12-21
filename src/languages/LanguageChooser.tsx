import { useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { Button } from '../components/ui/Button.tsx'
import { useToast } from '../components/ui/toastContext.ts'
import { useAccount } from '../features/account/accountContext.ts'
import { AccountCard } from '../features/account/components/AccountCard.tsx'
import { useClassCourses } from '../features/classes/useClassCourses.ts'
import { courseLanguage } from '../features/content/course.ts'
import { usePublishedCourses } from '../features/courses/usePublishedCourses.ts'
import { t } from '../i18n/index.ts'
import { classLanguage, languageName, languageTitle, useStudyLanguage } from './studyLanguage.ts'
import type { LanguageCode } from './types.ts'

/** The first screen of a newcomer: which language to study. Nothing is chosen for them, and there is no way around it. */
export function LanguageChooser() {
  const { offered, set } = useStudyLanguage()
  const { enabled, user } = useAccount()
  const { courses } = usePublishedCourses({ anyLanguage: true })
  const ofClasses = classLanguage(useClassCourses({ anyLanguage: true }).map((c) => c.course))
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const toast = useToast()
  const [picked, setPicked] = useState<LanguageCode | null>(null)
  const [signingIn, setSigningIn] = useState(false)

  // A course opened by link: said here, and opened after if it is of the language picked
  const slug = /^\/courses\/([^/]+)/.exec(pathname)?.[1]
  const linked = courses.find((c) => c.slug === slug)
  const linkedLanguage = linked && courseLanguage(linked.course)

  const start = (code: LanguageCode) => {
    set(code)
    if (!linkedLanguage || linkedLanguage === code) return
    void navigate('/', { replace: true })
    toast({ text: t('studyLanguage.linkSkipped', { other: languageName(linkedLanguage), current: languageName(code) }) })
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center gap-5 px-4 py-8">
      <title>{`${t('studyLanguage.chooseTitle')} · ${t('app.name')}`}</title>
      <div>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{t('studyLanguage.chooseTitle')}</h1>
        <p className="mt-2 text-ink-muted">{t('studyLanguage.chooseText')}</p>
      </div>
      {linkedLanguage && <p>{t('studyLanguage.linkOpened', { language: languageName(linkedLanguage) })}</p>}
      {ofClasses && <p>{t('studyLanguage.classStudies', { language: languageName(ofClasses) })}</p>}
      <form
        className="flex flex-col gap-5"
        onSubmit={(event) => {
          event.preventDefault()
          if (picked) start(picked)
        }}
      >
        <fieldset className="flex flex-col gap-3">
          <legend className="sr-only">{t('studyLanguage.label')}</legend>
          {offered.map((code) => (
            <label
              key={code}
              className="flex cursor-pointer items-start gap-3 rounded-2xl border-2 border-line bg-surface p-4 has-checked:border-accent has-checked:bg-accent-soft has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent"
            >
              <input type="radio" name="study-language" className="mt-1 size-5 shrink-0 accent-accent" checked={picked === code} onChange={() => setPicked(code)} />
              <span>
                <span className="block text-lg font-semibold">{languageTitle(code)}</span>
                <span className="text-ink-muted">{t(`studyLanguage.about.${code}`)}</span>
              </span>
            </label>
          ))}
        </fieldset>
        <Button type="submit" disabled={picked === null}>
          {picked ? t('today.start', { language: languageName(picked) }) : t('studyLanguage.pickFirst')}
        </Button>
      </form>
      <p className="text-sm text-ink-muted">{t('studyLanguage.chooseNote')}</p>
      {enabled && !user && (
        <>
          <button type="button" aria-expanded={signingIn} className="min-h-11 self-start text-accent-strong underline underline-offset-2" onClick={() => setSigningIn(!signingIn)}>
            {t('studyLanguage.haveAccount')}
          </button>
          {signingIn && <AccountCard />}
        </>
      )}
    </main>
  )
}
