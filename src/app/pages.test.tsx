import { render, screen } from '@testing-library/react'
import { Suspense } from 'react'
import { describe, expect, it } from 'vitest'
import { loadAllPages, page } from './pages.ts'

const Hello = ({ name }: { name: string }) => <p>Hello {name}</p>

describe('page', () => {
  it('loads on first show, then shows at once', async () => {
    let calls = 0
    const Page = page(async () => {
      calls++
      return { Hello }
    }, 'Hello')
    const first = render(<Suspense fallback={<p>Loading</p>}><Page name="A" /></Suspense>)
    expect(screen.getByText('Loading')).toBeInTheDocument()
    expect(await screen.findByText('Hello A')).toBeInTheDocument()
    first.unmount()

    render(<Suspense fallback={<p>Loading</p>}><Page name="B" /></Suspense>)
    expect(screen.getByText('Hello B')).toBeInTheDocument()
    await loadAllPages()
    expect(calls).toBe(1)
  })

  it('can be loaded ahead, and is asked again after a failure', async () => {
    let fail = true
    const Page = page(async () => {
      if (fail) throw new Error('offline')
      return { Hello }
    }, 'Hello')
    await loadAllPages()
    fail = false
    await loadAllPages()
    render(<Page name="C" />)
    expect(screen.getByText('Hello C')).toBeInTheDocument()
  })
})
