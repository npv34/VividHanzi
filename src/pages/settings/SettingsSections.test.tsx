import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AccountContext } from '../../features/account/accountContext.ts'
import { createEmptyProgress, recordAnswer } from '../../features/progress/progress.ts'
import { loadProgress, saveProgress } from '../../features/progress/storage.ts'
import { loadSettings } from '../../features/settings/settings.ts'
import { memoryStorage } from '../../test/memoryStorage.ts'
import { renderWithProviders } from '../../test/renderWithProviders.tsx'
import { AppRoutes } from '../../app/AppRoutes.tsx'

const clips = vi.hoisted(() => ({ available: true, source: vi.fn() }))
vi.mock('../../features/speech/clipPlayer.ts', async (original) => ({
  ...(await original<typeof import('../../features/speech/clipPlayer.ts')>()),
  clipsAvailable: () => clips.available,
  setVoiceSource: clips.source,
}))

describe('settings sections', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('saves the interface language and reloads the page', async () => {
    const user = userEvent.setup()
    const storage = memoryStorage()
    let savedBeforeReload: string | undefined
    const reload = vi.fn(() => {
      savedBeforeReload = loadSettings(storage).uiLanguage
    })
    vi.stubGlobal('location', { ...window.location, reload })
    renderWithProviders(<AppRoutes />, { path: '/settings/language', storage })

    const group = screen.getByRole('group', { name: 'Interface language' })
    await user.click(within(group).getByRole('radio', { name: 'Tiếng Việt' }))

    expect(loadSettings(storage).uiLanguage).toBe('vi')
    expect(reload).toHaveBeenCalled()
    expect(savedBeforeReload).toBe('vi')
  })

  it('copies a study summary to paste into an AI assistant', async () => {
    const user = userEvent.setup()
    const storage = memoryStorage()
    saveProgress(recordAnswer(createEmptyProgress(), 'word:学习', true, new Date()), storage)
    renderWithProviders(<AppRoutes />, { path: '/settings/data', storage })

    await user.click(screen.getByRole('button', { name: 'Copy summary' }))

    expect(await screen.findByText('Summary copied. Paste it into your chat.')).toBeInTheDocument()
    const summary = await navigator.clipboard.readText()
    expect(summary).toContain('# My Chinese study data (VividHanzi)')
    expect(summary).toContain('| 学习 | xué xí | to learn; to study |')
  })

  it('changes and saves the number of exercises per session', async () => {
    const user = userEvent.setup()
    const storage = memoryStorage()
    renderWithProviders(<AppRoutes />, { path: '/settings/study', storage })

    const sessionSize = screen.getByRole('group', { name: 'Exercises per session' })
    expect(within(sessionSize).getByRole('radio', { name: '10' })).toBeChecked()
    await user.click(within(sessionSize).getByRole('radio', { name: '20' }))

    expect(within(sessionSize).getByRole('radio', { name: '20' })).toBeChecked()
    expect(loadSettings(storage).sessionSize).toBe(20)
  })

  it('changes and saves the daily goal', async () => {
    const user = userEvent.setup()
    const storage = memoryStorage()
    renderWithProviders(<AppRoutes />, { path: '/settings/study', storage })

    const dailyGoal = screen.getByRole('group', { name: 'Daily goal (answers)' })
    expect(within(dailyGoal).getByRole('radio', { name: '20' })).toBeChecked()
    await user.click(within(dailyGoal).getByRole('radio', { name: '50' }))

    expect(loadSettings(storage).dailyGoal).toBe(50)
  })

  it('changes and saves the meaning language', async () => {
    const user = userEvent.setup()
    const storage = memoryStorage()
    renderWithProviders(<AppRoutes />, { path: '/settings/language', storage })

    const group = screen.getByRole('group', { name: 'Meaning language' })
    expect(within(group).getByRole('radio', { name: 'English' })).toBeChecked()
    await user.click(within(group).getByRole('radio', { name: 'Tiếng Việt' }))

    expect(within(group).getByRole('radio', { name: 'Tiếng Việt' })).toBeChecked()
    expect(loadSettings(storage).meaningLanguage).toBe('vi')
  })

  it('changes the theme and applies it to the page', async () => {
    const user = userEvent.setup()
    const storage = memoryStorage()
    renderWithProviders(<AppRoutes />, { path: '/settings/appearance', storage })

    // Without matchMedia (jsdom), "System" resolves to light
    expect(screen.getByRole('radio', { name: 'System' })).toBeChecked()
    expect(document.documentElement.dataset.theme).toBe('light')

    await user.click(screen.getByRole('radio', { name: 'Dark' }))

    expect(document.documentElement.dataset.theme).toBe('dark')
    expect(loadSettings(storage).theme).toBe('dark')
    delete document.documentElement.dataset.theme
  })

  it('turns tone colors and tone numbers on and off', async () => {
    const user = userEvent.setup()
    const storage = memoryStorage()
    renderWithProviders(<AppRoutes />, { path: '/settings/tones', storage })

    const colors = screen.getByRole('checkbox', { name: /Color characters and pinyin by tone/ })
    const numbers = screen.getByRole('checkbox', { name: /Show tone numbers/ })
    expect(colors).toBeChecked()
    expect(numbers).not.toBeChecked()

    await user.click(colors)
    await user.click(numbers)

    expect(loadSettings(storage)).toMatchObject({ toneColors: false, toneNumbers: true })
    // The legend also explains the tones with text, not only with color
    expect(screen.getByText('mā')).toBeInTheDocument()
  })

  it('resets progress only after confirming', async () => {
    const user = userEvent.setup()
    const storage = memoryStorage()
    saveProgress(recordAnswer(createEmptyProgress(), 'char:你', true, new Date()), storage)
    renderWithProviders(<AppRoutes />, { path: '/settings/data', storage })

    await user.click(screen.getByRole('button', { name: 'Delete progress' }))
    expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus()

    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(loadProgress(storage).items['char:你']).toBeDefined()

    await user.click(screen.getByRole('button', { name: 'Delete progress' }))
    await user.click(screen.getByRole('button', { name: 'Yes, delete everything' }))

    expect(loadProgress(storage)).toEqual({ ...createEmptyProgress(), resetAt: expect.any(String) })
    expect(screen.getByText('Your progress has been deleted.')).toHaveAttribute('role', 'status')
  })

  it('says where the progress is kept, signed out and signed in', () => {
    const { unmount } = renderWithProviders(<AppRoutes />, { path: '/settings/data' })
    expect(screen.getByText('Your progress is saved only in this browser.')).toBeInTheDocument()
    unmount()

    const noop = async () => {}
    renderWithProviders(
      <AccountContext value={{ enabled: true, loading: false, user: { id: 'u', email: null }, syncStatus: 'synced', signInWithGoogle: noop, sendEmailLink: noop, signOut: noop }}>
        <AppRoutes />
      </AccountContext>,
      { path: '/settings/data' },
    )
    expect(screen.getByText(/synced with your account/)).toBeInTheDocument()
    expect(screen.queryByText(/only in this browser/)).not.toBeInTheDocument()
  })

  it('credits the dataset sources and their licenses', () => {
    renderWithProviders(<AppRoutes />, { path: '/settings/about' })

    expect(screen.getByRole('link', { name: 'CC-CEDICT' })).toHaveAttribute('href', 'https://cc-cedict.org/wiki/')
    for (const source of ['CVDICT', 'Unicode Unihan', 'Make Me a Hanzi', 'Hanzi Writer data', 'Tatoeba', 'Twemoji']) {
      expect(screen.getByRole('link', { name: source })).toBeInTheDocument()
    }
    expect(screen.getAllByText(/CC BY-SA 4\.0\)/)).toHaveLength(2)
    expect(screen.getByText(/^Each source keeps its own license/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'clem109/hsk-vocabulary' })).toBeInTheDocument()
  })

  it('links to the source code', () => {
    renderWithProviders(<AppRoutes />, { path: '/settings/about' })

    expect(screen.getByRole('link', { name: 'GitHub' })).toHaveAttribute(
      'href',
      'https://github.com/npv34/VividHanzi',
    )
  })

  it('has no donation link', () => {
    renderWithProviders(<AppRoutes />, { path: '/settings/about' })

    expect(screen.queryByRole('link', { name: /Ko-fi|Support/ })).not.toBeInTheDocument()
  })

  it('chooses the exercise types, keeping at least one', async () => {
    const user = userEvent.setup()
    const storage = memoryStorage()
    renderWithProviders(<AppRoutes />, { path: '/settings/study', storage })

    const types = screen.getByRole('group', { name: 'Exercise types in Study sessions' })
    await user.click(within(types).getByRole('checkbox', { name: /^Tones/ }))
    expect(loadSettings(storage).exerciseTypes).not.toContain('tone-choice')

    // Writing alone is allowed; its box then can't be unchecked
    for (const name of [/^Flashcards/, /^Meaning/, /^Hanzi/, /^Pinyin/, /^Match pinyin/, /^Match meanings/]) {
      await user.click(within(types).getByRole('checkbox', { name }))
    }
    expect(within(types).getByRole('checkbox', { name: /^Writing/ })).toBeDisabled()
    expect(loadSettings(storage).exerciseTypes).toEqual(['writing'])
  })

  it('lets the learner hear the browser voices instead of the cloud ones', async () => {
    const user = userEvent.setup()
    const storage = memoryStorage()
    clips.available = true
    renderWithProviders(<AppRoutes />, { path: '/settings/sound', storage })
    const group = screen.getByRole('group', { name: 'Voice' })
    expect(within(group).getByRole('radio', { name: /High-quality voice/ })).toBeChecked()
    await user.click(within(group).getByRole('radio', { name: /Browser voice/ }))
    expect(loadSettings(storage).voiceSource).toBe('device')
    expect(clips.source).toHaveBeenLastCalledWith('device')
  })

  it('has no voice choice when the cloud voices are off', () => {
    clips.available = false
    renderWithProviders(<AppRoutes />, { path: '/settings/sound', storage: memoryStorage() })
    expect(screen.queryByRole('group', { name: 'Voice' })).not.toBeInTheDocument()
    clips.available = true
  })
})
