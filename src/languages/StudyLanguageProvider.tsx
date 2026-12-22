import { useMemo, useState, type ReactNode } from 'react'
import { courseLanguage } from '../features/content/course.ts'
import { usePublishedContent } from '../features/content/contentContext.ts'
import { usePublishedCourses } from '../features/courses/usePublishedCourses.ts'
import { useSettings } from '../features/settings/settingsContext.ts'
import type { KeyValueStorage } from '../lib/storage.ts'
import { clearAccountLanguageNotice, loadAccountLanguageNotice } from './accountLanguage.ts'
import { getLanguagePack, LANGUAGE_CODES } from './index.ts'
import { LanguagePackContext } from './LanguagePackContext.ts'
import { StudyLanguageContext, type StudyLanguage } from './studyLanguage.ts'

/** Gives the app the pack of the language being studied. */
export function StudyLanguageProvider({ children, storage }: { children: ReactNode; storage?: KeyValueStorage }) {
  const { settings, updateSettings } = useSettings()
  const { courses } = usePublishedCourses({ anyLanguage: true })
  const [accountNotice, setAccountNotice] = useState(() => loadAccountLanguageNotice(storage))
  const chosen = settings.studyLanguage ?? null
  // Before the courses of a first visit arrive, the languages the index names
  const { courseLanguages } = usePublishedContent()
  const offered = useMemo(
    () =>
      LANGUAGE_CODES.filter((code) =>
        courses.length > 0 ? courses.some((c) => !c.retired && courseLanguage(c.course) === code) : (courseLanguages?.includes(code) ?? false),
      ),
    [courses, courseLanguages],
  )
  const code = chosen ?? (offered.length === 1 ? offered[0]! : 'zh')
  const study = useMemo<StudyLanguage>(
    () => ({
      code,
      chosen,
      offered,
      set: (next) => updateSettings({ studyLanguage: next }),
      accountNotice,
      clearAccountNotice: () => {
        clearAccountLanguageNotice(storage)
        setAccountNotice(null)
      },
    }),
    [code, chosen, offered, updateSettings, accountNotice, storage],
  )
  return (
    <StudyLanguageContext value={study}>
      <LanguagePackContext value={getLanguagePack(code)}>{children}</LanguagePackContext>
    </StudyLanguageContext>
  )
}
