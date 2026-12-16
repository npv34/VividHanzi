import { useRef } from 'react'
import { Button } from '../../../src/components/ui/Button.tsx'
import { text } from '../text.ts'
import { PAGE_SIZE, pageNumbers } from './pagination.ts'

/** Pages of the list right above it; nothing when all fits on one. */
export function Pagination({ page, pages, total, onPage }: { page: number; pages: number; total: number; onPage: (page: number) => void }) {
  const nav = useRef<HTMLElement>(null)
  if (pages <= 1) return null
  const go = (to: number) => {
    onPage(to)
    nav.current?.previousElementSibling?.scrollIntoView?.({ block: 'start' })
  }
  return (
    <nav ref={nav} aria-label={text.pages.label} className="mt-4 flex flex-wrap items-center justify-between gap-3">
      <p role="status" className="text-sm text-ink-muted tabular-nums">
        {text.pages.range((page - 1) * PAGE_SIZE + 1, Math.min(page * PAGE_SIZE, total), total)}
      </p>
      <div className="flex flex-wrap items-center gap-1">
        <Button variant="secondary" className="px-3 py-1.5 text-sm" disabled={page === 1} onClick={() => go(page - 1)}>
          <span aria-hidden="true">‹ </span>
          {text.pages.previous}
        </Button>
        {pageNumbers(page, pages).map((n, i) =>
          n === null ? (
            <span key={`gap-${i}`} aria-hidden="true" className="px-1 text-ink-muted">
              …
            </span>
          ) : (
            <Button
              key={n}
              variant="secondary"
              className={`min-w-9 px-2 py-1.5 text-sm tabular-nums ${n === page ? 'border-accent! bg-accent-soft! text-accent-strong!' : ''}`}
              aria-label={text.pages.page(n)}
              aria-current={n === page ? 'page' : undefined}
              onClick={() => go(n)}
            >
              {n}
            </Button>
          ),
        )}
        <Button variant="secondary" className="px-3 py-1.5 text-sm" disabled={page === pages} onClick={() => go(page + 1)}>
          {text.pages.next}
          <span aria-hidden="true"> ›</span>
        </Button>
      </div>
    </nav>
  )
}
