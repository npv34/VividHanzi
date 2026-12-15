import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AppProviders } from '../../app/AppProviders.tsx'
import { createMemoryCache } from '../dictionary/runtime/dictionaryCache.ts'
import { offlineFetch } from '../../test/fakeFetch.ts'
import { addDays } from '../../lib/dates.ts'
import { memoryStorage } from '../../test/memoryStorage.ts'
import { renderWithProviders } from '../../test/renderWithProviders.tsx'
import { createEmptyProgress, recordAnswer } from './progress.ts'
import { saveProgress } from './storage.ts'
import { useCheckIn } from './useCheckIn.tsx'

function Summary({ enabled = true, action }: { enabled?: boolean; action: () => void }) {
  const checkIn = useCheckIn(enabled)
  return checkIn.screen ?? <button onClick={() => checkIn.leave(action)}>leave</button>
}

/** A learner who studied `days` days in a row, up to today. */
function studied(days: number) {
  const storage = memoryStorage()
  const progress = Array.from({ length: days }).reduce<ReturnType<typeof createEmptyProgress>>((p, _, i) => recordAnswer(p, 'word:学习', true, addDays(new Date(), i + 1 - days)), createEmptyProgress())
  saveProgress(progress, storage)
  return storage
}

beforeEach(() => localStorage.clear())

describe('useCheckIn', () => {
  it('shows the check-in once, then does what was asked', async () => {
    const user = userEvent.setup()
    const action = vi.fn()
    const storage = studied(1)
    const { unmount } = renderWithProviders(<Summary action={action} />, { storage })
    await user.click(screen.getByRole('button', { name: 'leave' }))
    expect(screen.getByRole('heading', { name: 'Checked in!' })).toHaveFocus()
    expect(screen.getByText('Day 1 of 5')).toBeInTheDocument()
    expect(screen.getAllByRole('listitem')).toHaveLength(5)
    expect(action).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(action).toHaveBeenCalledTimes(1)
    unmount()

    renderWithProviders(<Summary action={action} />, { storage })
    await user.click(screen.getByRole('button', { name: 'leave' }))
    expect(action).toHaveBeenCalledTimes(2)
  })

  it('congratulates on the fifth day', async () => {
    const user = userEvent.setup()
    renderWithProviders(<Summary action={() => {}} />, { storage: studied(5) })
    await user.click(screen.getByRole('button', { name: 'leave' }))
    expect(screen.getByText('Five days in a row. Well done!')).toBeInTheDocument()
  })

  it.each([
    ['nothing was answered today', true, memoryStorage()],
    ['it is off (the admin preview)', false, studied(1)],
  ])('goes straight on when %s', async (_, enabled, storage) => {
    const user = userEvent.setup()
    const action = vi.fn()
    renderWithProviders(<Summary enabled={enabled} action={action} />, { storage })
    await user.click(screen.getByRole('button', { name: 'leave' }))
    expect(action).toHaveBeenCalledTimes(1)
  })

  // Without act(), as in the browser: act() would hide the moment between the two updates
  it('does not bring the summary back (and its sound) on the way to the next page', async () => {
    const mounted = vi.fn()
    function SummaryBody({ onLeave }: { onLeave: () => void }) {
      useEffect(() => void mounted(), [])
      return <button onClick={onLeave}>leave</button>
    }
    function Page() {
      const navigate = useNavigate()
      const checkIn = useCheckIn()
      return checkIn.screen ?? <SummaryBody onLeave={() => checkIn.leave(() => navigate('/next'))} />
    }
    const env = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    const before = env.IS_REACT_ACT_ENVIRONMENT
    env.IS_REACT_ACT_ENVIRONMENT = false
    const host = document.body.appendChild(document.createElement('div'))
    const root = createRoot(host)
    const press = async (name: string) => (await waitFor(() => [...host.querySelectorAll('button')].find((b) => b.textContent === name) ?? Promise.reject(new Error(name)))).click()
    try {
      root.render(
        <MemoryRouter initialEntries={['/']}>
          <AppProviders storage={studied(1)} loadChunk={async () => ({ characters: [], words: [] })} cache={createMemoryCache()} fetchFn={offlineFetch}>
            <Routes>
              <Route path="/" element={<Page />} />
              <Route path="/next" element={<p>next page</p>} />
            </Routes>
          </AppProviders>
        </MemoryRouter>,
      )
      await press('leave')
      await press('Continue')
      await waitFor(() => expect(host).toHaveTextContent('next page'))
      expect(mounted).toHaveBeenCalledTimes(1)
    } finally {
      root.unmount()
      host.remove()
      env.IS_REACT_ACT_ENVIRONMENT = before
    }
  })
})
