import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_SETTINGS, saveSettings } from '../settings/settings.ts'
import { memoryStorage } from '../../test/memoryStorage.ts'
import { renderWithProviders } from '../../test/renderWithProviders.tsx'
import { playSound, type SoundKind } from './sounds.ts'
import { useFeedbackSound } from './useFeedbackSound.ts'

vi.mock('./sounds.ts', () => ({ playSound: vi.fn() }))

function Probe({ kind, label }: { kind: SoundKind; label: string }) {
  useFeedbackSound(kind)
  return <p>{label}</p>
}

const silent = () => {
  const storage = memoryStorage()
  saveSettings({ ...DEFAULT_SETTINGS, soundEffects: false }, storage)
  return storage
}

beforeEach(() => vi.mocked(playSound).mockClear())

describe('useFeedbackSound', () => {
  it('plays its sound once when shown', () => {
    renderWithProviders(<Probe kind="correct" label="a" />)
    expect(playSound).toHaveBeenCalledTimes(1)
    expect(playSound).toHaveBeenCalledWith('correct')
  })

  it('does not play again on re-render', async () => {
    function Parent() {
      const [count, setCount] = useState(0)
      return (
        <>
          <Probe kind="wrong" label={String(count)} />
          <button onClick={() => setCount((n) => n + 1)}>again</button>
        </>
      )
    }
    renderWithProviders(<Parent />)
    await userEvent.click(screen.getByRole('button', { name: 'again' }))
    expect(screen.getByText('1')).toBeInTheDocument()
    expect(playSound).toHaveBeenCalledTimes(1)
  })

  it('plays nothing with sound effects off', () => {
    renderWithProviders(<Probe kind="finish" label="a" />, { storage: silent() })
    expect(playSound).not.toHaveBeenCalled()
  })
})
