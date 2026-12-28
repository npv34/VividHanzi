import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { beforeEach, expect, it } from 'vitest'
import { CourseProgressContext } from '../../courses/courseProgressContext.ts'
import type { CourseProgress } from '../../courses/progress.ts'
import { AccountContext, type AccountUser } from '../accountContext.ts'
import { SignInNudge } from './SignInNudge.tsx'

const finished: CourseProgress = { c: { lessons: { 'l1~v1': { status: 'done', at: '2026-01-01T00:00:00.000Z', score: 1 } } } }
const show = (progress: CourseProgress, user: AccountUser | null = null) =>
  render(
    <MemoryRouter>
      <AccountContext value={{ enabled: true, loading: false, user, syncStatus: 'idle' } as never}>
        <CourseProgressContext value={{ progress } as never}>
          <SignInNudge />
        </CourseProgressContext>
      </AccountContext>
    </MemoryRouter>,
  )
const nudge = () => screen.queryByRole('heading', { name: 'Keep your progress' })

beforeEach(() => localStorage.clear())

it('waits for a finished part, and never shows signed in', () => {
  show({}).unmount()
  expect(nudge()).toBeNull()
  show(finished, { id: 'u', email: null })
  expect(nudge()).toBeNull()
})

it('once dismissed it does not come back', async () => {
  const view = show(finished)
  expect(nudge()).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Not now' }))
  expect(nudge()).toBeNull()
  view.unmount()
  show(finished)
  expect(nudge()).toBeNull()
})
