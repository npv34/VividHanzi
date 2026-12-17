import { Link, Outlet } from 'react-router'
import { t } from '../../i18n/index.ts'

/** The pages opened from Study: a way back on top. */
export function StudyLayout() {
  return (
    <>
      <Link to="/study" className="mb-2 inline-flex min-h-11 items-center text-accent-strong hover:underline">
        ← {t('nav.study')}
      </Link>
      <Outlet />
    </>
  )
}
