import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { ActionBar } from './ActionBar.tsx'
import { SessionFrame } from './SessionFrame.tsx'

describe('ActionBar', () => {
  it('extends the tone into the safe area at the bottom', () => {
    render(
      <SessionFrame progressText="p" value={0} max={1} onExit={() => {}}>
        {() => (
          <ActionBar tone="correct">
            <button type="button">Go</button>
          </ActionBar>
        )}
      </SessionFrame>,
    )
    const bar = screen.getByRole('button', { name: 'Go' }).parentElement!.parentElement!
    expect(bar).toHaveClass('bg-success-soft', 'pb-[calc(0.75rem+env(safe-area-inset-bottom))]')
    expect(screen.getByTestId('action-bar').className).not.toContain('safe-area-inset-bottom')
  })

  it('renders in place outside a session frame', () => {
    render(
      <div data-testid="here">
        <ActionBar>
          <button type="button">Check</button>
        </ActionBar>
      </div>,
    )
    expect(screen.getByTestId('here')).toContainElement(screen.getByRole('button', { name: 'Check' }))
  })
})
