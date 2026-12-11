import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AppRoutes } from '../../../app/AppRoutes.tsx'
import { renderWithProviders } from '../../../test/renderWithProviders.tsx'
import { setWaitingUpdate } from '../serviceWorker.ts'

const NAME = 'A new version is ready'
afterEach(() => setWaitingUpdate(null))

describe('UpdateBanner', () => {
  it('offers to reload when an update waits', async () => {
    const user = userEvent.setup()
    const apply = vi.fn()
    setWaitingUpdate(apply)
    renderWithProviders(<AppRoutes />)
    expect(screen.getByRole('complementary', { name: NAME })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Reload' }))
    expect(apply).toHaveBeenCalledOnce()
  })

  it('stays hidden during a lesson or a practice session', () => {
    setWaitingUpdate(vi.fn())
    renderWithProviders(<AppRoutes />, { path: '/study/practice' })
    expect(screen.queryByRole('complementary', { name: NAME })).not.toBeInTheDocument()
  })

  it('shows nothing without an update', () => {
    renderWithProviders(<AppRoutes />)
    expect(screen.queryByRole('complementary', { name: NAME })).not.toBeInTheDocument()
  })
})
