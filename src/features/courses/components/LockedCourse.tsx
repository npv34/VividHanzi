import { ButtonLink } from '../../../components/ui/ButtonLink.tsx'
import { t } from '../../../i18n/index.ts'
import { pickLocalized } from '../../content/localized.ts'
import type { CourseContent } from '../../content/course.ts'
import { LockIcon } from '../../../components/ui/icons.tsx'
import { useSettings } from '../../settings/settingsContext.ts'

/** Why a course is locked, and the way to the course that opens it. */
export function LockedCourse({ first }: { first: { slug: string; course: CourseContent } }) {
  const name = pickLocalized(first.course.title, useSettings().settings.meaningLanguage)
  return (
    <div className="flex flex-col items-start gap-3">
      <p className="text-ink-muted">
        <LockIcon />{' '}
        {t('courses.lockedBy', { name })}
      </p>
      {/* relative: above the link stretched over a course card */}
      <ButtonLink variant="secondary" to={`/courses/${first.slug}`} className="relative">
        {t('today.enterCourse', { name })}
      </ButtonLink>
    </div>
  )
}
