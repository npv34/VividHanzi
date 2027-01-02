import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import { loadProgress } from '../progress/storage.ts'
import { memoryStorage } from '../../test/memoryStorage.ts'
import { renderWithProviders } from '../../test/renderWithProviders.tsx'
import { HangulSession } from './HangulSession.tsx'

vi.mock('../sounds/sounds.ts', () => ({ playSound: vi.fn() }))

it('a slip while matching marks its two letters, and the pairs are not asked all over again', async () => {
  const user = userEvent.setup()
  const storage = memoryStorage()
  const onFinished = vi.fn()
  renderWithProviders(
    <HangulSession build={() => [{ kind: 'match', letters: ['ㅏ', 'ㅗ', 'ㅜ'], sounds: ['ㅜ', 'ㅏ', 'ㅗ'] }]} title="Done" actions={null} onExit={() => {}} onFinished={onFinished} />,
    { storage },
  )
  const pick = async (letter: string, sound: string) => {
    await user.click(within(screen.getByRole('list', { name: 'Letters' })).getByRole('button', { name: new RegExp(letter) }))
    await user.click(within(screen.getByRole('list', { name: 'Sounds' })).getByRole('button', { name: new RegExp(`${sound}$`) }))
  }
  await pick('ㅏ', 'o')
  await waitFor(() => expect(screen.queryByText(/not a pair/i)).not.toBeInTheDocument(), { timeout: 2000 })
  await pick('ㅏ', 'a')
  await pick('ㅗ', 'o')
  await pick('ㅜ', 'u')
  await user.click(screen.getByRole('button', { name: 'Continue' }))
  expect(screen.getByRole('heading', { name: 'Done' })).toBeInTheDocument()
  expect(onFinished).toHaveBeenCalledWith(0)
  const { letters } = loadProgress(storage)
  expect([letters!.ㅏ!.level, letters!.ㅗ!.level, letters!.ㅜ!.level]).toEqual([0, 0, 1])
})
