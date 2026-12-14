import { useEffect, useId, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import type { SupabaseClient } from '@supabase/supabase-js'
import { MoreMenu } from '../../components/MoreMenu.tsx'
import { Button } from '../../../../src/components/ui/Button.tsx'
import { PageHeader } from '../../../../src/components/ui/PageHeader.tsx'
import {
  emptyGrammar,
  parseGrammarContent,
  validateGrammar,
  type GrammarContent,
} from '../../../../src/features/content/grammar.ts'
import { isValidSlug } from '../../../../src/features/content/localized.ts'
import { useAdminAuth } from '../../auth/adminAuthContext.ts'
import { AdminApiError } from '../../lib/apiError.ts'
import { text } from '../../text.ts'
import { LIST_PATHS } from '../listPaths.ts'
import { DeleteContentDialog } from '../DeleteContentDialog.tsx'
import { canDeleteDraft, canEditDraft, isNeverPublished } from '../deleteDraft.ts'
import { DeleteDraftMenuItem } from '../DeleteDraftMenuItem.tsx'
import { useToast } from '../../components/toastContext.ts'
import { toFailure, type Failure } from '../contentFailure.ts'
import { contentTitle, createContent, getContent, saveContent, submitContent, type ContentRow } from '../contentApi.ts'
import { SourceFields } from '../SourceFields.tsx'
import { EditorShell } from '../EditorShell.tsx'
import { ValidationList } from '../ValidationList.tsx'
import { AiFillButton } from '../../ai/AiFillButton.tsx'
import { applyGrammarFill, grammarBlanks } from '../../ai/aiFill.ts'
import { GrammarExamples, type KeyedExample } from './GrammarExamples.tsx'
import { GrammarPreview } from './GrammarPreview.tsx'

const inputClasses = 'w-full rounded-xl border border-line bg-surface px-3 py-2'

/** `/content/new?kind=grammar`: picks the slug (the note's id) and creates an empty grammar draft. */
export function NewGrammarPage() {
  const auth = useAdminAuth()
  const navigate = useNavigate()
  // From a course's "Ngữ pháp chưa có ghi chú": the point the AI named becomes the title
  const [params] = useSearchParams()
  const title = params.get('title')?.trim() ?? ''
  const id = useId()
  const [slug, setSlug] = useState('')
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)

  if (auth.status !== 'ready') return null
  const client = auth.client
  const invalid = slug !== '' && !isValidSlug(slug)

  const create = async () => {
    setBusy(true)
    setFailure(null)
    try {
      const row = await createContent(client, 'grammar', slug, { ...emptyGrammar(), title: { vi: title } }, '')
      navigate(`/content/${row.id}`)
    } catch (error) {
      setFailure(error instanceof AdminApiError && error.kind === 'duplicate' ? text.topicSet.slugTaken : text.error)
      setBusy(false)
    }
  }

  return (
    <>
      <PageHeader title={text.grammar.newTitle} />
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
        {failure && (
          <p role="alert" className="text-danger">
            {failure}
          </p>
        )}
        <div className="flex items-center gap-3">
          <Button type="submit" variant="primary" disabled={busy || !isValidSlug(slug)}>
            {text.topicSet.create}
          </Button>
          <Link to={LIST_PATHS.grammar} className="text-accent-strong hover:underline">
            {text.topicSet.back}
          </Link>
        </div>
      </form>
    </>
  )
}

type Loaded = { state: 'loading' } | { state: 'error' } | { state: 'missing' } | { state: 'ready'; row: ContentRow; neverPublished: boolean }

/** `/content/:id` for a grammar note: loads the row and opens the editor. */
export function GrammarEditorPage() {
  const auth = useAdminAuth()
  const { id = '' } = useParams()
  const [loaded, setLoaded] = useState<Loaded>({ state: 'loading' })
  const [loadCount, setLoadCount] = useState(0)
  const client = auth.status === 'ready' ? auth.client : null

  useEffect(() => {
    if (!client) return
    let cancelled = false
    getContent(client, id).then(
      (result) =>
        !cancelled &&
        setLoaded(
          result
            ? { state: 'ready', row: result.row, neverPublished: isNeverPublished(result) }
            : { state: 'missing' },
        ),
      () => !cancelled && setLoaded({ state: 'error' }),
    )
    return () => {
      cancelled = true
    }
  }, [client, id, loadCount])

  if (!client) return null
  // Loading first: the stale row is never shown while the new one comes
  const reload = () => {
    setLoaded({ state: 'loading' })
    setLoadCount((n) => n + 1)
  }

  switch (loaded.state) {
    case 'loading':
      return (
        <p role="status" className="text-ink-muted">
          {text.loading}
        </p>
      )
    case 'error':
      return (
        <div className="flex items-center gap-3">
          <p role="alert" className="text-danger">
            {text.topicSet.loadError}
          </p>
          <Button onClick={reload}>{text.retry}</Button>
        </div>
      )
    case 'missing':
      return <p className="text-ink-muted">{text.topicSet.notFound}</p>
    case 'ready':
      if (loaded.row.kind !== 'grammar') return <p className="text-ink-muted">{text.topicSet.unsupportedKind}</p>
      // Never open a malformed draft as an empty note: saving would overwrite it
      if (parseGrammarContent(loaded.row.draft) === null) {
        return (
          <p role="alert" className="text-danger">
            {text.grammar.unreadableDraft}
          </p>
        )
      }
      // A new key on every load: reloading drops the unsaved changes
      return (
        <GrammarEditor
          key={`${loadCount}-${loaded.row.updatedAt}`}
          client={client}
          initialRow={loaded.row}
          canReview={auth.status === 'ready' && auth.role === 'admin'}
          canDelete={canDeleteDraft(loaded.neverPublished, auth, loaded.row.authorId)}
          canEdit={canEditDraft(auth, loaded.row.authorId)}
          onReload={reload}
        />
      )
  }
}

let exampleKeyCount = 0
/** Keys for the examples' list items: unique for the page's lifetime, unlike indexes. */
const newExampleKey = () => `example-${++exampleKeyCount}`

/** Related words, typed as one comma-separated field (ASCII or full-width commas). */
const parseWords = (value: string) =>
  value
    .split(/[,，]/)
    .map((word) => word.trim())
    .filter((word) => word !== '')

/**
 * The reference link from its two fields: none when both are empty. Unfinished
 * links are still returned, so that saving a draft keeps them; validateGrammar
 * reports them.
 */
function readReference(title: string, url: string): GrammarContent['reference'] {
  const t = title.trim()
  const u = url.trim()
  return t === '' && u === '' ? null : { title: t, url: u }
}

type GrammarEditorProps = {
  client: SupabaseClient
  initialRow: ContentRow
  /** Admins get a link to the review page. */
  canReview: boolean
  canDelete: boolean
  /** False for a teacher who is not the author: the server refuses their saves. */
  canEdit: boolean
  onReload: () => void
}

function GrammarEditor({ client, initialRow, canReview, canDelete, canEdit, onReload }: GrammarEditorProps) {
  const id = useId()
  const navigate = useNavigate()
  const [deleting, setDeleting] = useState(false)
  // `row.updatedAt` is passed back to the server exactly as it came
  const [row, setRow] = useState(initialRow)
  const [initial] = useState(() => parseGrammarContent(initialRow.draft) ?? emptyGrammar())
  const [fields, setFields] = useState<GrammarContent>(initial)
  const [examples, setExamples] = useState<KeyedExample[]>(() =>
    initial.examples.map((example) => ({ key: newExampleKey(), example })),
  )
  // Kept as typed (commas, spaces); the list is derived from it
  const [alsoShownOn, setAlsoShownOn] = useState(() => initial.alsoShownOn.join(', '))
  const [referenceTitle, setReferenceTitle] = useState(initial.reference?.title ?? '')
  const [referenceUrl, setReferenceUrl] = useState(initial.reference?.url ?? '')
  const [source, setSource] = useState(initialRow.source)
  const [sourceConfirmed, setSourceConfirmed] = useState(initialRow.sourceConfirmed)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<Failure | null>(null)
  const toast = useToast()
  const latest = useRef({ fields, examples })
  useEffect(() => {
    latest.current = { fields, examples }
  })
  // Applied to the content as it is when the reply arrives, so text typed meanwhile survives
  const applyAiFill = (results: { id: string; vi: string }[]) => {
    const { filled } = applyGrammarFill(latest.current, results)
    setFields((current) => applyGrammarFill({ fields: current, examples: [] }, results).state.fields)
    setExamples((current) => applyGrammarFill({ fields: emptyGrammar(), examples: current }, results).state.examples)
    return filled
  }

  const reference = readReference(referenceTitle, referenceUrl)
  const content: GrammarContent = {
    ...fields,
    alsoShownOn: parseWords(alsoShownOn),
    examples: examples.map(({ example }) => example),
    reference,
  }
  const { errors, warnings } = validateGrammar(content)
  const canSubmit =
    !busy && errors.length === 0 && sourceConfirmed && source.trim() !== ''

  const run = async (submit: boolean) => {
    setBusy(true)
    setFailure(null)
    try {
      let next = await saveContent(client, row, content, source, sourceConfirmed)
      setRow(next)
      if (submit) {
        next = await submitContent(client, next)
        setRow(next)
      }
      toast.success(submit ? text.topicSet.submitted : text.topicSet.saved)
    } catch (error) {
      const failed = toFailure(error)
      if (failed.kind === 'conflict') setFailure(failed)
      else toast.error(failed.message)
    } finally {
      setBusy(false)
    }
  }

  const setLocalized = (key: 'title' | 'explanation', language: 'vi' | 'en', value: string) => {
    const next = { ...fields[key], [language]: value }
    if (language === 'en' && value === '') delete next.en
    setFields({ ...fields, [key]: next })
  }

  const input = (key: string, label: string, value: string, onValue: (value: string) => void, multiline = false) => (
    <div className="flex flex-col gap-1">
      <label htmlFor={`${id}-${key}`} className="font-medium">
        {label}
      </label>
      {multiline ? (
        <textarea
          id={`${id}-${key}`}
          value={value}
          onChange={(event) => onValue(event.target.value)}
          rows={4}
          className={inputClasses}
        />
      ) : (
        <input id={`${id}-${key}`} value={value} onChange={(event) => onValue(event.target.value)} className={inputClasses} />
      )}
    </div>
  )

  const actions = (
    <>
      <Button variant="secondary" disabled={!canEdit || busy} onClick={() => void run(false)}>
        {text.topicSet.save}
      </Button>
      <Button variant="primary" disabled={!canEdit || !canSubmit} onClick={() => void run(true)}>
        {text.topicSet.submit}
      </Button>
      {canReview && (
        <Link to={`/content/${row.id}/review`} className="font-medium text-accent-strong hover:underline">
          {text.topicSet.review}
        </Link>
      )}
      <Link to={LIST_PATHS.grammar} className="text-accent-strong hover:underline">
        {text.topicSet.back}
      </Link>
      {canDelete && (
        <MoreMenu label={text.course.more}>
          <DeleteDraftMenuItem onSelect={() => setDeleting(true)} />
        </MoreMenu>
      )}
    </>
  )

  const messages = (
    <>
      {row.status === 'changes_requested' && row.reviewNote && (
        <p className="rounded-xl border border-line bg-surface p-3">{text.topicSet.reviewNote(row.reviewNote)}</p>
      )}
      {failure?.kind === 'conflict' && (
        <div className="flex flex-wrap items-center gap-3">
          <p role="alert" className="text-danger">
            {text.topicSet.conflict}
          </p>
          <Button variant="secondary" onClick={onReload}>
            {text.topicSet.reload}
          </Button>
        </div>
      )}
    </>
  )

  const check = (
    <>
      <ValidationList errors={errors} warnings={warnings} />
      <AiFillButton kind="grammar" blanks={grammarBlanks({ fields, examples })} onResults={applyAiFill} />
      <SourceFields source={source} confirmed={sourceConfirmed} onSourceChange={setSource} onConfirmedChange={setSourceConfirmed} />
    </>
  )

  return (
    <EditorShell
      locked={!canEdit}
      title={contentTitle(row.kind, content)}
      status={row.status}
      slug={row.slug}
      actions={actions}
      messages={messages}
      check={check}
      preview={<GrammarPreview slug={row.slug} content={content} showChecks={false} />}
    >
      <div className="grid gap-4 rounded-xl border border-line bg-surface p-4 sm:grid-cols-2">
    {input('word', text.grammar.word, fields.word, (word) => setFields({ ...fields, word }))}
    {input('pinyin', text.grammar.pinyin, fields.pinyin, (pinyin) => setFields({ ...fields, pinyin }))}
    {input('also', text.grammar.alsoShownOn, alsoShownOn, setAlsoShownOn)}
    {input('pattern', text.grammar.pattern, fields.pattern, (pattern) => setFields({ ...fields, pattern }))}
    {input('title-vi', text.grammar.titleVi, fields.title.vi, (value) => setLocalized('title', 'vi', value))}
    {input('title-en', text.grammar.titleEn, fields.title.en ?? '', (value) => setLocalized('title', 'en', value))}
    {input(
      'explanation-vi',
      text.grammar.explanationVi,
      fields.explanation.vi,
      (value) => setLocalized('explanation', 'vi', value),
      true,
    )}
    {input(
      'explanation-en',
      text.grammar.explanationEn,
      fields.explanation.en ?? '',
      (value) => setLocalized('explanation', 'en', value),
      true,
    )}
    {input('reference-title', text.grammar.referenceTitle, referenceTitle, setReferenceTitle)}
    {input('reference-url', text.grammar.referenceUrl, referenceUrl, setReferenceUrl)}
      </div>
      <GrammarExamples
        examples={examples}
        words={[content.word.trim(), ...content.alsoShownOn]}
        onChange={setExamples}
        newKey={newExampleKey}
      />
      {canDelete && (
        <DeleteContentDialog client={client} row={row} open={deleting} onClose={() => setDeleting(false)} onDeleted={() => navigate(LIST_PATHS.grammar)} />
      )}
    </EditorShell>
  )
}
