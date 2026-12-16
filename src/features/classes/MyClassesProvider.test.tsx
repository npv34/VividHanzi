import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AccountContext, useAccount } from '../account/accountContext.ts'
import * as api from './classesApi.ts'
import { MyClassesProvider } from './MyClassesProvider.tsx'
import { useMyClasses } from './useMyClasses.ts'

vi.mock('../account/supabase.ts', () => ({
  getSupabaseConfig: () => ({ url: 'u', publishableKey: 'k' }),
  loadSupabaseClient: () => Promise.resolve({}),
}))
vi.mock('./classesApi.ts', async (original) => ({ ...(await original<typeof import('./classesApi.ts')>()), myClasses: vi.fn() }))

const cls = (name: string): api.MyClass => ({ classId: name, name, teacherName: 'T', status: 'member', archived: false, courseIds: [] })

function Reader({ id }: { id: string }) {
  const { classes, error, loading, reload } = useMyClasses()
  return (
    <button data-testid={id} onClick={() => void reload()}>
      {loading ? 'loading' : `${classes.map((c) => c.name).join()}|${error ?? ''}`}
    </button>
  )
}
function App({ userId }: { userId: string | null }) {
  return (
    <AccountContext value={{ ...useAccount(), enabled: true, user: userId === null ? null : { id: userId, email: null } }}>
      <MyClassesProvider>
        <Reader id="a" />
        <Reader id="b" />
      </MyClassesProvider>
    </AccountContext>
  )
}
const shown = () => [screen.getByTestId('a').textContent, screen.getByTestId('b').textContent]

beforeEach(() => void vi.mocked(api.myClasses).mockReset().mockResolvedValue([cls('A')]))
afterEach(() => vi.useRealTimers())

describe('MyClassesProvider', () => {
  it('loads one list for everyone, and a reload updates it everywhere', async () => {
    render(<App userId="u1" />)
    expect(shown()).toEqual(['loading', 'loading'])
    await vi.waitFor(() => expect(shown()).toEqual(['A|', 'A|']))
    expect(api.myClasses).toHaveBeenCalledTimes(1)
    vi.mocked(api.myClasses).mockResolvedValue([cls('A'), cls('B')])
    await userEvent.click(screen.getByTestId('a'))
    await vi.waitFor(() => expect(shown()).toEqual(['A,B|', 'A,B|']))
  })

  it('counts no answer within ten seconds as an error', async () => {
    vi.useFakeTimers()
    vi.mocked(api.myClasses).mockReturnValue(new Promise(() => {}))
    render(<App userId="u1" />)
    await act(() => vi.advanceTimersByTimeAsync(9_000))
    expect(shown()[0]).toBe('loading')
    await act(() => vi.advanceTimersByTimeAsync(1_000))
    expect(shown()).toEqual(['|network', '|network'])
  })

  it('never shows one user the list of another', async () => {
    const { rerender } = render(<App userId="u1" />)
    await vi.waitFor(() => expect(shown()[0]).toBe('A|'))
    vi.mocked(api.myClasses).mockReturnValue(new Promise(() => {}))
    rerender(<App userId="u2" />)
    expect(shown()).toEqual(['loading', 'loading'])
    rerender(<App userId={null} />)
    expect(shown()).toEqual(['|', '|'])
  })

  it('refreshes on coming back online, and a failed refresh keeps the list', async () => {
    render(<App userId="u1" />)
    await vi.waitFor(() => expect(shown()[0]).toBe('A|'))
    vi.mocked(api.myClasses).mockRejectedValue(new api.ClassesError('network'))
    act(() => void window.dispatchEvent(new Event('online')))
    await vi.waitFor(() => expect(shown()).toEqual(['A|network', 'A|network']))
  })
})
