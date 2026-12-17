import type { ReactNode } from 'react'
import { Link } from 'react-router'

/** Rows that open a page, as one block. */
export function LinkRows({ children }: { children: ReactNode }) {
  return <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">{children}</ul>
}

export function LinkRow({ to, title, value }: { to: string; title: string; value?: string | undefined }) {
  return (
    <li>
      <Link to={to} className="flex min-h-14 items-center gap-3 px-4 py-3 hover:bg-accent-soft focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent">
        <span className="flex-1 font-medium">{title}</span>{' '}
        {value && <span className="text-ink-muted">{value}</span>}
        <Chevron />
      </Link>
    </li>
  )
}

export function Chevron() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="size-5 shrink-0 text-ink-muted">
      <path d="m9 18 6-6-6-6" />
    </svg>
  )
}
