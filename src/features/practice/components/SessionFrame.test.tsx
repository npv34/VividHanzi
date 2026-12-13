import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ActionBar } from './ActionBar.tsx'
import { SessionFrame } from './SessionFrame.tsx'

function renderFrame(props: Partial<React.ComponentProps<typeof SessionFrame>> = {}, value = 1) {
  const ui = (v: number) => (
    <SessionFrame progressText="Card 1 of 3" value={v} max={3} onExit={() => {}} {...props}>
      {() => (
        <>
          <p>content</p>
          <ActionBar>
            <button type="button">Check</button>
          </ActionBar>
        </>
      )}
    </SessionFrame>
  )
  const result = render(ui(value))
  return { ...result, rerenderValue: (v: number) => result.rerender(ui(v)) }
}

describe('SessionFrame', () => {
  it('is a full-screen dialog', () => {
    renderFrame()
    expect(screen.getByRole('dialog', { name: 'Card 1 of 3' })).toHaveAttribute('aria-modal', 'true')
  })

  it('calls onExit from the Exit button', async () => {
    const onExit = vi.fn()
    renderFrame({ onExit })
    await userEvent.click(screen.getByRole('button', { name: 'Exit' }))
    expect(onExit).toHaveBeenCalled()
  })

  it('shows Undo only with onUndo', async () => {
    const onUndo = vi.fn()
    const { unmount } = renderFrame()
    expect(screen.queryByRole('button', { name: /Undo/ })).toBeNull()
    unmount()
    renderFrame({ onUndo })
    await userEvent.click(screen.getByRole('button', { name: /Undo/ }))
    expect(onUndo).toHaveBeenCalled()
  })

  it('puts the ActionBar content in the bottom bar, not the middle', () => {
    renderFrame()
    const button = screen.getByRole('button', { name: 'Check' })
    expect(screen.getByTestId('action-bar')).toContainElement(button)
    expect(screen.getByTestId('session-body')).not.toContainElement(button)
  })

  it('shows the notice at the top of the middle', () => {
    renderFrame({ notice: <p>no voice</p> })
    expect(screen.getByTestId('session-body').firstElementChild).toHaveTextContent('no voice')
  })

  it('scrolls the middle to the top when value changes', () => {
    const { rerenderValue } = renderFrame()
    const body = screen.getByTestId('session-body')
    body.scrollTop = 50
    act(() => rerenderValue(2))
    expect(body.scrollTop).toBe(0)
  })
})
