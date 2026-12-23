import { Link } from 'react-router'
import type { ReactNode } from 'react'
import { LockIcon } from '../../../components/ui/icons.tsx'
import { t, type MessageKey } from '../../../i18n/index.ts'

export type LessonRowStatus = 'done' | 'current' | 'todo' | 'locked'

const GLYPH: Record<LessonRowStatus, { mark: ReactNode; className: string }> = {
  done: { mark: '✓', className: 'bg-success text-on-accent' },
  current: { mark: '▶', className: 'bg-accent text-on-accent' },
  todo: { mark: '', className: 'border-2 border-line' },
  locked: { mark: <LockIcon className="size-4" />, className: 'bg-line text-ink-muted' },
}
const WORD: Record<LessonRowStatus, MessageKey> = {
  done: 'courses.done',
  current: 'lessonOverview.status.current',
  todo: 'lessonOverview.partTodo',
  locked: 'courses.locked',
}

/** One lesson or part: status mark, name, a line under it, and its count on the right. A link when `to` is set. */
export function LessonRow({ status, title, sub, count, score, to }: { status: LessonRowStatus; title: string; sub?: string; count?: string; score?: string; to?: string }) {
  const glyph = GLYPH[status]
  const body = (
    <>
      <span aria-hidden="true" className={`flex size-8 shrink-0 items-center justify-center rounded-full text-sm ${glyph.className}`}>
        {glyph.mark}
      </span>
      <span className="min-w-0 flex-1">
        <span className={`block font-medium ${status === 'locked' ? 'text-ink-muted' : ''}`}>{title}</span>
        {sub && <span className="block truncate text-sm text-ink-muted">{sub}</span>}
      </span>
      {(count || score) && (
        <span className="shrink-0 text-right text-sm text-ink-muted">
          {count && <span className="block">{count}</span>}
          {score && <span className="block text-success">{score}</span>}
        </span>
      )}
    </>
  )
  const className = 'flex min-h-14 items-center gap-3 px-1 py-2'
  // One spoken name, status right after the title: "Từ vựng 1, đang học, 你, 好…, 8 từ"
  const label = [title, t(WORD[status]), sub, count, score].filter(Boolean).join(', ')
  return to ? (
    <Link to={to} aria-label={label} className={`${className} rounded-xl hover:bg-paper`}>
      {body}
    </Link>
  ) : (
    <div className={className} role="group" aria-label={label}>
      {body}
    </div>
  )
}
