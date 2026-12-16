import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useLocation } from 'react-router'
import { describe, expect, it } from 'vitest'
import { Pagination } from './Pagination.tsx'
import { pageNumbers, usePages } from './pagination.ts'

describe('pageNumbers', () => {
  it.each([
    [1, 2, [1, 2]],
    [1, 8, [1, 2, null, 8]],
    [3, 8, [1, 2, 3, 4, null, 8]],
    [4, 8, [1, 2, 3, 4, 5, null, 8]],
    [5, 9, [1, null, 4, 5, 6, null, 9]],
    [8, 8, [1, null, 7, 8]],
  ])('page %i of %i', (page, pages, numbers) => expect(pageNumbers(page, pages)).toEqual(numbers))
})

function List({ count }: { count: number }) {
  const pages = usePages(Array.from({ length: count }, (_, i) => `mục ${i + 1}`))
  return (
    <>
      <ul>{pages.shown.map((s) => <li key={s}>{s}</li>)}</ul>
      <Pagination {...pages.pager} />
      <button onClick={pages.restart}>lọc khác</button>
      <output>{useLocation().search}</output>
    </>
  )
}
const open = (count: number, at = '/') => render(<MemoryRouter initialEntries={[at]}><List count={count} /></MemoryRouter>)
const items = () => screen.getAllByRole('listitem').map((li) => li.textContent)

describe('Pagination', () => {
  it('shows 20 at a time, keeps the page and the filters in the address', async () => {
    const user = userEvent.setup()
    open(45, '/?status=draft')
    expect(items()).toHaveLength(20)
    expect(screen.getByText('1–20 trong 45')).toBeInTheDocument()
    const nav = within(screen.getByRole('navigation', { name: 'Phân trang' }))
    expect(nav.getByRole('button', { name: /Trước/ })).toBeDisabled()
    await user.click(nav.getByRole('button', { name: 'Trang 3' }))
    expect(items()).toEqual(['mục 41', 'mục 42', 'mục 43', 'mục 44', 'mục 45'])
    expect(screen.getByText('?status=draft&page=3')).toBeInTheDocument()
    expect(nav.getByRole('button', { name: 'Trang 3' })).toHaveAttribute('aria-current', 'page')
    expect(nav.getByRole('button', { name: /Sau/ })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'lọc khác' }))
    expect(items()[0]).toBe('mục 1')
    expect(screen.getByText('?status=draft')).toBeInTheDocument()
  })
  it('has no pages for a short list, and a page that no longer exists shows the last one', () => {
    const { unmount } = open(20)
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument()
    unmount()
    open(21, '/?page=9')
    expect(items()).toEqual(['mục 21'])
  })
})
