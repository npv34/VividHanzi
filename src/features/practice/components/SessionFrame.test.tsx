import { useEffect, useRef } from 'react'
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

  it('shows the exit button as a bare ✕, still named Exit', () => {
    renderFrame()
    expect(screen.getByRole('button', { name: 'Exit' })).toHaveTextContent(/^✕$/)
  })

  it('shows only the short count on the right when given one, the long progress for screen readers', () => {
    renderFrame({ count: '3/12' })
    expect(screen.getByText('3/12')).toBeVisible()
    expect(screen.getByText('Card 1 of 3')).toHaveClass('sr-only')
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

  it('makes everything outside inert while mounted, and restores it after', () => {
    const { unmount } = render(<a href="/x">Nav</a>)
    const nav = screen.getByText('Nav')
    const { unmount: unmountFrame } = render(
      <SessionFrame progressText="p" value={0} max={1} onExit={() => {}}>
        {() => null}
      </SessionFrame>,
    )
    expect(nav.closest('[inert]')).not.toBeNull()
    expect(screen.getByRole('dialog').closest('[inert]')).toBeNull()
    unmountFrame()
    expect(nav.closest('[inert]')).toBeNull()
    unmount()
  })

  it('keeps focus set by a child effect on a button inside ActionBar', () => {
    function Focuser() {
      const ref = useRef<HTMLButtonElement>(null)
      useEffect(() => ref.current?.focus(), [])
      return (
        <ActionBar>
          <button ref={ref} type="button">
            Go
          </button>
        </ActionBar>
      )
    }
    render(
      <SessionFrame progressText="p" value={0} max={1} onExit={() => {}}>
        {() => <Focuser />}
      </SessionFrame>,
    )
    expect(screen.getByRole('button', { name: 'Go' })).toHaveFocus()
  })

  it('focuses the dialog on open, so screen readers announce it', () => {
    renderFrame()
    expect(screen.getByRole('dialog')).toHaveFocus()
    // (the frame's own children have no autofocus here)
    expect(screen.getByRole('dialog')).toHaveAttribute('tabindex', '-1')
  })

  it('does not steal focus from a child that focused its own button', () => {
    function Focuser() {
      const ref = useRef<HTMLButtonElement>(null)
      useEffect(() => ref.current?.focus(), [])
      return <button ref={ref} type="button">Go</button>
    }
    render(
      <SessionFrame progressText="p" value={0} max={1} onExit={() => {}}>
        {() => <Focuser />}
      </SessionFrame>,
    )
    expect(screen.getByRole('button', { name: 'Go' })).toHaveFocus()
  })

  it('lays out as a flex column: scrolling middle, separate bottom row', () => {
    renderFrame()
    expect(screen.getByTestId('session-body')).toHaveClass('min-h-0', 'flex-1', 'overflow-y-auto')
    const bar = screen.getByTestId('action-bar')
    expect(bar).toHaveClass('shrink-0')
    expect(bar.className).not.toMatch(/sticky|absolute|fixed/)
    expect(bar.parentElement).toBe(screen.getByRole('dialog'))
    expect(screen.getByRole('dialog')).toHaveClass('flex', 'flex-col')
  })

  it('has 44px top-bar buttons', () => {
    renderFrame()
    expect(screen.getByRole('button', { name: /Exit/ })).toHaveClass('min-h-11', 'min-w-11')
  })
})
