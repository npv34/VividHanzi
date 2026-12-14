import type { SupabaseClient } from '@supabase/supabase-js'
import { useEffect, useId, useState } from 'react'
import { ProgressBar } from '../../../src/components/ui/ProgressBar.tsx'
import { DataTable } from '../../../src/components/ui/DataTable.tsx'
import type { CourseContent } from '../../../src/features/content/course.ts'
import { courseProgress } from '../../../src/features/courses/coursePath.ts'
import { text } from '../text.ts'
import { getClassProgress, loadCourseContents, type ClassCourse, type MemberProgress } from './classesApi.ts'
import { buildProgressRows, daysBetween, type CourseCell, type ProgressRow } from './classProgress.ts'

type Loaded = { members: MemberProgress[]; contents: Map<string, CourseContent> }

const when = (iso: string, now: Date) => (
  <time dateTime={iso} title={new Date(iso).toLocaleString('vi-VN')}>
    {new Date(iso) >= now ? text.classes.justNow : text.classes.ago(daysBetween(iso, now))}
  </time>
)

function cell(c: CourseCell, notStarted: boolean) {
  if ('unpublished' in c) return <span className="text-ink-muted">{text.classes.progressUnpublished}</span>
  if (notStarted) return <span className="text-ink-muted">{text.classes.progressNotStarted}</span>
  return (
    <div className="ml-auto flex w-32 flex-col gap-1">
      <ProgressBar value={c.done} max={c.total} label={text.classes.progressLessons(c.done, c.total)} />
      <span className="text-sm" aria-hidden="true">{text.classes.progressLessons(c.done, c.total)}</span>
    </div>
  )
}

function InsightCell({ text: note, week }: { text: string | null; week: string | null }) {
  const [open, setOpen] = useState(false)
  if (!note) return '—'
  // shortcut: first sentence by punctuation only, abbreviations like "TS." cut early; fine for short notes
  const first = note.match(/^.+?[.!?。！？](?=\s|$)/s)?.[0] ?? note
  return (
    <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="text-left underline-offset-2 hover:underline">
      {open ? note : first}
      {open && week && <span className="block text-sm text-ink-muted">{text.classes.progressInsightWeek(new Date(`${week}T12:00:00`).toLocaleDateString('vi-VN'))}</span>}
    </button>
  )
}

export function ClassProgress({ client, classId, courses }: { client: SupabaseClient; classId: string; courses: ClassCourse[] }) {
  const headingId = useId()
  const [data, setData] = useState<Loaded | 'failed' | null>(null)

  // Stable key: page reloads hand us a new but equal array; refetch only when the course list really changes.
  const coursesKey = courses.map((c) => `${c.slug}:${c.published}`).join('|')

  useEffect(() => {
    if (!coursesKey) return
    let cancelled = false
    // Keep showing the previous data while refetching; only the first load shows "loading".
    Promise.all([getClassProgress(client, classId), loadCourseContents(client, coursesKey.split('|').map((k) => k.split(':')[0]!))]).then(
      ([members, contents]) => !cancelled && setData({ members, contents }),
      () => !cancelled && setData('failed'),
    )
    return () => {
      cancelled = true
    }
  }, [client, classId, coursesKey])

  let body
  if (courses.length === 0) body = <p className="text-ink-muted">{text.classes.progressNoCourses}</p>
  else if (data === 'failed') body = <p role="alert">{text.classes.progressLoadError}</p>
  else if (data === null) body = <p role="status">{text.loading}</p>
  else if (data.members.length === 0) body = <p className="text-ink-muted">{text.classes.progressNoMembers}</p>
  else {
    const now = new Date()
    const rows: ProgressRow[] = buildProgressRows(data.members, courses, data.contents, now)
    const title = (c: ClassCourse) => {
      const content = c.published ? data.contents.get(c.slug) : undefined
      const same = courses.filter((o) => o.title === c.title).length > 1
      const name = same ? `${c.title} · ${c.slug}` : c.title
      return content ? text.classes.progressCourseHeader(name, courseProgress(content, undefined).total) : name
    }
    body = (
      <DataTable
        labelledBy={headingId}
        headers={[text.classes.progressStudent, ...courses.map(title), text.classes.progressLastLesson, text.classes.progressSynced, text.classes.progressInsight]}
        rows={rows.map((r) => [
          <>
            <div>{r.email}</div>
            {r.displayName && <div className="text-sm text-ink-muted">{r.displayName}</div>}
          </>,
          ...r.cells.map((c) => cell(c, r.notStarted)),
          r.lastLessonAt ? (
            <>
              {when(r.lastLessonAt, now)}
              {r.stale && (
                <span role="img" aria-label={text.classes.progressStale} title={text.classes.progressStale}>
                  {' '}⚠
                </span>
              )}
            </>
          ) : (
            '–'
          ),
          r.syncedAt ? when(r.syncedAt, now) : text.classes.progressNeverSynced,
          <InsightCell key="insight" text={r.insightText} week={r.insightWeek} />,
        ])}
      />
    )
  }

  return (
    <section className="mb-6">
      <h2 id={headingId} className="mb-2 text-lg font-semibold">
        {text.classes.progress}
      </h2>
      <p className="mb-2 text-sm text-ink-muted">{text.classes.progressNote}</p>
      {body}
    </section>
  )
}
