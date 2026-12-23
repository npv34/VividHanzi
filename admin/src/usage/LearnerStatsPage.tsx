import type { SupabaseClient } from '@supabase/supabase-js'
import { useEffect, useState } from 'react'
import { PageHeader } from '../../../src/components/ui/PageHeader.tsx'
import { pickLocalized } from '../../../src/features/content/localized.ts'
import { courseLessons } from '../../../src/features/courses/path.ts'
import { useAdminAuth } from '../auth/adminAuthContext.ts'
import { loadCourseContents } from '../classes/classesApi.ts'
import { text } from '../text.ts'
import { getDayStats, getLessonStats, type DayStat, type LessonStat } from './learnerStatsApi.ts'

const DAYS = 30
const T = text.learnerStats

type Stats = { lessons: (LessonStat & { title: string; courseTitle: string })[]; days: DayStat[] }

/** What the learners did in the last 30 days, from the anonymous counts of the learner app: by lesson, and by day. */
export function LearnerStatsPage() {
  const auth = useAdminAuth()
  if (auth.status !== 'ready') return null
  return (
    <>
      <PageHeader title={text.navLearnerStats} description={T.description(DAYS)} />
      <Stats client={auth.client} />
    </>
  )
}

async function loadStats(client: SupabaseClient): Promise<Stats> {
  const [lessons, days] = await Promise.all([getLessonStats(client, DAYS), getDayStats(client, DAYS)])
  // Names instead of ids; a course or lesson removed since keeps its id
  const courses = await loadCourseContents(client, [...new Set(lessons.map((row) => row.course))]).catch(() => new Map())
  return {
    days,
    lessons: lessons.map((row) => {
      const course = courses.get(row.course)
      const part = course && courseLessons(course).find((lesson) => lesson.id === row.lesson)
      return { ...row, courseTitle: course ? pickLocalized(course.title, 'vi') : row.course, title: part ? pickLocalized(part.title, 'vi') : row.lesson }
    }),
  }
}

const percent = (part: number, whole: number) => (whole === 0 ? '—' : `${Math.round((part / whole) * 100)}%`)

function Stats({ client }: { client: SupabaseClient }) {
  const [stats, setStats] = useState<Stats | 'failed'>()
  useEffect(() => {
    let cancelled = false
    loadStats(client).then(
      (loaded) => !cancelled && setStats(loaded),
      () => !cancelled && setStats('failed'),
    )
    return () => {
      cancelled = true
    }
  }, [client])

  if (stats === 'failed') return <p role="alert" className="text-danger">{T.loadError}</p>
  if (stats === undefined) return <p className="text-ink-muted">{text.loading}</p>
  if (stats.lessons.length === 0 && stats.days.length === 0) return <p className="text-ink-muted">{T.empty}</p>

  const practiceKinds = [...new Set(stats.days.flatMap((day) => Object.keys(day.practice)))].sort()
  return (
    <div className="flex flex-col gap-8">
      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">{T.byLesson}</h2>
        <p className="text-sm text-ink-muted">{T.byLessonHint}</p>
        <div className="overflow-x-auto rounded-xl border border-line bg-surface">
          <table className="w-full text-left">
            <thead>
              <tr className="border-b border-line text-sm text-ink-muted">
                {T.lessonColumns.map((header) => (
                  <th key={header} scope="col" className="px-3 py-2 font-medium">
                    {header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {stats.lessons.map((row) => (
                <tr key={`${row.course}/${row.lesson}`}>
                  <td className="px-3 py-2">
                    <span className="block font-medium">{row.title}</span>
                    <span className="block text-sm text-ink-muted">{row.courseTitle}</span>
                  </td>
                  <td className="px-3 py-2 tabular-nums">{row.opens}</td>
                  <td className="px-3 py-2 tabular-nums">{row.finishes}</td>
                  <td className="px-3 py-2 tabular-nums">{percent(row.exits, row.opens)}</td>
                  <td className="px-3 py-2 tabular-nums">{row.avgScore === null ? '—' : `${Math.round(row.avgScore * 100)}%`}</td>
                  <td className="px-3 py-2 tabular-nums">{row.devices}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">{T.byDay}</h2>
        <div className="overflow-x-auto rounded-xl border border-line bg-surface">
          <table className="w-full text-left">
            <thead>
              <tr className="border-b border-line text-sm text-ink-muted">
                <th scope="col" className="px-3 py-2 font-medium">{T.day}</th>
                <th scope="col" className="px-3 py-2 font-medium">{T.devices}</th>
                {practiceKinds.map((kind) => (
                  <th key={kind} scope="col" className="px-3 py-2 font-medium">
                    {T.practiceKinds[kind] ?? kind}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {stats.days.map((day) => (
                <tr key={day.day}>
                  <td className="px-3 py-2 tabular-nums">{new Date(`${day.day}T00:00:00`).toLocaleDateString('vi-VN')}</td>
                  <td className="px-3 py-2 tabular-nums">{day.devices}</td>
                  {practiceKinds.map((kind) => (
                    <td key={kind} className="px-3 py-2 tabular-nums">
                      {day.practice[kind] ?? 0}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  )
}
