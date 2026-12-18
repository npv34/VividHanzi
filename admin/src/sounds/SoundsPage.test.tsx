import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { playSound } from '../../../src/features/sounds/sounds.ts'
import { createFakeSupabase } from '../test/fakeSupabase.ts'
import { renderAdmin } from '../test/renderAdmin.tsx'
import { text } from '../text.ts'
import { getAppSounds, resetSound, uploadSound } from './soundsApi.ts'

vi.mock('../../../src/features/sounds/sounds.ts', () => ({ playSound: vi.fn() }))
vi.mock('./soundsApi.ts', () => ({
  getAppSounds: vi.fn(),
  uploadSound: vi.fn(),
  resetSound: vi.fn(),
  soundPublicUrl: (_: unknown, path: string) => `https://x/${path}`,
}))
vi.mock('./checkSoundFile.ts', async (importActual) => {
  const actual = await importActual<typeof import('./checkSoundFile.ts')>()
  // jsdom has no AudioContext: measure every file as one second long
  return { checkSoundFile: vi.fn((file: File) => actual.checkSoundFile(file, async () => 1)) }
})

const admin = () => createFakeSupabase({ session: { userId: 'u1', email: 'ad@x.vn' }, role: 'admin' })
const row = (name: string) => screen.getByRole('group', { name })

beforeEach(() => {
  vi.mocked(getAppSounds).mockResolvedValue({ correct: 'correct-1.mp3', wrong: null, finish: null })
  vi.mocked(uploadSound).mockResolvedValue('wrong-2.mp3')
  vi.mocked(resetSound).mockResolvedValue()
  vi.mocked(playSound).mockClear()
  vi.mocked(uploadSound).mockClear()
})

describe('SoundsPage', () => {
  it('shows three rows with default/custom status', async () => {
    renderAdmin('/sounds', admin())
    expect(await screen.findByRole('heading', { name: text.sounds.title })).toBeInTheDocument()
    await waitFor(() => expect(within(row(text.sounds.correct)).getByText(text.sounds.custom)).toBeInTheDocument())
    expect(within(row(text.sounds.wrong)).getByText(text.sounds.default)).toBeInTheDocument()
    expect(within(row(text.sounds.finish)).getByText(text.sounds.default)).toBeInTheDocument()
  })

  it('rejects an .ogg with the type message and uploads nothing', async () => {
    const user = userEvent.setup({ applyAccept: false })
    renderAdmin('/sounds', admin())
    await waitFor(() => expect(within(row(text.sounds.wrong)).getByText(text.sounds.default)).toBeInTheDocument())
    await user.upload(within(row(text.sounds.wrong)).getByLabelText(text.sounds.upload), new File(['x'], 'ding.ogg'))
    expect(await screen.findByText(text.sounds.badType)).toBeInTheDocument()
    expect(uploadSound).not.toHaveBeenCalled()
  })

  it('uploads a valid file, says it is saved and shows the custom status', async () => {
    const user = userEvent.setup()
    renderAdmin('/sounds', admin())
    await waitFor(() => expect(within(row(text.sounds.wrong)).getByText(text.sounds.default)).toBeInTheDocument())
    await user.upload(within(row(text.sounds.wrong)).getByLabelText(text.sounds.upload), new File(['x'], 'ding.mp3'))
    expect(await screen.findByText(text.sounds.saved)).toBeInTheDocument()
    expect(uploadSound).toHaveBeenCalledWith(expect.anything(), 'wrong', expect.any(File), null)
    expect(within(row(text.sounds.wrong)).getByText(text.sounds.custom)).toBeInTheDocument()
  })

  it('"Dùng âm mặc định" resets the sound', async () => {
    const user = userEvent.setup()
    renderAdmin('/sounds', admin())
    await waitFor(() => expect(within(row(text.sounds.correct)).getByText(text.sounds.custom)).toBeInTheDocument())
    await user.click(within(row(text.sounds.correct)).getByRole('button', { name: text.sounds.reset }))
    expect(await screen.findByText(text.sounds.resetDone)).toBeInTheDocument()
    expect(resetSound).toHaveBeenCalledWith(expect.anything(), 'correct', 'correct-1.mp3')
    expect(within(row(text.sounds.correct)).getByText(text.sounds.default)).toBeInTheDocument()
  })

  it('a failed save says so and keeps the old sound', async () => {
    vi.mocked(uploadSound).mockRejectedValueOnce(new Error('denied'))
    const user = userEvent.setup()
    renderAdmin('/sounds', admin())
    await waitFor(() => expect(within(row(text.sounds.correct)).getByText(text.sounds.custom)).toBeInTheDocument())
    await user.upload(within(row(text.sounds.correct)).getByLabelText(text.sounds.upload), new File(['x'], 'ding.mp3'))
    expect(await screen.findByText(text.sounds.failed)).toBeInTheDocument()
    expect(within(row(text.sounds.correct)).getByText(text.sounds.custom)).toBeInTheDocument()
  })

  it('"Nghe thử" plays the built-in sound when there is no file', async () => {
    const user = userEvent.setup()
    renderAdmin('/sounds', admin())
    await waitFor(() => expect(within(row(text.sounds.finish)).getByText(text.sounds.default)).toBeInTheDocument())
    await user.click(within(row(text.sounds.finish)).getByRole('button', { name: text.sounds.play }))
    expect(playSound).toHaveBeenCalledWith('finish')
    expect(within(row(text.sounds.finish)).getByRole('button', { name: text.sounds.playing })).toBeInTheDocument()
  })

  it('turns a teacher away, as on /ai', async () => {
    renderAdmin('/sounds', createFakeSupabase({ session: { userId: 'u2', email: 't@x.vn' }, role: 'teacher' }))
    expect(await screen.findByText(text.noAccess)).toBeInTheDocument()
  })
})
