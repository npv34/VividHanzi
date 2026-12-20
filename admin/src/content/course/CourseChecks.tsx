import { useRef, useState } from 'react'
import { Link } from 'react-router'
import { courseLanguage, type CourseContent, type CourseIssue } from '../../../../src/features/content/course.ts'
import { Button } from '../../../../src/components/ui/Button.tsx'
import { text } from '../../text.ts'
import { ValidationList } from '../ValidationList.tsx'
import type { CourseSelection } from './CourseOutline.tsx'
import type { LessonStatus } from './courseStatus.ts'
import { reviewKey } from './pdfImport/importRecord.ts'
import type { ReviewItem } from './pdfImport/buildLesson.ts'
import { AiPinyinButton } from './AiPinyinButton.tsx'
import { addMissingBases } from './missingBases.ts'
import { pinyinTargets } from './reviewFixes.ts'

const SHOWN = 5
const t = text.course.checks

type Group = { key: string; title: string; issues: CourseIssue[]; selection: CourseSelection; lessonId?: string }

/** The "Kiểm tra" column: errors by where they are, warnings, and the PDF review items still to look at. */
export function CourseChecks({
  course,
  issues,
  warnings,
  statuses,
  grammar,
  notes,
  onMarkSeen,
  onOpenReview,
  onAiPinyin,
  grammarNotes,
  onAttachGrammar,
  onAiGrammar,
  aiGrammarProgress,
  aiBusy,
  currentLessonId,
  onPick,
  onAddMissingWords,
}: {
  course: CourseContent
  issues: CourseIssue[]
  warnings: string[]
  statuses: Map<string, LessonStatus>
  grammar: { detail: string; items: ReviewItem[] }[]
  /** The AI's unread remarks from the PDF import: shown apart, folded */
  notes: ReviewItem[]
  onMarkSeen: (items: ReviewItem[]) => void
  onOpenReview: (item: ReviewItem) => void
  /** Asks the AI for the pinyin of these review items, saving batch by batch; reports the places fixed so far */
  onAiPinyin: (items: ReviewItem[], onProgress: (done: number) => void) => Promise<void>
  /** Grammar notes that exist, to attach to the lessons of a point the AI found */
  grammarNotes: { slug: string; title: string }[]
  onAttachGrammar: (slug: string, items: ReviewItem[]) => void
  /** Has the AI write a draft note for each point; the page runs it, so it goes on when the section goes */
  onAiGrammar: (points: { detail: string; items: ReviewItem[] }[]) => void
  /** Progress text while the AI writes notes, else null */
  aiGrammarProgress: string | null
  /** Any AI run of the page is going: one at a time, their saves would collide */
  aiBusy: boolean
  currentLessonId?: string
  onPick: (selection: CourseSelection) => void
  /** Adds to each Korean lesson's vocab the base words its sentences and dialogue point at but it lacks */
  onAddMissingWords?: () => void
}) {
  const missingWords = addMissingBases(course).added
  const [all, setAll] = useState(false)
  const [allGrammar, setAllGrammar] = useState(false)
  const [picked, setPicked] = useState<Record<string, string>>({})
  // Ticking an item unmounts its checkbox: hand the focus to a neighbour so a keyboard user keeps their place
  const focusKey = useRef<string | null>(null)
  const [, rerender] = useState(0)
  const name = (vi: string) => vi || text.course.untitled
  const known = new Set([...course.chapters.map((c) => c.id), ...course.chapters.flatMap((c) => c.lessons.map((l) => l.id))])
  // An error pointing at something no longer in the course still counts, so it goes with the course's own
  const placed = (i: CourseIssue) => (i.lessonId ? known.has(i.lessonId) : i.chapterId ? known.has(i.chapterId) : false)
  const groups: Group[] = [{ key: 'course', title: t.courseGroup, issues: issues.filter((i) => !placed(i)), selection: { type: 'course' } }]
  const labels = new Map<string, string>()
  course.chapters.forEach((chapter, ci) => {
    groups.push({
      key: chapter.id,
      title: t.chapterGroup(ci + 1, name(chapter.title.vi)),
      issues: issues.filter((i) => i.chapterId === chapter.id && !i.lessonId),
      selection: { type: 'chapter', id: chapter.id },
    })
    chapter.lessons.forEach((l, li) => {
      const title = text.course.lessonItem(li + 1, name(l.title.vi))
      labels.set(l.id, title)
      groups.push({
        key: l.id,
        title,
        issues: issues.filter((i) => i.lessonId === l.id),
        selection: { type: 'lesson', id: l.id },
        lessonId: l.id,
      })
    })
  })
  const withErrors = groups.filter((g) => g.issues.length > 0)
  const open = withErrors.filter((g) => g.lessonId !== undefined && g.lessonId === currentLessonId)
  withErrors.splice(0, withErrors.length, ...open, ...withErrors.filter((g) => !open.includes(g)))

  const lessonIds = course.chapters.flatMap((c) => c.lessons.map((l) => l.id))
  const ordered = currentLessonId ? [currentLessonId, ...lessonIds.filter((id) => id !== currentLessonId)] : lessonIds
  const items = ordered.flatMap((id) => (statuses.get(id)?.reviews ?? []).map((item) => ({ item, lessonId: id })))
  const pinyinItems = items.map((s) => s.item).filter((item) => item.kind === 'uncertain_pinyin')
  const pinyinCount = pinyinTargets(course, pinyinItems).asks.length
  const shown = all ? items : items.slice(0, SHOWN)
  const shownLessons = [...new Set(shown.map((s) => s.lessonId))]
  const shownGrammar = allGrammar ? grammar : grammar.slice(0, SHOWN)

  return (
    <>
      {issues.length === 0 ? (
        <ValidationList errors={[]} warnings={[]} />
      ) : (
        <div className="flex flex-col gap-3">
          <h3 className="font-medium text-danger">{t.errorsTitle(issues.length)}</h3>
          {onAddMissingWords && missingWords > 0 && (
            <div className="flex flex-col gap-1">
              <Button variant="secondary" disabled={aiBusy} onClick={onAddMissingWords}>
                {t.addMissingWords(missingWords)}
              </Button>
              <p className="text-sm text-ink-muted">{t.addMissingWordsHint}</p>
            </div>
          )}
          {withErrors.map((group) => (
            <div key={group.key}>
              <h4 className="text-sm font-medium text-ink-muted">{group.title}</h4>
              <ValidationList
                errors={group.issues.map((i) => i.message)}
                warnings={[]}
                hideHeading
                onPick={() => onPick(group.selection)}
              />
            </div>
          ))}
        </div>
      )}
      {warnings.length > 0 && <ValidationList errors={[]} warnings={warnings} />}
      {/* Outside the block below: marking the last item seen must not unmount it mid-run */}
      {courseLanguage(course) === 'zh' && <AiPinyinButton n={pinyinCount} disabled={aiBusy} run={(onProgress) => onAiPinyin(pinyinItems, onProgress)} />}
      {items.length > 0 && (
        <div>
          <h3 className="font-medium text-status-review-ink">{t.reviewTitle(items.length)}</h3>
          {shownLessons.map((lessonId) => (
            <div key={lessonId} className="mt-2">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-sm font-medium text-ink-muted">{labels.get(lessonId)}</h4>
                <button
                  type="button"
                  aria-label={t.lessonSeenLabel(labels.get(lessonId) ?? '')}
                  onClick={() => onMarkSeen(statuses.get(lessonId)?.reviews ?? [])}
                  className="shrink-0 text-sm text-accent-strong hover:underline"
                >
                  {t.lessonSeen}
                </button>
              </div>
              <ul className="flex flex-col gap-1">
                {shown
                  .filter((s) => s.lessonId === lessonId)
                  .map(({ item }) => (
                    <li key={reviewKey(item)}>
                      <div className="flex items-start gap-2">
                        <input
                          type="checkbox"
                          aria-label={t.reviewKind[item.kind](item.detail)}
                          checked={false}
                          ref={(el) => {
                            if (el && focusKey.current === reviewKey(item)) {
                              focusKey.current = null
                              el.focus()
                            }
                          }}
                          onChange={() => {
                            const at = shown.findIndex((s) => s.item === item)
                            const next = shown[at + 1] ?? shown[at - 1]
                            focusKey.current = next ? reviewKey(next.item) : null
                            rerender((n) => n + 1)
                            onMarkSeen([item])
                          }}
                          className="mt-1"
                        />
                        {/* Opens the lesson at the word or sentence the item is about */}
                        <button type="button" onClick={() => onOpenReview(item)} className="min-w-0 text-left hover:underline">
                          {t.reviewKind[item.kind](item.detail)}
                        </button>
                      </div>
                    </li>
                  ))}
              </ul>
            </div>
          ))}
          {!all && items.length > SHOWN && (
            <Button variant="secondary" onClick={() => setAll(true)}>
              {t.showAll(items.length)}
            </Button>
          )}
        </div>
      )}
      {notes.length > 0 && (
        <details>
          <summary className="cursor-pointer font-medium text-ink">{t.notesTitle(notes.length)}</summary>
          <p className="text-sm text-ink-muted">{t.notesHint}</p>
          <Button variant="secondary" onClick={() => onMarkSeen(notes)}>
            {t.notesAllRead}
          </Button>
          <ul className="mt-2 flex flex-col gap-2">
            {notes.map((item) => (
              <li key={reviewKey(item)} className="flex items-start gap-2">
                <input type="checkbox" checked={false} aria-label={item.detail} onChange={() => onMarkSeen([item])} className="mt-1" />
                <span>
                  <span className="block text-sm text-ink-muted">{labels.get(item.lessonId)}</span>
                  {item.detail}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
      {aiGrammarProgress !== null && (
        <p role="status" className="text-sm text-ink-muted">
          {aiGrammarProgress}
        </p>
      )}
      {grammar.length > 0 && (
        <div>
          <h3 className="font-medium text-ink">{t.grammarTitle(grammar.length)}</h3>
          <p className="text-sm text-ink-muted">{t.grammarHint}</p>
          <Button variant="secondary" disabled={aiBusy} onClick={() => onAiGrammar(grammar)}>
            {t.aiGrammarAll(grammar.length)}
          </Button>
          <ul className="mt-1 flex flex-col gap-2">
            {shownGrammar.map(({ detail, items: found }) => (
              <li key={detail} className="flex flex-col gap-1">
                <span>
                  {detail} <span className="text-sm text-ink-muted">· {t.grammarLessons(new Set(found.map((r) => r.lessonId)).size)}</span>
                </span>
                <span className="flex gap-3 text-sm">
                  <Link
                    to={`/content/new?kind=grammar&title=${encodeURIComponent(detail)}`}
                    target="_blank"
                    rel="noopener"
                    aria-label={t.grammarCreateLabel(detail)}
                    className="text-accent-strong hover:underline"
                  >
                    {t.grammarCreate}
                  </Link>
                  <button
                    type="button"
                    aria-label={t.grammarSkipLabel(detail)}
                    onClick={() => onMarkSeen(found)}
                    className="text-ink-muted hover:underline"
                  >
                    {t.grammarSkip}
                  </button>
                  <button
                    type="button"
                    aria-label={t.aiGrammarLabel(detail)}
                    disabled={aiBusy}
                    onClick={() => onAiGrammar([{ detail, items: found }])}
                    className="text-accent-strong hover:underline disabled:opacity-50"
                  >
                    {t.aiGrammar}
                  </button>
                </span>
                {grammarNotes.length > 0 && (
                  <span className="flex flex-wrap items-center gap-2 text-sm">
                    <select
                      aria-label={t.grammarPickLabel(detail)}
                      value={picked[detail] ?? ''}
                      onChange={(event) => setPicked((p) => ({ ...p, [detail]: event.target.value }))}
                      className="min-w-0 max-w-full rounded-lg border border-line bg-surface px-2 py-1"
                    >
                      <option value="">{t.grammarPick}</option>
                      {grammarNotes.map((note) => (
                        <option key={note.slug} value={note.slug}>
                          {note.title ? `${note.title} (${note.slug})` : note.slug}
                        </option>
                      ))}
                    </select>
                    <Button variant="secondary" disabled={aiBusy || !picked[detail]} onClick={() => onAttachGrammar(picked[detail]!, found)}>
                      {t.grammarAttach(new Set(found.map((r) => r.lessonId)).size)}
                    </Button>
                  </span>
                )}
              </li>
            ))}
          </ul>
          {!allGrammar && grammar.length > SHOWN && (
            <Button variant="secondary" onClick={() => setAllGrammar(true)}>
              {t.showAll(grammar.length)}
            </Button>
          )}
        </div>
      )}
    </>
  )
}
