import { useEffect, useId, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import type { SupabaseClient } from '@supabase/supabase-js'
import { MoreMenu } from '../../components/MoreMenu.tsx'
import { Button } from '../../../../src/components/ui/Button.tsx'
import { PageHeader } from '../../../../src/components/ui/PageHeader.tsx'
import { emptyCourse, parseCourseContent, type CourseContent } from '../../../../src/features/content/course.ts'
import { useDictionary, useLoadItems } from '../../../../src/features/dictionary/dictionaryContext.ts'
import { getStudyItem } from '../../../../src/features/dictionary/studyItem.ts'
import { isValidSlug } from '../../../../src/features/content/localized.ts'
import { useAdminAuth } from '../../auth/adminAuthContext.ts'
import { AdminApiError } from '../../lib/apiError.ts'
import { text } from '../../text.ts'
import { LIST_PATHS } from '../listPaths.ts'
import { DeleteContentDialog } from '../DeleteContentDialog.tsx'
import { canDeleteDraft, isNeverPublished } from '../deleteDraft.ts'
import { DeleteDraftMenuItem } from '../DeleteDraftMenuItem.tsx'
import { useToast } from '../../components/toastContext.ts'
import { toFailure, type Failure } from '../contentFailure.ts'
import { contentTitle, createContent, getContent, listContent, saveContent, submitContent, type ContentRow } from '../contentApi.ts'
import { grammarPoints } from '../../../../src/data/grammar.ts'
import type { ReviewItem } from './pdfImport/buildLesson.ts'
import { reviewKey } from './pdfImport/importRecord.ts'
import { courseKind } from '../kinds.tsx'
import { SourceFields } from '../SourceFields.tsx'
import { EditorShell } from '../EditorShell.tsx'
import { AiFillButton } from '../../ai/AiFillButton.tsx'
import { AiFillError, aiErrorMessage, callGrammarNote, callPinyin, getAiDailyLimit } from '../../ai/aiApi.ts'
import { labelFor, loadReviews } from '../../ai/grammarReview.ts'
import { estimateCalls, notesToSubmit, planCompletion, type CompletionPlan } from './aiComplete.ts'
import { AiCompleteDialog, type CompletePhase } from './AiCompleteDialog.tsx'
import { completionSteps } from './completionSteps.ts'
import { runCompletion } from './runCompletion.ts'
import { PINYIN_MAX_ITEMS } from '../../../../supabase/functions/ai-fill/reviewFixes.ts'
import { applyPinyin, grammarDraft, grammarNoteRequest, pinyinTargets } from './reviewFixes.ts'
import { applyCourseFill, courseBlanks } from '../../ai/aiFill.ts'
import { PdfImportDialog } from './pdfImport/PdfImportDialog.tsx'
import { RebuildLessonDialog } from './pdfImport/RebuildLessonDialog.tsx'
import { LessonPreview } from './LessonPreview.tsx'
import { LessonEditor } from './LessonEditor.tsx'
import { CourseChecks } from './CourseChecks.tsx'
import { CourseOverview } from './CourseOverview.tsx'
import { aiNotes, courseSummary, lessonStatuses, pendingGrammar } from './courseStatus.ts'
import { useImportReviews } from './pdfImport/useImportReviews.ts'
import { CourseOutline, type CourseSelection } from './CourseOutline.tsx'
import { publishedLessonIds, renameChapter, updateLesson } from './courseEdits.ts'

const inputClasses = 'w-full rounded-xl border border-line bg-surface px-3 py-2'

// A failed create of a note: not an AI error, so the run stops and says so
class RunStopped extends Error {}

/** `/content/new?kind=course`: picks the slug and creates an empty course draft. */
export function NewCoursePage() {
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
      const row = await createContent(client, 'course', slug, emptyCourse(), '')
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

type Loaded =
  | { state: 'loading' }
  | { state: 'error' }
  | { state: 'missing' }
  | { state: 'ready'; row: ContentRow; published: CourseContent | null; neverPublished: boolean }

/** `/content/:id` for a course: loads the row and opens the editor. */
export function CourseEditorPage() {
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
            ? { state: 'ready', row: result.row, published: result.published ? parseCourseContent(result.published.data) : null,
                neverPublished: isNeverPublished(result),
              }
            : { state: 'missing' },
        ),
      () => !cancelled && setLoaded({ state: 'error' }),
    )
    return () => {
      cancelled = true
    }
  }, [client, id, loadCount])

  if (!client) return null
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
      if (loaded.row.kind !== 'course') return <p className="text-ink-muted">{text.topicSet.unsupportedKind}</p>
      // Never open a malformed draft as an empty course: saving would overwrite it
      if (parseCourseContent(loaded.row.draft) === null) {
        return (
          <p role="alert" className="text-danger">
            {text.course.unreadableDraft}
          </p>
        )
      }
      return (
        <CourseEditor
          key={`${loadCount}-${loaded.row.updatedAt}`}
          client={client}
          initialRow={loaded.row}
          published={loaded.published}
          canReview={auth.status === 'ready' && auth.role === 'admin'}
          canDelete={canDeleteDraft(loaded.neverPublished, auth, loaded.row.authorId)}
          onReload={reload}
        />
      )
  }
}

type CourseEditorProps = {
  client: SupabaseClient
  initialRow: ContentRow
  published: CourseContent | null
  canReview: boolean
  canDelete: boolean
  onReload: () => void
}

function CourseEditor({ client, initialRow, published, canReview, canDelete, onReload }: CourseEditorProps) {
  const id = useId()
  const navigate = useNavigate()
  const [deleting, setDeleting] = useState(false)
  const dictionary = useDictionary()
  const [row, setRow] = useState(initialRow)
  const [content, setContent] = useState<CourseContent>(() => parseCourseContent(initialRow.draft) ?? emptyCourse())
  const [chosen, setChosen] = useState<CourseSelection>({ type: 'course' })
  // The word or sentence of the review item last opened from the checks, for its lesson's editor
  const [reviewFocus, setReviewFocus] = useState<{ lessonId: string; text: string; n: number } | null>(null)
  // Lessons opened so far: their editors stay mounted (hidden), so half-typed text survives moving around
  const [visited, setVisited] = useState<string[]>([])
  const setSelection = (next: CourseSelection) => {
    setChosen(next)
    if (next.type === 'lesson') setVisited((ids) => (ids.includes(next.id) ? ids : [...ids, next.id]))
  }
  const [source, setSource] = useState(initialRow.source)
  const [sourceConfirmed, setSourceConfirmed] = useState(initialRow.sourceConfirmed)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<Failure | null>(null)
  const [importing, setImporting] = useState(false)
  // Mounted from the first open on and then kept, so a build goes on while the dialog is closed
  const [importUsed, setImportUsed] = useState(false)
  const toast = useToast()
  const publishedIds = publishedLessonIds(published)
  const { reviews, seen, markSeen, refresh: refreshReviews } = useImportReviews(initialRow.id)
  // Validation needs the dictionary items the draft uses
  const entries = useLoadItems(courseKind.itemIds(content))
  // Until the entries are in, a word is not missing yet: no false "not in the dictionary" errors
  const issues = courseKind.locate(content, (itemId) => entries !== 'ready' || getStudyItem(dictionary, itemId) !== undefined)
  const { warnings } = courseKind.validate(content, () => true)
  const statuses = lessonStatuses(content, issues, reviews, seen)
  const canSubmit = !busy && entries === 'ready' && issues.length === 0 && sourceConfirmed && source.trim() !== ''
  // A chapter or lesson that was deleted falls back to the course info
  const exists = (s: CourseSelection) =>
    s.type === 'course' ||
    (s.type === 'chapter' ? content.chapters.some((c) => c.id === s.id) : content.chapters.some((c) => c.lessons.some((l) => l.id === s.id)))
  const selection: CourseSelection = exists(chosen) ? chosen : { type: 'course' }
  const selected = selection.type === 'lesson' ? content.chapters.flatMap((c) => c.lessons).find((l) => l.id === selection.id) : undefined

  const [building, setBuilding] = useState(false)
  const [rebuilding, setRebuilding] = useState<string | null>(null)
  const latest = useRef(content)
  // Imported lessons are saved one after another inside one render, so they read these instead of state
  const rowRef = useRef(row)
  const sourceRef = useRef(source)
  const sourceConfirmedRef = useRef(sourceConfirmed)
  useEffect(() => {
    latest.current = content
    rowRef.current = row
    sourceRef.current = source
    sourceConfirmedRef.current = sourceConfirmed
  })
  const suggestSource = (suggestion: string) => {
    if (sourceRef.current.trim() !== '') return
    sourceRef.current = suggestion
    setSource(suggestion)
  }
  // Saves a change made by the PDF import or the AI right away, so a reload keeps it
  const saveNow = async (append: (course: CourseContent) => CourseContent) => {
    const previous = latest.current
    const next = append(previous)
    latest.current = next
    setContent(next)
    try {
      const saved = await saveContent(client, rowRef.current, next, sourceRef.current, sourceConfirmedRef.current)
      rowRef.current = saved
      setRow(saved)
      refreshReviews()
    } catch (error) {
      // Roll the lesson back unless something else changed meanwhile
      latest.current = previous
      setContent((c) => (c === next ? previous : c))
      setFailure(toFailure(error))
      throw error
    }
  }
  // Grammar notes to attach from the checks: the built-in ones and the ones teachers wrote. Refetched when the
  // window gets the focus back, so a note just created in another tab shows up
  const [grammarNotes, setGrammarNotes] = useState(() => grammarPoints.map((g) => ({ slug: g.id, title: g.title })))
  useEffect(() => {
    let cancelled = false
    const load = () =>
      listContent(client, { kind: 'grammar' }).then(
        (rows) => {
          if (cancelled) return
          const own = rows.map((r) => ({ slug: r.slug, title: contentTitle('grammar', r.draft) }))
          const slugs = new Set(own.map((n) => n.slug))
          setGrammarNotes([...own, ...grammarPoints.filter((g) => !slugs.has(g.id)).map((g) => ({ slug: g.id, title: g.title }))])
        },
        () => {},
      )
    void load()
    window.addEventListener('focus', load)
    return () => {
      cancelled = true
      window.removeEventListener('focus', load)
    }
  }, [client])
  // Adds the slug to the lessons of the items, saves and hides them; false when the save failed
  const attach = async (slug: string, items: ReviewItem[]) => {
    const lessonIds = new Set(items.map((i) => i.lessonId))
    try {
      await saveNow((course) => ({
        ...course,
        chapters: course.chapters.map((c) => ({
          ...c,
          lessons: c.lessons.map((l) => (lessonIds.has(l.id) && !l.grammar.includes(slug) ? { ...l, grammar: [...l.grammar, slug] } : l)),
        })),
      }))
    } catch {
      return false // saveNow already shows why
    }
    markSeen(items)
    return true
  }
  const attachGrammar = async (slug: string, items: ReviewItem[]) => {
    if (await attach(slug, items)) toast.success(text.course.checks.grammarAttached(slug, new Set(items.map((i) => i.lessonId)).size))
  }

  // The run lives here, not in the checks: hiding the last point unmounts that section
  const [aiGrammarProgress, setAiGrammarProgress] = useState<string | null>(null)
  const writing = aiGrammarProgress !== null
  const [pinyinRunning, setPinyinRunning] = useState(false)
  const [fillRunning, setFillRunning] = useState(false)
  const [complete, setComplete] = useState<{ plan: CompletionPlan; notes: ContentRow[]; estimate: number; pendingReviews: number; limit: number | null; phase: CompletePhase } | null>(null)
  const completing = complete?.phase.state === 'running'
  const stopComplete = useRef<AbortController | null>(null)
  // Leaving the page (in-app navigation) must not leave a hidden run saving and submitting
  useEffect(() => () => stopComplete.current?.abort(), [])
  const aiBusy = writing || pinyinRunning || fillRunning || completing
  const warnOnLeave = writing || completing
  useEffect(() => {
    if (!warnOnLeave) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [warnOnLeave])
  const notesRef = useRef(grammarNotes)
  useEffect(() => {
    notesRef.current = grammarNotes
  })
  const writeNote = async (items: ReviewItem[]) => {
    const reply = await callGrammarNote(client, grammarNoteRequest(latest.current, items))
    const draft = grammarDraft(reply)
    const taken = (slug: string) => grammarPoints.some((g) => g.id === slug) || notesRef.current.some((n) => n.slug === slug)
    for (let n = 1; ; n++) {
      const slug = n === 1 ? reply.slug : `${reply.slug}-${n}`
      if (n > 5) throw new RunStopped(text.error)
      if (taken(slug)) continue
      try {
        await createContent(client, 'grammar', slug, draft, '')
      } catch (error) {
        if (error instanceof AdminApiError && error.kind === 'duplicate') continue
        throw new RunStopped(text.error)
      }
      setGrammarNotes((notes) => [{ slug, title: reply.title }, ...notes.filter((x) => x.slug !== slug)])
      return (await attach(slug, items)) && slug
    }
  }
  // One point at a time; stops on the daily limit, a failed create or a failed save, skips a point on other AI errors
  const writeNotes = async (points: { detail: string; items: ReviewItem[] }[]) => {
    let done = 0
    let message = ''
    setAiGrammarProgress(text.course.checks.aiGrammarWorking(0, points.length))
    for (const { items } of points) {
      try {
        if (!(await writeNote(items))) break // saveNow showed why
        done++
        setAiGrammarProgress(text.course.checks.aiGrammarWorking(done, points.length))
      } catch (error) {
        if (error instanceof RunStopped) {
          message = error.message
          break
        }
        message = aiErrorMessage(error)
        if (error instanceof AiFillError && error.code === 'daily_limit') break
      }
    }
    setAiGrammarProgress(null)
    if (done > 0) toast.success(text.course.checks.aiGrammarDone(done))
    if (message !== '') toast.error(message)
  }

  // Applied to the content as it is when the reply arrives, so text typed meanwhile survives; saved batch by batch
  const applyAiFill = async (results: { id: string; vi: string }[]) => {
    let filled = 0
    await saveNow((course) => {
      const applied = applyCourseFill(course, results)
      filled = applied.filled
      return applied.content
    })
    return filled
  }

  // Batches of at most PINYIN_MAX_ITEMS (the server refuses more); each is saved, then its review items are marked seen.
  // False when a save failed. With `onAiError`, an AI error skips its batch instead of escaping
  const fixPinyin = async (
    items: ReviewItem[],
    onProgress: (done: number) => void,
    opts: { signal?: AbortSignal; onAiError?: (error: unknown) => void } = {},
  ) => {
    const { asks, byItem } = pinyinTargets(latest.current, items)
    const asked = new Map(asks.map((a) => [a.id, a.zh]))
    const finished = new Set<string>()
    for (let i = 0; i < asks.length; i += PINYIN_MAX_ITEMS) {
      if (opts.signal?.aborted) break
      let results
      try {
        results = await callPinyin(client, asks.slice(i, i + PINYIN_MAX_ITEMS))
      } catch (error) {
        if (!opts.onAiError) throw error
        opts.onAiError(error)
        continue
      }
      try {
        await saveNow((course) => {
          const applied = applyPinyin(course, results, asked)
          applied.done.forEach((id) => finished.add(id))
          return applied.course
        })
      } catch {
        return false // saveNow already shows why
      }
      markSeen(items.filter((item) => byItem.get(reviewKey(item))?.every((id) => finished.has(id))))
      onProgress(finished.size)
    }
    return true
  }

  const hanziOf = (itemId: Parameters<typeof getStudyItem>[1]) => getStudyItem(dictionary, itemId)?.entry.hanzi
  const openComplete = async () => {
    try {
      const plan = planCompletion(latest.current, reviews, seen, hanziOf)
      const notes = notesToSubmit(latest.current, await listContent(client, { kind: 'grammar' }))
      const limit = await getAiDailyLimit(client).catch(() => null) // admins only: others see the estimate alone
      const stored = loadReviews()
      const pendingNotes = notes.filter((n) => labelFor(n, stored).state === 'pending').length
      const estimate = estimateCalls(plan, pendingNotes)
      setComplete({ plan, notes, estimate, pendingReviews: pendingNotes + plan.grammarPoints.length, limit, phase: { state: 'confirm' } })
    } catch {
      toast.error(text.error)
    }
  }
  const setPhase = (phase: CompletePhase) => setComplete((c) => c && { ...c, phase })
  const startComplete = async (plan: CompletionPlan, listed: ContentRow[], courseSource: string, noteSource: string) => {
    if (stopComplete.current) return // a second click before the re-render
    const controller = new AbortController()
    stopComplete.current = controller
    setPhase({ state: 'running', step: null, progress: null })
    const steps = completionSteps({
      client, plan, signal: controller.signal, listed: new Set(listed.map((n) => n.id)), hanziOf, saveNow, applyAiFill, fixPinyin, writeNote, courseSource, noteSource,
      course: () => latest.current,
      courseRow: () => rowRef.current,
      onCourseSent: (saved) => {
        rowRef.current = saved
        sourceRef.current = saved.source
        sourceConfirmedRef.current = saved.sourceConfirmed
        setRow(saved)
        setSource(saved.source)
        setSourceConfirmed(saved.sourceConfirmed)
      },
      onProgress: (done, total) => setComplete((c) => c && (c.phase.state === 'running' ? { ...c, phase: { ...c.phase, progress: [done, total] } } : c)),
    })
    const report = await runCompletion(steps, plan, {
      signal: controller.signal,
      onStep: (step) => setPhase({ state: 'running', step, progress: null }),
      missingDialogue: plan.missingDialogue,
    })
    stopComplete.current = null
    setPhase({ state: 'done', report })
  }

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

  const setLocalized = (key: 'title' | 'description', language: 'vi' | 'en', value: string) => {
    const current = content[key]
    const vi = language === 'vi' ? value : current.vi
    const en = language === 'en' ? value : current.en
    setContent({ ...content, [key]: { vi, ...(en && { en }) } })
  }

  const field = (key: string, label: string, value: string, onValue: (value: string) => void) => (
    <div className="flex flex-col gap-1">
      <label htmlFor={`${id}-${key}`} className="font-medium">
        {label}
      </label>
      <input id={`${id}-${key}`} value={value} onChange={(event) => onValue(event.target.value)} className={inputClasses} />
    </div>
  )

  const chapterIndex = selection.type === 'chapter' ? content.chapters.findIndex((c) => c.id === selection.id) : -1
  const chapter = chapterIndex >= 0 ? content.chapters[chapterIndex] : undefined

  const { ready, lessons } = courseSummary(statuses)
  const menuItem = 'px-4 py-2 text-ink hover:bg-paper'
  const actions = (
    <>
      {lessons > 0 && (
        <label className="flex items-center gap-2 text-sm text-ink-muted">
          <progress value={ready} max={lessons} aria-label={text.course.progress(ready, lessons)} />
          {text.course.progress(ready, lessons)}
        </label>
      )}
      {(row.status === 'draft' || row.status === 'changes_requested') && (
        <Button variant="secondary" onClick={() => {
            setImporting(true)
            setImportUsed(true)
          }}>
          {text.pdfImport.open}
        </Button>
      )}
      <Button variant="secondary" disabled={busy || building} onClick={() => void run(false)}>
        {text.topicSet.save}
      </Button>
      <Button variant="secondary" disabled={aiBusy || busy || building} onClick={() => void openComplete()}>
        {text.course.complete.button}
      </Button>
      <Button variant="primary" disabled={!canSubmit || building || rebuilding !== null} onClick={() => void run(true)}>
        {text.topicSet.submit}
      </Button>
      <MoreMenu label={text.course.more}>
        {canReview && (
          <Link role="menuitem" to={`/content/${row.id}/review`} className={menuItem}>
            {text.topicSet.review}
          </Link>
        )}
        <Link role="menuitem" to={LIST_PATHS.course} className={menuItem}>
          {text.topicSet.back}
        </Link>
        {canDelete && !building && (
          <DeleteDraftMenuItem onSelect={() => setDeleting(true)} />
        )}
      </MoreMenu>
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
      {failure?.kind === 'message' && (
        <p role="alert" className="text-danger">
          {failure.message}
        </p>
      )}
    </>
  )

  const check = (
    <>
      <CourseChecks
        course={content}
        issues={issues}
        warnings={warnings}
        statuses={statuses}
        grammar={pendingGrammar(content, reviews, seen)}
        notes={aiNotes(content, reviews, seen)}
        onMarkSeen={markSeen}
        onAiPinyin={async (items, onProgress) => {
          setPinyinRunning(true)
          try {
            await fixPinyin(items, onProgress)
          } finally {
            setPinyinRunning(false)
          }
        }}
        grammarNotes={grammarNotes}
        onAttachGrammar={(slug, items) => void attachGrammar(slug, items)}
        onAiGrammar={(points) => void writeNotes(points)}
        aiGrammarProgress={aiGrammarProgress}
        aiBusy={aiBusy}
        onOpenReview={(item) => {
          setSelection({ type: 'lesson', id: item.lessonId })
          setReviewFocus((f) => ({ lessonId: item.lessonId, text: item.detail, n: (f?.n ?? 0) + 1 }))
        }}
        currentLessonId={selection.type === 'lesson' ? selection.id : undefined}
        onPick={setSelection}
      />
      {entries === 'error' && (
        <p role="alert" className="text-danger">
          {text.topicSet.entriesUnavailable}
        </p>
      )}
      <AiFillButton
        kind="reading"
        blanks={courseBlanks(content, (itemId) => getStudyItem(dictionary, itemId)?.entry.hanzi)}
        onResults={applyAiFill}
        disabled={writing || pinyinRunning}
        onRunningChange={setFillRunning}
      />
      <SourceFields source={source} confirmed={sourceConfirmed} onSourceChange={setSource} onConfirmedChange={setSourceConfirmed} />
    </>
  )

  const infoForm = (
    <div className="grid gap-4 sm:grid-cols-2">
      {field('title-vi', text.course.titleVi, content.title.vi, (v) => setLocalized('title', 'vi', v))}
      {field('title-en', text.course.titleEn, content.title.en ?? '', (v) => setLocalized('title', 'en', v))}
      {field('desc-vi', text.course.descriptionVi, content.description.vi, (v) => setLocalized('description', 'vi', v))}
      {field('desc-en', text.course.descriptionEn, content.description.en ?? '', (v) => setLocalized('description', 'en', v))}
      <div className="flex flex-col gap-1">
        <label htmlFor={`${id}-level`} className="font-medium">
          {text.course.levelLabel}
        </label>
        <select
          id={`${id}-level`}
          value={content.level ?? ''}
          onChange={(event) => setContent({ ...content, level: event.target.value === '' ? null : Number(event.target.value) })}
          className={inputClasses}
        >
          <option value="">{text.course.noLevel}</option>
          {[1, 2, 3, 4, 5, 6].map((level) => (
            <option key={level} value={level}>
              {text.course.level(level)}
            </option>
          ))}
        </select>
      </div>
    </div>
  )

  const preview = selected ? (
    <LessonPreview key={selected.id} lesson={selected} />
  ) : (
    <p className="text-ink-muted">{text.course.previewPickLesson}</p>
  )

  return (
    <EditorShell
      title={contentTitle(row.kind, content)}
      subtitle={text.course.savedAt(new Intl.DateTimeFormat('vi-VN', { hour: '2-digit', minute: '2-digit' }).format(new Date(row.updatedAt)))}
      status={row.status}
      slug={row.slug}
      actions={actions}
      messages={messages}
      outlineLabel={text.course.chapters}
      outline={
        <CourseOutline
          course={content}
          selection={selection}
          publishedIds={publishedIds}
          issues={issues}
          statuses={statuses}
          onChange={setContent}
          onSelect={setSelection}
        />
      }
      check={check}
      preview={preview}
    >
      {canDelete && (
        <DeleteContentDialog client={client} row={row} open={deleting} onClose={() => setDeleting(false)} onDeleted={() => navigate(LIST_PATHS.course)} />
      )}
      {complete && (
        <AiCompleteDialog
          courseTitle={contentTitle(row.kind, content)}
          plan={complete.plan}
          notes={complete.notes}
          estimate={complete.estimate}
          pendingReviews={complete.pendingReviews}
          limit={complete.limit}
          source={source}
          phase={complete.phase}
          onStart={(courseSource, noteSource) => void startComplete(complete.plan, complete.notes, courseSource, noteSource)}
          onStop={() => stopComplete.current?.abort()}
          onClose={() => setComplete(null)}
        />
      )}
      {importUsed && (
        <PdfImportDialog
          client={client}
          contentId={row.id}
          open={importing}
          onClose={() => setImporting(false)}
          onSourceSuggestion={suggestSource}
          onLessonBuilt={saveNow}
          onBuildingChange={(b) => {
            setBuilding(b)
            if (!b) refreshReviews()
          }}
        />
      )}
      {rebuilding && selected?.id === rebuilding && (
        <RebuildLessonDialog
          client={client}
          contentId={row.id}
          lessonId={rebuilding}
          lessonTitle={selected.title.vi}
          open
          onClose={() => setRebuilding(null)}
          onApply={saveNow}
          onReviewsChanged={refreshReviews}
        />
      )}
      {selection.type === 'course' && (
        <CourseOverview
          course={content}
          source={source}
          statuses={statuses}
          infoForm={infoForm}
          onOpenLesson={(lessonId) => setSelection({ type: 'lesson', id: lessonId })}
        />
      )}
      {chapter && (
        <div className="grid gap-4 rounded-xl border border-line bg-surface p-4 sm:grid-cols-2">
          {field(`chapter-vi-${chapter.id}`, text.course.chapterTitleVi(chapterIndex + 1), chapter.title.vi, (v) =>
            setContent((current) => renameChapter(current, chapter.id, 'vi', v)),
          )}
          {field(`chapter-en-${chapter.id}`, text.course.chapterTitleEn(chapterIndex + 1), chapter.title.en ?? '', (v) =>
            setContent((current) => renameChapter(current, chapter.id, 'en', v)),
          )}
        </div>
      )}
      {content.chapters
        .flatMap((c) => c.lessons)
        .filter((lesson) => visited.includes(lesson.id) || lesson.id === selected?.id)
        .map((lesson) => (
          <div key={lesson.id} hidden={lesson.id !== selected?.id}>
            <LessonEditor
              lesson={lesson}
              client={client}
              onRebuild={(row.status === 'draft' || row.status === 'changes_requested') && !building ? () => setRebuilding(lesson.id) : undefined}
              focus={reviewFocus?.lessonId === lesson.id ? reviewFocus : undefined}
              onChange={(update) =>
                setContent((current) => {
                  const found = current.chapters.flatMap((c) => c.lessons).find((l) => l.id === lesson.id)
                  return found ? updateLesson(current, update(found)) : current
                })
              }
            />
          </div>
        ))}
    </EditorShell>
  )
}
