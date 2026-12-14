import { useEffect, useId, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import type { SupabaseClient } from '@supabase/supabase-js'
import { MoreMenu } from '../../components/MoreMenu.tsx'
import { Button } from '../../../../src/components/ui/Button.tsx'
import { PageHeader } from '../../../../src/components/ui/PageHeader.tsx'
import {
  emptyReading,
  parseReadingContent,
  validateReading,
  type ReadingContent,
  type ReadingContentWord,
} from '../../../../src/features/content/reading.ts'
import { isValidSlug } from '../../../../src/features/content/localized.ts'
import { useAdminAuth } from '../../auth/adminAuthContext.ts'
import { AiFillButton } from '../../ai/AiFillButton.tsx'
import { applyReadingFill, readingBlanks } from '../../ai/aiFill.ts'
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
import { Tabs } from '../../components/Tabs.tsx'
import { ReadingGeneralFields } from './ReadingGeneralFields.tsx'
import { parsePosition, parseTags } from './readingFields.ts'
import { ReadingPreview } from './ReadingPreview.tsx'
import { ReadingImport } from './ReadingImport.tsx'
import { ReadingParagraphs } from './ReadingParagraphs.tsx'
import { ReadingQuestions } from './ReadingQuestions.tsx'
import { ReadingTextInput } from './ReadingTextInput.tsx'
import { ReadingVocabulary } from './ReadingVocabulary.tsx'
import { SentenceEditor } from './SentenceEditor.tsx'
import { useAnnotate } from './pinyinEngine.ts'

const inputClasses = 'w-full rounded-xl border border-line bg-surface px-3 py-2'

/** `/content/new?kind=reading`: picks the slug (the reading's id) and creates an empty reading draft. */
export function NewReadingPage() {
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
      const row = await createContent(client, 'reading', slug, emptyReading(), '')
      navigate(`/content/${row.id}`)
    } catch (error) {
      setFailure(error instanceof AdminApiError && error.kind === 'duplicate' ? text.topicSet.slugTaken : text.error)
      setBusy(false)
    }
  }

  return (
    <>
      <PageHeader title={text.reading.newTitle} />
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
          <Link to={LIST_PATHS.reading} className="text-accent-strong hover:underline">
            {text.topicSet.back}
          </Link>
        </div>
      </form>
    </>
  )
}

type Loaded = { state: 'loading' } | { state: 'error' } | { state: 'missing' } | { state: 'ready'; row: ContentRow; neverPublished: boolean }

/** `/content/:id` for a reading: loads the row and opens the editor. */
export function ReadingEditorPage() {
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
      if (loaded.row.kind !== 'reading') return <p className="text-ink-muted">{text.topicSet.unsupportedKind}</p>
      // Never open a malformed draft as an empty reading: saving would overwrite it
      if (parseReadingContent(loaded.row.draft) === null) {
        return (
          <p role="alert" className="text-danger">
            {text.reading.unreadableDraft}
          </p>
        )
      }
      // A new key on every load: reloading drops the unsaved changes
      return (
        <ReadingEditor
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

type ReadingEditorProps = {
  client: SupabaseClient
  initialRow: ContentRow
  /** Admins get a link to the review page. */
  canReview: boolean
  canDelete: boolean
  /** False for a teacher who is not the author: the server refuses their saves. */
  canEdit: boolean
  onReload: () => void
}

const titleText = (content: ReadingContent) => content.title.words.map((word) => word.text).join('')

function ReadingEditor({ client, initialRow, canReview, canDelete, canEdit, onReload }: ReadingEditorProps) {
  const navigate = useNavigate()
  const [deleting, setDeleting] = useState(false)
  // `row.updatedAt` is passed back to the server exactly as it came
  const [row, setRow] = useState(initialRow)
  const [initial] = useState(() => parseReadingContent(initialRow.draft) ?? emptyReading())
  const [fields, setFields] = useState<ReadingContent>(initial)
  // Kept as typed; the values are derived from them
  const [tags, setTags] = useState(initial.tags.join(', '))
  const [position, setPosition] = useState(initial.position === undefined ? '' : String(initial.position))
  const [titleZh, setTitleZh] = useState(titleText(initial))
  const [body, setBody] = useState('')
  const [source, setSource] = useState(initialRow.source)
  const [sourceConfirmed, setSourceConfirmed] = useState(initialRow.sourceConfirmed)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<Failure | null>(null)
  const toast = useToast()
  // A new reading has no paragraphs yet: it opens where the text is pasted
  const [tab, setTab] = useState(initial.paragraphs.length === 0 ? 'paragraphs' : 'general')

  const { annotate, failed: engineFailed } = useAnnotate()
  const latest = useRef(fields)
  useEffect(() => {
    latest.current = fields
  })
  // The fill goes onto the content as it is when the reply arrives, so text typed meanwhile survives
  const applyAiFill = (results: { id: string; vi: string }[]) => {
    const { filled } = applyReadingFill(latest.current, results)
    setFields((current) => applyReadingFill(current, results).content)
    return filled
  }

  const sameWord = (a: ReadingContentWord, b: ReadingContentWord) => a.text === b.text && a.pinyin === b.pinyin
  const isInVocabulary = (word: ReadingContentWord) => fields.vocabulary.some((v) => sameWord(v, word))
  const addToVocabulary = (word: ReadingContentWord) =>
    setFields((current) =>
      current.vocabulary.some((v) => sameWord(v, word)) ? current : { ...current, vocabulary: [...current.vocabulary, word] },
    )
  const importReading = (imported: ReadingContent) => {
    setFields(imported)
    setTags(imported.tags.join(', '))
    setPosition(imported.position === undefined ? '' : String(imported.position))
    setTitleZh(titleText(imported))
  }

  const { position: _position, ...rest } = fields
  const parsedPosition = parsePosition(position)
  const content: ReadingContent = {
    ...rest,
    tags: parseTags(tags),
    ...(parsedPosition !== undefined && { position: parsedPosition }),
  }
  const { errors, warnings } = validateReading(content)
  const canSubmit = !busy && errors.length === 0 && sourceConfirmed && source.trim() !== ''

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
      <Link to={LIST_PATHS.reading} className="text-accent-strong hover:underline">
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
      <AiFillButton kind="reading" blanks={readingBlanks(fields)} onResults={applyAiFill} />
      <SourceFields source={source} confirmed={sourceConfirmed} onSourceChange={setSource} onConfirmedChange={setSourceConfirmed} />
    </>
  )

  const { tabs: label } = text.reading
  const tabItems = [
    {
      id: 'general',
      label: label.general,
      panel: (
        <ReadingGeneralFields
          fields={fields}
          tags={tags}
          position={position}
          onFields={setFields}
          onTags={setTags}
          onPosition={setPosition}
        />
      ),
    },
    {
      id: 'paragraphs',
      label: `${label.paragraphs} (${fields.paragraphs.length})`,
      panel: (
        <div className="flex flex-col gap-6">
          <ReadingTextInput
            title={titleZh}
            body={body}
            onTitle={setTitleZh}
            onBody={setBody}
            paragraphCount={fields.paragraphs.length}
            onDraft={(draft) =>
              // The title's translation is general information: only its Chinese words are replaced
              setFields((current) => ({
                ...current,
                title: { ...draft.title, translation: current.title.translation },
                ...(draft.paragraphs && { paragraphs: draft.paragraphs }),
              }))
            }
          />
          {engineFailed && (
            <p role="alert" className="text-danger">
              {text.reading.engineError}
            </p>
          )}
          <SentenceEditor
            label={text.reading.sentence.title}
            sentence={fields.title}
            onChange={(title) => setFields((current) => ({ ...current, title: { ...title, translation: current.title.translation } }))}
            annotate={annotate}
            onAddToVocabulary={addToVocabulary}
            isInVocabulary={isInVocabulary}
            hideTranslation
          />
          <ReadingParagraphs
            paragraphs={fields.paragraphs}
            onChange={(paragraphs) => setFields((current) => ({ ...current, paragraphs }))}
            annotate={annotate}
            onAddToVocabulary={addToVocabulary}
            isInVocabulary={isInVocabulary}
          />
        </div>
      ),
    },
    {
      id: 'vocabulary',
      label: `${label.vocabulary} (${fields.vocabulary.length})`,
      panel: (
        <ReadingVocabulary
          vocabulary={fields.vocabulary}
          onChange={(vocabulary) => setFields((current) => ({ ...current, vocabulary }))}
        />
      ),
    },
    {
      id: 'questions',
      label: `${label.questions} (${fields.questions.length})`,
      panel: (
        <ReadingQuestions
          questions={fields.questions}
          onChange={(questions) => setFields((current) => ({ ...current, questions }))}
          annotate={annotate}
          onAddToVocabulary={addToVocabulary}
          isInVocabulary={isInVocabulary}
        />
      ),
    },
    { id: 'import', label: label.import, panel: <ReadingImport onImport={importReading} /> },
  ]

  return (
    <EditorShell
      locked={!canEdit}
      title={contentTitle(row.kind, content)}
      status={row.status}
      slug={row.slug}
      actions={actions}
      messages={messages}
      check={check}
      preview={<ReadingPreview slug={row.slug} content={content} showChecks={false} />}
    >
      <Tabs label={text.reading.editorTabs} selected={tab} onSelect={setTab} tabs={tabItems} scroll />
      {canDelete && (
        <DeleteContentDialog client={client} row={row} open={deleting} onClose={() => setDeleting(false)} onDeleted={() => navigate(LIST_PATHS.reading)} />
      )}
    </EditorShell>
  )
}
