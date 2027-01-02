import { useEffect, useId, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import type { SupabaseClient } from '@supabase/supabase-js'
import { MoreMenu } from '../../components/MoreMenu.tsx'
import { Button } from '../../../../src/components/ui/Button.tsx'
import { courseLanguage, emptyCourse, parseCourseContent, type CourseContent } from '../../../../src/features/content/course.ts'
import { getLanguagePack } from '../../../../src/languages/index.ts'
import { useDictionary, useLoadItems } from '../../../../src/features/dictionary/dictionaryContext.ts'
import { getStudyItem } from '../../../../src/features/dictionary/studyItem.ts'
import { useAdminAuth } from '../../auth/adminAuthContext.ts'
import { text } from '../../text.ts'
import { LIST_PATHS } from '../listPaths.ts'
import { DeleteContentDialog } from '../DeleteContentDialog.tsx'
import { canDeleteDraft, canEditDraft, isNeverPublished } from '../deleteDraft.ts'
import { DeleteDraftMenuItem } from '../DeleteDraftMenuItem.tsx'
import { useToast } from '../../components/toastContext.ts'
import { toFailure, type Failure } from '../contentFailure.ts'
import { contentTitle, getContent, listContent, saveContent, submitContent, type ContentRow } from '../contentApi.ts'
import { grammarPoints } from '../../../../src/data/grammar.ts'
import type { ReviewItem } from './pdfImport/buildLesson.ts'
import { courseKind } from '../kinds.tsx'
import { ReviewNote } from '../ReviewNote.tsx'
import { SourceFields } from '../SourceFields.tsx'
import { EditorShell } from '../EditorShell.tsx'
import { AiFillButton } from '../../ai/AiFillButton.tsx'
import { AiCompleteDialog } from './AiCompleteDialog.tsx'
import { addMissingBases } from './missingBases.ts'
import { courseBlanks } from '../../ai/aiFill.ts'
import { PdfImportDialog } from './pdfImport/PdfImportDialog.tsx'
import { ReviseDialog } from './ReviseDialog.tsx'
import { RebuildLessonDialog } from './pdfImport/RebuildLessonDialog.tsx'
import { LessonPreview } from './LessonPreview.tsx'
import { LessonEditor } from './LessonEditor.tsx'
import { CourseChecks } from './CourseChecks.tsx'
import { CourseOverview } from './CourseOverview.tsx'
import { aiNotes, courseSummary, lessonStatuses, pendingGrammar } from './courseStatus.ts'
import { useImportReviews } from './pdfImport/useImportReviews.ts'
import { requiresOptions, type CourseChoice } from './requiresOptions.ts'
import { useCourseAi } from './useCourseAi.ts'
import { CourseOutline, type CourseSelection } from './CourseOutline.tsx'
import { publishedLessonIds, renameChapter, updateLesson } from './courseEdits.ts'

const inputClasses = 'w-full rounded-xl border border-line bg-surface px-3 py-2'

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
          canEdit={canEditDraft(auth, loaded.row.authorId)}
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
  /** False for a teacher who is not the author: the server refuses their saves. */
  canEdit: boolean
  onReload: () => void
}

function CourseEditor({ client, initialRow, published, canReview, canDelete, canEdit, onReload }: CourseEditorProps) {
  const id = useId()
  const navigate = useNavigate()
  const [deleting, setDeleting] = useState(false)
  const dictionary = useDictionary()
  const [row, setRow] = useState(initialRow)
  const [content, setContent] = useState<CourseContent>(() => parseCourseContent(initialRow.draft) ?? emptyCourse())
  // PDF import, the AI tools and the preview are built for Chinese (Korean gets them in a later step)
  const chinese = courseLanguage(content) === 'zh'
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
  const [revising, setRevising] = useState(false)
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
  // The courses this one may come after; a failed list leaves only the saved choice
  const [otherCourses, setOtherCourses] = useState<CourseChoice[] | 'loading' | 'failed'>('loading')
  useEffect(() => {
    let cancelled = false
    listContent(client, { kind: 'course' }).then(
      (rows) =>
        !cancelled &&
        setOtherCourses(
          rows.map((r) => {
            const parsed = parseCourseContent(r.draft)
            return { slug: r.slug, title: contentTitle('course', r.draft), requires: parsed?.requires, language: parsed ? courseLanguage(parsed) : 'zh' }
          }),
        ),
      () => !cancelled && setOtherCourses('failed'),
    )
    return () => {
      cancelled = true
    }
  }, [client])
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

  const ai = useCourseAi({
    client, latest, rowRef, saveNow, attach, markSeen, refreshReviews, reviews, seen, dictionary, grammarNotes, setGrammarNotes, toast,
    onCourseSent: (saved) => {
      rowRef.current = saved
      sourceRef.current = saved.source
      sourceConfirmedRef.current = saved.sourceConfirmed
      setRow(saved)
      setSource(saved.source)
      setSourceConfirmed(saved.sourceConfirmed)
    },
  })
  const { aiBusy, writing, pinyinRunning, setPinyinRunning, setFillRunning, aiGrammarProgress, writeNotes, applyAiFill, fixPinyin, complete, openComplete, startComplete } = ai

  const fileRef = useRef<HTMLInputElement>(null)
  // Replaces the whole course on the screen only: nothing is saved until the teacher says so
  const loadFile = async (file: File) => {
    let loaded: CourseContent | null = null
    try {
      loaded = parseCourseContent(JSON.parse(await file.text()))
    } catch {
      // Not JSON: same message as JSON that is no course
    }
    if (!loaded || loaded.chapters.length === 0) return toast.error(text.course.fileUnreadable)
    if (courseLanguage(loaded) !== courseLanguage(latest.current)) return toast.error(text.course.fileOtherLanguage)
    // The open lesson editors hold text of the old version
    setSelection({ type: 'course' })
    setVisited([])
    setContent(loaded)
    toast.success(text.course.loadedFile(loaded.chapters.reduce((sum, c) => sum + c.lessons.length, 0)))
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

  const setIntro = (on: boolean) => {
    const { intro: _, ...rest } = content
    setContent(on ? { ...rest, intro: true } : rest)
  }

  const setRequires = (slug: string) => {
    const { requires: _, ...rest } = content
    setContent(slug ? { ...rest, requires: slug } : rest)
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
      {canEdit && (row.status === 'draft' || row.status === 'changes_requested') && (
        <Button variant="secondary" onClick={() => {
            setImporting(true)
            setImportUsed(true)
          }}>
          {text.pdfImport.open}
        </Button>
      )}
      <Button variant="secondary" disabled={!canEdit || busy || building} onClick={() => void run(false)}>
        {text.topicSet.save}
      </Button>
      <Button variant="secondary" disabled={!canEdit || aiBusy || busy || building} onClick={() => void openComplete()}>
        {text.course.complete.button}
      </Button>
      <Button variant="primary" disabled={!canEdit || !canSubmit || building || rebuilding !== null} onClick={() => void run(true)}>
        {text.topicSet.submit}
      </Button>
      <MoreMenu label={text.course.more}>
        {canReview && (
          <Link role="menuitem" to={`/content/${row.id}/review`} className={menuItem}>
            {text.topicSet.review}
          </Link>
        )}
        {canEdit && !building && !aiBusy && (
          <button type="button" role="menuitem" className={`${menuItem} text-left`} onClick={() => fileRef.current?.click()}>
            {text.course.loadFile}
          </button>
        )}
        <Link role="menuitem" to={LIST_PATHS.course} className={menuItem}>
          {text.topicSet.back}
        </Link>
        {canDelete && !building && (
          <DeleteDraftMenuItem onSelect={() => setDeleting(true)} />
        )}
      </MoreMenu>
      <input
        ref={fileRef}
        type="file"
        accept=".json,application/json"
        hidden
        aria-label={text.course.loadFile}
        onChange={(event) => {
          const file = event.target.files?.[0]
          event.target.value = ''
          if (file) void loadFile(file)
        }}
      />
    </>
  )

  const messages = (
    <>
      <ReviewNote row={row} />
      {row.reviewNote && canEdit && (
        <div>
          <Button variant="secondary" disabled={busy || building || aiBusy} onClick={() => setRevising(true)}>
            {text.course.revise.button}
          </Button>
        </div>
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
        onAddMissingWords={() => {
          const { added } = addMissingBases(latest.current)
          // saveNow shows why a save failed
          saveNow((course) => addMissingBases(course).course).then(() => toast.success(text.course.checks.addedMissingWords(added)), () => {})
        }}
        onAiGrammar={(points) => void writeNotes(points)}
        aiGrammarProgress={aiGrammarProgress}
        // Another teacher's draft: every AI action here saves, and the server refuses the save
        aiBusy={!canEdit || aiBusy}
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
        language={courseLanguage(content)}
        blanks={courseBlanks(content, (itemId) => getStudyItem(dictionary, itemId)?.entry.hanzi)}
        onResults={applyAiFill}
        disabled={!canEdit || writing || pinyinRunning}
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
          {text.course.levelLabel(getLanguagePack(courseLanguage(content)).levelName)}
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
              {text.course.level(level, getLanguagePack(courseLanguage(content)).levelName)}
            </option>
          ))}
        </select>
      </div>
      <label className="flex items-center gap-2 font-medium">
        <input type="checkbox" checked={content.intro === true} onChange={(event) => setIntro(event.target.checked)} className="size-5 shrink-0 accent-accent" />
        {text.course.intro}
      </label>
      <div className="flex flex-col gap-1">
        <label htmlFor={`${id}-requires`} className="font-medium">
          {text.course.requires}
        </label>
        <select id={`${id}-requires`} value={content.requires ?? ''} onChange={(event) => setRequires(event.target.value)} aria-describedby={`${id}-requires-hint`} className={inputClasses}>
          <option value="">{text.course.requiresNone}</option>
          {/* A course to finish first is one of the same language */}
          {requiresOptions(row.slug, content.requires, typeof otherCourses === 'string' ? [] : otherCourses.filter((o) => o.language === courseLanguage(content))).map((o) => (
            <option key={o.slug} value={o.slug}>
              {o.title}
            </option>
          ))}
        </select>
        {otherCourses === 'loading' && (
          <p role="status" className="text-sm text-ink-muted">
            {text.course.requiresLoading}
          </p>
        )}
        {otherCourses === 'failed' && (
          <p role="alert" className="text-sm text-danger">
            {text.course.requiresLoadError}
          </p>
        )}
        <p id={`${id}-requires-hint`} className="text-sm text-ink-muted">
          {text.course.requiresHint}
        </p>
      </div>
    </div>
  )

  const preview = !chinese ? (
    <p className="text-ink-muted">{text.course.previewLater}</p>
  ) : selected ? (
    <LessonPreview key={selected.id} lesson={selected} />
  ) : (
    <p className="text-ink-muted">{text.course.previewPickLesson}</p>
  )

  return (
    <EditorShell
      locked={!canEdit}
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
      {revising && row.reviewNote && (
        <ReviseDialog client={client} note={row.reviewNote} course={() => latest.current} saveNow={saveNow} onClose={() => setRevising(false)} />
      )}
      {complete && (
        <AiCompleteDialog
          course={row}
          courseTitle={contentTitle(row.kind, content)}
          plan={complete.plan}
          notes={complete.notes}
          estimate={complete.estimate}
          pendingReviews={complete.pendingReviews}
          limit={complete.limit}
          source={source}
          phase={complete.phase}
          missing={complete.missing}
          choice={complete.choice}
          onChoice={ai.chooseParts}
          onFile={ai.chooseBook}
          onStart={(courseSource, noteSource) => void startComplete(complete.plan, complete.notes, courseSource, noteSource)}
          onStop={ai.stopComplete}
          onClose={ai.closeComplete}
        />
      )}
      {importUsed && (
        <PdfImportDialog
          client={client}
          language={courseLanguage(content)}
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
          language={courseLanguage(content)}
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
              language={courseLanguage(content)}
              client={client}
              published={publishedIds.has(lesson.id)}
              onRebuild={canEdit && (row.status === 'draft' || row.status === 'changes_requested') && !building ? () => setRebuilding(lesson.id) : undefined}
              focus={reviewFocus?.lessonId === lesson.id ? reviewFocus : undefined}
              lessonNow={canEdit ? () => latest.current.chapters.flatMap((c) => c.lessons).find((l) => l.id === lesson.id) : undefined}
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
