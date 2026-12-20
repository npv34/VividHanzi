import { useId, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { Button } from '../../../../src/components/ui/Button.tsx'
import { PageHeader } from '../../../../src/components/ui/PageHeader.tsx'
import { emptyCourse } from '../../../../src/features/content/course.ts'
import { isValidSlug } from '../../../../src/features/content/localized.ts'
import { getLanguagePack, LANGUAGE_CODES, type LanguageCode } from '../../../../src/languages/index.ts'
import { useAdminAuth } from '../../auth/adminAuthContext.ts'
import { AdminApiError } from '../../lib/apiError.ts'
import { text } from '../../text.ts'
import { LIST_PATHS } from '../listPaths.ts'
import { createContent } from '../contentApi.ts'

const inputClasses = 'w-full rounded-xl border border-line bg-surface px-3 py-2'

/** `/content/new?kind=course`: picks the slug and creates an empty course draft. */
export function NewCoursePage() {
  const auth = useAdminAuth()
  const navigate = useNavigate()
  const id = useId()
  const [slug, setSlug] = useState('')
  const [language, setLanguage] = useState<LanguageCode>('zh')
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)

  if (auth.status !== 'ready') return null
  const client = auth.client
  const invalid = slug !== '' && !isValidSlug(slug)

  const create = async () => {
    setBusy(true)
    setFailure(null)
    try {
      const row = await createContent(client, 'course', slug, emptyCourse(language), '')
      navigate(`/content/${row.id}`)
    } catch (error) {
      setFailure(error instanceof AdminApiError && error.kind === 'duplicate' ? text.topicSet.slugTaken : text.error)
      setBusy(false)
    }
  }

  return (
    <>
      <PageHeader title={text.newCourse} />
      <form
        className="flex max-w-md flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault()
          void create()
        }}
      >
        <label htmlFor={`${id}-slug`} className="font-medium">
          {text.topicSet.slug}
        </label>
        <input
          id={`${id}-slug`}
          value={slug}
          onChange={(event) => setSlug(event.target.value)}
          aria-invalid={invalid}
          aria-describedby={`${id}-slug-hint`}
          autoComplete="off"
          className={inputClasses}
        />
        <p id={`${id}-slug-hint`} className={`text-sm ${invalid ? 'text-danger' : 'text-ink-muted'}`}>
          {invalid ? text.topicSet.slugInvalid : text.topicSet.slugHint}
        </p>
        <fieldset className="flex flex-col gap-1">
          <legend className="font-medium">{text.courseLanguage}</legend>
          <p className="text-sm text-ink-muted">{text.courseLanguageHint}</p>
          {LANGUAGE_CODES.map((code) => (
            <label key={code} className="flex items-center gap-2">
              <input type="radio" name={`${id}-language`} value={code} checked={language === code} onChange={() => setLanguage(code)} />
              {getLanguagePack(code).name.vi}
            </label>
          ))}
        </fieldset>
        {failure && (
          <p role="alert" className="text-danger">
            {failure}
          </p>
        )}
        <div className="flex items-center gap-3">
          <Button type="submit" variant="primary" disabled={busy || !isValidSlug(slug)}>
            {text.topicSet.create}
          </Button>
          <Link to={LIST_PATHS.course} className="text-accent-strong hover:underline">
            {text.topicSet.back}
          </Link>
        </div>
      </form>
    </>
  )
}
