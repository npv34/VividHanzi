import { useSearchParams } from 'react-router'

export const PAGE_SIZE = 20

/** The numbers to show: first, last, and those around the current one; `null` is a gap. */
export function pageNumbers(page: number, pages: number): (number | null)[] {
  const wanted = [...new Set([1, page - 1, page, page + 1, pages])].filter((n) => n >= 1 && n <= pages).sort((a, b) => a - b)
  // A gap of one page shows that page instead
  return wanted.flatMap((n, i) => {
    const before = wanted[i - 1] ?? 0
    return n - before > 2 ? [null, n] : n - before === 2 ? [n - 1, n] : [n]
  })
}

/**
 * The items of the page in the address (`?page=2`), so opening an item and going back lands on the same page.
 * `restart` goes back to the first page: call it when a search or filter that is not in the address changes.
 */
export function usePages<T>(items: readonly T[]) {
  const [params, setParams] = useSearchParams()
  const pages = Math.max(1, Math.ceil(items.length / PAGE_SIZE))
  const asked = Number(params.get('page'))
  const page = Number.isInteger(asked) ? Math.min(Math.max(asked, 1), pages) : 1
  const go = (to: number, replace = false) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        if (to > 1) next.set('page', String(to))
        else next.delete('page')
        return next
      },
      { replace },
    )
  return {
    shown: items.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
    pager: { page, pages, total: items.length, onPage: go },
    restart: () => params.has('page') && go(1, true),
  }
}
