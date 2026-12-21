import { courseLanguage } from '../features/content/course.ts'
import { usePublishedCourses } from '../features/courses/usePublishedCourses.ts'
import { getUiLocale, t } from '../i18n/index.ts'
import { getLanguagePack, LANGUAGE_CODES } from './index.ts'
import { useStudyLanguage } from './studyLanguage.ts'

/** Switches the language being studied; shown only when published courses come in more than one. */
export function StudyLanguageSwitch() {
  const { code, set } = useStudyLanguage()
  const { courses } = usePublishedCourses({ anyLanguage: true })
  const offered = LANGUAGE_CODES.filter((c) => courses.some((p) => !p.retired && courseLanguage(p.course) === c))
  // Also when the language studied has no course left (all retired): the way back must stay
  if (offered.length < 2 && offered.includes(code)) return null
  if (!offered.includes(code)) offered.push(code)
  const locale = getUiLocale()
  return (
    <div role="group" aria-label={t('studyLanguage.label')} className="flex gap-1 rounded-xl border border-line bg-surface p-1">
      {offered.map((c) => (
        <button
          key={c}
          type="button"
          aria-pressed={c === code}
          onClick={() => set(c)}
          className={`rounded-lg min-h-11 px-3 py-1.5 text-sm md:min-h-0 font-medium ${c === code ? 'bg-accent-soft text-accent-strong' : 'text-ink-muted hover:text-ink'}`}
        >
          {getLanguagePack(c).name[locale] ?? getLanguagePack(c).name.vi}
        </button>
      ))}
    </div>
  )
}
