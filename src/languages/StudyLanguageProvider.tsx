import { useMemo, type ReactNode } from 'react'
import { useClassCourses } from '../features/classes/useClassCourses.ts'
import { useSettings } from '../features/settings/settingsContext.ts'
import { getLanguagePack } from './index.ts'
import { LanguagePackContext } from './LanguagePackContext.ts'
import { defaultStudyLanguage, StudyLanguageContext } from './studyLanguage.ts'

/** Gives the app the pack of the language being studied: the one chosen, else the classes' one. */
export function StudyLanguageProvider({ children }: { children: ReactNode }) {
  const { settings, updateSettings } = useSettings()
  const classCourses = useClassCourses()
  const code = settings.studyLanguage ?? defaultStudyLanguage(classCourses.map((c) => c.course))
  const study = useMemo(() => ({ code, set: (next: typeof code) => updateSettings({ studyLanguage: next }) }), [code, updateSettings])
  return (
    <StudyLanguageContext value={study}>
      <LanguagePackContext value={getLanguagePack(code)}>{children}</LanguagePackContext>
    </StudyLanguageContext>
  )
}
