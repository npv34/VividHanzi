import { fireEvent, act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { isInstallPromptDismissed } from '../install.ts'
import { markLessonDone, saveCourseProgress } from '../../courses/progress.ts'
import { CourseProgressProvider } from '../../courses/CourseProgressProvider.tsx'
import { createEmptyProgress, introduceItem, recordAnswer } from '../../progress/progress.ts'
import { ProgressProvider } from '../../progress/ProgressProvider.tsx'
import { saveProgress } from '../../progress/storage.ts'
import { memoryStorage } from '../../../test/memoryStorage.ts'
import { setWaitingUpdate } from '../serviceWorker.ts'
import { listenForInstallPrompt } from '../nativeInstallPrompt.ts'
import { InstallBanner } from './InstallBanner.tsx'

/** Mimics the event Chrome fires when the app can be installed. */
function fireInstallPrompt(outcome: 'accepted' | 'dismissed') {
  const event = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
    prompt: vi.fn(async () => {}),
    userChoice: Promise.resolve({ outcome }),
  })
  act(() => {
    window.dispatchEvent(event)
  })
  return event
}

type Seed = 'none' | 'answer' | 'lesson' | 'added'

/** Renders with progress stored as `seed`: by default the learner has finished something. */
function renderBanner(path = '/', seed: Seed = 'answer') {
  const storage = memoryStorage()
  if (seed === 'answer') saveProgress(recordAnswer(createEmptyProgress(), 'char:你', true, new Date()), storage)
  if (seed === 'added') saveProgress(introduceItem(createEmptyProgress(), 'word:你好', new Date()), storage)
  if (seed === 'lesson') saveCourseProgress(markLessonDone({}, 'c', 'l1', 90, new Date()), storage)
  return render(
    <MemoryRouter initialEntries={[path]}>
      <ProgressProvider storage={storage}>
        <CourseProgressProvider storage={storage}>
          <InstallBanner />
        </CourseProgressProvider>
      </ProgressProvider>
    </MemoryRouter>,
  )
}

let stopListening: () => void
beforeEach(() => {
  stopListening = listenForInstallPrompt()
})
afterEach(() => {
  stopListening()
  setWaitingUpdate(null)
})

describe('InstallBanner', () => {
  it("doesn't show if the browser doesn't offer installation", () => {
    renderBanner()
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument()
  })

  it('opens the browser dialog when Install is clicked', async () => {
    const user = userEvent.setup()
    renderBanner()
    const event = fireInstallPrompt('accepted')

    expect(event.defaultPrevented).toBe(true)
    await user.click(screen.getByRole('button', { name: 'Install' }))

    expect(event.prompt).toHaveBeenCalledOnce()
    // Each event can only be used once: the banner disappears
    expect(screen.queryByRole('complementary', { name: 'Install VividHanzi' })).not.toBeInTheDocument()
  })

  it("doesn't show again once dismissed", async () => {
    const user = userEvent.setup()
    renderBanner()
    fireInstallPrompt('accepted')

    await user.click(screen.getByRole('button', { name: 'Not now' }))

    expect(screen.queryByRole('complementary')).not.toBeInTheDocument()
    expect(isInstallPromptDismissed()).toBe(true)
  })

  it('on iPhone explains how to add it from Safari', async () => {
    vi.stubGlobal('navigator', { ...navigator, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)' })
    renderBanner()

    expect(screen.getByRole('complementary', { name: 'Install VividHanzi' })).toBeInTheDocument()
    // Folded at first: it would cover much of a small screen
    expect(screen.queryByText('Choose "Add to Home Screen".')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Not now' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'How to' }))
    expect(screen.getByText('Choose "Add to Home Screen".')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Got it' })).toBeInTheDocument()
  })

  it("doesn't cover the buttons during a session", () => {
    renderBanner('/study/practice?set=hsk-1&mode=learn')
    fireInstallPrompt('accepted')
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument()
  })

  it("doesn't show before the learner has finished anything", () => {
    renderBanner('/', 'none')
    fireInstallPrompt('accepted')
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument()
  })

  it('shows after a finished lesson, even with no practice answers', () => {
    renderBanner('/', 'lesson')
    fireInstallPrompt('accepted')
    expect(screen.getByRole('complementary')).toBeInTheDocument()
  })

  it("doesn't count a word added from the word page as finishing something", () => {
    renderBanner('/', 'added')
    fireInstallPrompt('accepted')
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument()
  })

  it("doesn't cover the placement test", () => {
    renderBanner('/courses/x/placement')
    fireInstallPrompt('accepted')
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument()
  })

  it('hides while an update waits, as the update banner takes its place', () => {
    setWaitingUpdate(vi.fn())
    renderBanner()
    fireInstallPrompt('accepted')
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument()
  })

  it("doesn't cover a lesson page", () => {
    renderBanner('/courses/x/lessons/y')
    fireInstallPrompt('accepted')
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument()
  })

  it('stays away from every settings page, where installing has its own', () => {
    renderBanner('/settings/app')
    fireInstallPrompt('accepted')
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument()
  })
})
