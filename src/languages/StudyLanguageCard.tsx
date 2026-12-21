import { Card } from '../components/ui/Card.tsx'
import { t } from '../i18n/index.ts'
import { languageTitle, useStudyLanguage } from './studyLanguage.ts'
import { SwitchLanguageButton } from './SwitchLanguageButton.tsx'

/** The language being studied and the way to change it (Settings). */
export function StudyLanguageSetting() {
  const { code } = useStudyLanguage()
  return (
    <div className="flex flex-col items-start gap-3">
      <p className="text-lg font-medium">{languageTitle(code)}</p>
      <p className="text-sm text-ink-muted">{t('studyLanguage.settingHint')}</p>
      <SwitchLanguageButton>{t('studyLanguage.change')}</SwitchLanguageButton>
    </div>
  )
}

/** The same in Profile. */
export function StudyLanguageCard() {
  return (
    <Card className="flex flex-col gap-3">
      <h2 className="text-lg font-semibold">{t('studyLanguage.label')}</h2>
      <StudyLanguageSetting />
    </Card>
  )
}
