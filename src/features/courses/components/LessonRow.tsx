import { Link } from 'react-router'
import { t } from '../../../i18n/index.ts'

export type LessonRowStatus = 'done' | 'current' | 'todo' | 'locked'

const GLYPH: Record<LessonRowStatus, { mark: string; className: string }> = {
  done: { mark: '✓', className: 'bg-success text-on-accent' },
  current: { mark: '▶', className: 'bg-accent text-on-accent' },
  todo: { mark: '', className: 'border-2 border-line' },
  locked: { mark: '🔒', className: 'bg-line text-ink-muted' },
}
const WORD: Record<LessonRowStatus, string> = {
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
      <span className="sr-only">{t(WORD[status] as Parameters<typeof t>[0])}</span>
      {(count || score) && (
        <span className="shrink-0 text-right text-sm text-ink-muted">
          {count && <span className="block">{count}</span>}
          {score && <span className="block text-success">{score}</span>}
        </span>
      )}
    </>
  )
  const className = 'flex min-h-14 items-center gap-3 px-1 py-2'
  return to ? (
    <Link to={to} className={`${className} rounded-xl hover:bg-paper`}>
      {body}
    </Link>
  ) : (
    <div className={className}>{body}</div>
  )
}
