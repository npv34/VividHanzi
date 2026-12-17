import { useEffect, useId, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import type { SupabaseClient } from '@supabase/supabase-js'
import { MoreMenu } from '../../components/MoreMenu.tsx'
import { Button } from '../../../../src/components/ui/Button.tsx'
import { PageHeader } from '../../../../src/components/ui/PageHeader.tsx'
import { isValidSlug } from '../../../../src/features/content/localized.ts'
import {
  emptyTopicSet,
  parseTopicSetContent,
  validateTopicSet,
  type TopicSetContent,
} from '../../../../src/features/content/topicSet.ts'
import { useDictionary, useLoadItems } from '../../../../src/features/dictionary/dictionaryContext.ts'
import { formatPinyin, getMeanings } from '../../../../src/features/dictionary/dictionary.ts'
import { getStudyItem, type StudyItemId } from '../../../../src/features/dictionary/studyItem.ts'
import { useAdminAuth } from '../../auth/adminAuthContext.ts'
import { AiFillButton } from '../../ai/AiFillButton.tsx'
import { applyTopicSetFill, fillTopicSetEnglish, topicSetBlanks, topicSetEnglishBlanks } from '../../ai/aiFill.ts'
import { AdminApiError } from '../../lib/apiError.ts'
import { text } from '../../text.ts'
import { LIST_PATHS } from '../listPaths.ts'
import { DeleteContentDialog } from '../DeleteContentDialog.tsx'
import { canDeleteDraft, canEditDraft, isNeverPublished } from '../deleteDraft.ts'
import { DeleteDraftMenuItem } from '../DeleteDraftMenuItem.tsx'
import { useToast } from '../../components/toastContext.ts'
import { toFailure, type Failure } from '../contentFailure.ts'
import { contentTitle, createContent, getContent, saveContent, submitContent, type ContentRow } from '../contentApi.ts'
import { ReviewNote } from '../ReviewNote.tsx'
import { SourceFields } from '../SourceFields.tsx'
import { EditorShell } from '../EditorShell.tsx'
import { ValidationList } from '../ValidationList.tsx'
import { TopicSetItems } from './TopicSetItems.tsx'
import { TopicSetPreview } from './TopicSetPreview.tsx'

const inputClasses = 'w-full rounded-xl border border-line bg-surface px-3 py-2'

/** `/content/new`: picks the slug and creates an empty topic set draft. */
export function NewTopicSetPage() {
  const auth = useAdminAuth()
  const navigate = useNavigate()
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
      const row = await createContent(client, 'topic_set', slug, emptyTopicSet(), '')
      navigate(`/content/${row.id}`)
    } catch (error) {
      setFailure(error instanceof AdminApiError && error.kind === 'duplicate' ? text.topicSet.slugTaken : text.error)
      setBusy(false)
    }
  }

  return (
    <>
      <PageHeader title={text.topicSet.newTitle} />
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
          <Link to={LIST_PATHS.topic_set} className="text-accent-strong hover:underline">
            {text.topicSet.back}
          </Link>
        </div>
      </form>
    </>
  )
}

type Loaded = { state: 'loading' } | { state: 'error' } | { state: 'missing' } | { state: 'ready'; row: ContentRow; neverPublished: boolean }

/** `/content/:id`: loads a content row and opens the editor for its kind. */
export function TopicSetEditorPage() {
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
      if (loaded.row.kind !== 'topic_set') return <p className="text-ink-muted">{text.topicSet.unsupportedKind}</p>
      // A new key on every load: reloading drops the unsaved changes
      return (
        <TopicSetEditor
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

type TopicSetEditorProps = {
  client: SupabaseClient
  initialRow: ContentRow
  /** Admins get a link to the review page. */
  canReview: boolean
  canDelete: boolean
  /** False for a teacher who is not the author: the server refuses their saves. */
  canEdit: boolean
  onReload: () => void
}

function TopicSetEditor({ client, initialRow, canReview, canDelete, canEdit, onReload }: TopicSetEditorProps) {
  const id = useId()
  const dictionary = useDictionary()
  const navigate = useNavigate()
  const [deleting, setDeleting] = useState(false)
  // `row.updatedAt` is passed back to the server exactly as it came
  const [row, setRow] = useState(initialRow)
  const [draft, setDraft] = useState<TopicSetContent>(() => parseTopicSetContent(initialRow.draft) ?? emptyTopicSet())
  const [source, setSource] = useState(initialRow.source)
  const [sourceConfirmed, setSourceConfirmed] = useState(initialRow.sourceConfirmed)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<Failure | null>(null)
  const toast = useToast()

  const latest = useRef(draft)
  useEffect(() => {
    latest.current = draft
  })
  // The fill goes onto the content as it is when the reply arrives, so text typed meanwhile survives
  const applyAiFill = (results: { id: string; vi: string }[]) => {
    const { filled } = applyTopicSetFill(latest.current, results)
    setDraft((current) => applyTopicSetFill(current, results).content)
    return filled
  }
  const englishOf = (itemId: StudyItemId) => {
    const item = getStudyItem(dictionary, itemId)
    return item && getMeanings(item.entry.meanings, 'en')[0]
  }
  const english = topicSetEnglishBlanks(draft, englishOf)
  const fillEnglish = () => {
    const { filled } = fillTopicSetEnglish(latest.current, englishOf)
    setDraft((current) => fillTopicSetEnglish(current, englishOf).content)
    return filled
  }
  const blanks = topicSetBlanks(draft, (itemId) => {
    const item = getStudyItem(dictionary, itemId)
    return item && { zh: item.entry.hanzi, pinyin: formatPinyin(item.entry) }
  })

  const entries = useLoadItems(draft.itemIds)
  const { errors, warnings } = validateTopicSet(draft, (itemId) => getStudyItem(dictionary, itemId) !== undefined)
  const canSubmit = !busy && errors.length === 0 && sourceConfirmed && source.trim() !== ''

  const run = async (submit: boolean) => {
    setBusy(true)
    setFailure(null)
    try {
      let next = await saveContent(client, row, draft, source, sourceConfirmed)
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

  const field = (key: 'name' | 'description', language: 'vi' | 'en', value: string) => {
    const next = { ...draft[key], [language]: value }
    if (language === 'en' && value === '') delete next.en
    setDraft({ ...draft, [key]: next })
  }

  const textField = (key: 'name' | 'description', language: 'vi' | 'en', label: string) => (
    <div className="flex flex-col gap-1">
      <label htmlFor={`${id}-${key}-${language}`} className="font-medium">
        {label}
      </label>
      {key === 'name' ? (
        <input
          id={`${id}-${key}-${language}`}
          value={draft[key][language] ?? ''}
          onChange={(event) => field(key, language, event.target.value)}
          className={inputClasses}
        />
      ) : (
        <textarea
          id={`${id}-${key}-${language}`}
          value={draft[key][language] ?? ''}
          onChange={(event) => field(key, language, event.target.value)}
          rows={2}
          className={inputClasses}
        />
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
      <Link to={LIST_PATHS.topic_set} className="text-accent-strong hover:underline">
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
      <ReviewNote row={row} />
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
      {/* Until the entries are in, a word is not missing yet: no false "not in the dictionary" errors */}
      {entries === 'loading' ? (
        <p role="status" className="text-ink-muted">
          {text.topicSet.loadingEntries}
        </p>
      ) : (
        <ValidationList errors={errors} warnings={warnings} />
      )}
      {entries === 'error' && (
        <p role="alert" className="text-danger">
          {text.topicSet.entriesUnavailable}
        </p>
      )}
      <AiFillButton kind="topic_set" blanks={blanks} onResults={applyAiFill} local={{ count: english.length, fill: fillEnglish }} />
      <SourceFields source={source} confirmed={sourceConfirmed} onSourceChange={setSource} onConfirmedChange={setSourceConfirmed} />
    </>
  )

  return (
    <EditorShell
      locked={!canEdit}
      title={contentTitle(row.kind, draft)}
      status={row.status}
      slug={row.slug}
      actions={actions}
      messages={messages}
      check={check}
      preview={<TopicSetPreview slug={row.slug} content={draft} showChecks={false} />}
    >
      <div className="grid gap-4 rounded-xl border border-line bg-surface p-4 sm:grid-cols-2">
        {textField('name', 'vi', text.topicSet.nameVi)}
        {textField('name', 'en', text.topicSet.nameEn)}
        {textField('description', 'vi', text.topicSet.descriptionVi)}
        {textField('description', 'en', text.topicSet.descriptionEn)}
        <div className="flex flex-col gap-1">
          <label htmlFor={`${id}-icon`} className="font-medium">
            {text.topicSet.icon}
          </label>
          <input
            id={`${id}-icon`}
            value={draft.icon}
            onChange={(event) => setDraft({ ...draft, icon: lastCharacter(event.target.value) })}
            aria-describedby={`${id}-icon-hint`}
            className={`${inputClasses} w-20 text-center text-xl`}
          />
          <p id={`${id}-icon-hint`} className="text-sm text-ink-muted">
            {text.topicSet.iconHint}
          </p>
        </div>
      </div>
      <TopicSetItems content={draft} onChange={setDraft} />
      {canDelete && (
        <DeleteContentDialog client={client} row={row} open={deleting} onClose={() => setDeleting(false)} onDeleted={() => navigate(LIST_PATHS.topic_set)} />
      )}
    </EditorShell>
  )
}

const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' })

/** The icon is one character (an emoji may be several code points): keep the last one typed. */
function lastCharacter(value: string): string {
  let last = ''
  for (const { segment } of segmenter.segment(value)) last = segment
  return last.trim()
}
