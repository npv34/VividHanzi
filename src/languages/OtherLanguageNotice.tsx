import { useLocation } from 'react-router'
import { ButtonLink } from '../components/ui/ButtonLink.tsx'
import { SwitchLanguageButton } from './SwitchLanguageButton.tsx'
import { t } from '../i18n/index.ts'
import { languageName, otherLanguage, useStudyLanguage } from './studyLanguage.ts'

/** A page of the other language: says so and lets the learner stay or switch, instead of switching or leaving on its own. */
export function OtherLanguageNotice({ kind }: { kind: 'course' | 'feature' }) {
  const { code } = useStudyLanguage()
  const { pathname, search } = useLocation()
  const names = { current: languageName(code), other: languageName(otherLanguage(code)) }
  return (
    <div className="flex flex-col items-start gap-4">
      <h1 className="text-2xl font-semibold">{t(kind === 'course' ? 'studyLanguage.otherCourse' : 'studyLanguage.otherFeature', names)}</h1>
      <p>{t('studyLanguage.studyingNow', names)}</p>
      <div className="flex flex-wrap gap-3">
        <ButtonLink to="/" variant="secondary">
          {t('studyLanguage.stay', { from: names.current })}
        </ButtonLink>
        <SwitchLanguageButton then={pathname + search} variant="primary">
          {t(kind === 'course' ? 'studyLanguage.switchAndOpen' : 'studyLanguage.switchTo', { to: names.other })}
        </SwitchLanguageButton>
      </div>
    </div>
  )
}
