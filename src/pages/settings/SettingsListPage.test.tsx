import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { AppRoutes } from '../../app/AppRoutes.tsx'
import { renderWithProviders } from '../../test/renderWithProviders.tsx'
import { SETTINGS_SECTIONS } from './sections.ts'

const main = () => within(screen.getByRole('main'))

describe('settings list', () => {
  it('has a row per section, with what is chosen now', () => {
    renderWithProviders(<AppRoutes />, { path: '/settings' })
    expect(main().getAllByRole('link').map((link) => [link.textContent?.trim(), link.getAttribute('href')])).toEqual([
      ['Studying Chinese', '/settings/studyLanguage'],
      ['Language English', '/settings/language'],
      ['Study 20 answers a day', '/settings/study'],
      ['Tones', '/settings/tones'],
      ['Sound', '/settings/sound'],
      ['Appearance System', '/settings/appearance'],
      ['Account', '/profile'],
      ['Install app', '/settings/app'],
      ['Your data', '/settings/data'],
      ['About', '/settings/about'],
    ])
  })

  it('shows a new choice on the way back', async () => {
    const user = userEvent.setup()
    renderWithProviders(<AppRoutes />, { path: '/settings' })
    await user.click(main().getByRole('link', { name: /^Study 20/ }))
    await user.click(screen.getByRole('radio', { name: '50' }))
    await user.click(main().getByRole('link', { name: '← Settings' }))
    expect(main().getByRole('link', { name: 'Study 50 answers a day' })).toBeInTheDocument()
  })

  it.each(SETTINGS_SECTIONS.filter((s) => s.available !== false).map((s) => s.id))('%s has a title and a way back', (id) => {
    renderWithProviders(<AppRoutes />, { path: `/settings/${id}` })
    expect(main().getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(main().getByRole('link', { name: '← Settings' })).toHaveAttribute('href', '/settings')
  })

  it('has the sound and install settings', () => {
    const { unmount } = renderWithProviders(<AppRoutes />, { path: '/settings/sound' })
    expect(screen.getAllByRole('checkbox')).toHaveLength(2)
    unmount()
    renderWithProviders(<AppRoutes />, { path: '/settings/app' })
    expect(main().getByRole('heading', { level: 1, name: 'Install app' })).toBeInTheDocument()
    expect(main().getByText(/^Add it to your home screen/)).toBeInTheDocument()
  })

  it('says not found for an unknown section', () => {
    renderWithProviders(<AppRoutes />, { path: '/settings/xyz' })
    expect(screen.getByRole('link', { name: 'Back to home' })).toBeInTheDocument()
  })
})
