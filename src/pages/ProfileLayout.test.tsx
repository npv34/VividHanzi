import { screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { AppRoutes } from '../app/AppRoutes.tsx'
import { createEmptyProgress, recordAnswer } from '../features/progress/progress.ts'
import { saveProgress } from '../features/progress/storage.ts'
import { memoryStorage } from '../test/memoryStorage.ts'
import { renderWithProviders } from '../test/renderWithProviders.tsx'

const open = (path: string, storage = memoryStorage()) => renderWithProviders(<AppRoutes />, { path, storage })
const tab = (name: string) => screen.getByRole('link', { name })

describe('Profile tabs', () => {
  it.each(['/profile', '/profile/stats'])('%s has the way to Settings, once, at the top', (path) => {
    open(path)
    expect(screen.getByRole('link', { name: 'Settings' })).toHaveAttribute('href', '/settings')
  })

  it('/profile selects Overview and links to Statistics', () => {
    open('/profile')
    expect(tab('Overview')).toHaveAttribute('aria-current', 'page')
    expect(tab('Statistics')).toHaveAttribute('href', '/profile/stats')
    expect(tab('Statistics')).not.toHaveAttribute('aria-current')
  })

  it('/profile/stats selects Statistics only and shows the statistics', () => {
    open('/profile/stats')
    expect(tab('Statistics')).toHaveAttribute('aria-current', 'page')
    expect(tab('Overview')).not.toHaveAttribute('aria-current')
    expect(screen.getByText(/No statistics yet/)).toBeInTheDocument()
  })

  it('the old /progress URL opens Statistics', () => {
    open('/progress')
    expect(tab('Statistics')).toHaveAttribute('aria-current', 'page')
  })

  it('Statistics keeps Accuracy but not the numbers Overview already shows', () => {
    const storage = memoryStorage()
    saveProgress(recordAnswer(createEmptyProgress(), 'char:你', true, new Date()), storage)
    open('/profile/stats', storage)
    expect(screen.getByText('Accuracy', { selector: 'dt' })).toBeInTheDocument()
    expect(screen.queryByText('Answers', { selector: 'dt' })).not.toBeInTheDocument()
    expect(screen.queryByText('Day streak', { selector: 'dt' })).not.toBeInTheDocument()
    // Its hidden heading doesn't repeat the other tab's name
    expect(screen.queryByRole('heading', { name: 'Overview' })).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Key figures' })).toBeInTheDocument()
  })
})
