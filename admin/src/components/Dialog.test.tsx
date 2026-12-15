import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { Dialog } from './Dialog.tsx'

function Harness({ onClose = () => {} }: { onClose?: () => void }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button onClick={() => setOpen(true)}>Mở</button>
      <Dialog title="Hộp" open={open} onClose={() => (onClose(), setOpen(false))}>
        <input aria-label="Một" />
        <button>Hai</button>
      </Dialog>
    </>
  )
}

describe('Dialog', () => {
  it('moves focus in, traps Tab, and returns focus on Escape', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    render(<Harness onClose={onClose} />)
    const opener = screen.getByRole('button', { name: 'Mở' })
    await user.click(opener)
    expect(screen.getByRole('dialog', { name: 'Hộp' })).toHaveAttribute('aria-modal', 'true')
    expect(screen.getByLabelText('Một')).toHaveFocus()
    await user.tab()
    expect(screen.getByRole('button', { name: 'Hai' })).toHaveFocus()
    await user.tab()
    expect(screen.getByLabelText('Một')).toHaveFocus()
    await user.tab({ shift: true })
    expect(screen.getByRole('button', { name: 'Hai' })).toHaveFocus()
    await user.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(opener).toHaveFocus()
  })

  it('closes on a backdrop click only', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    render(
      <Dialog title="Hộp" open onClose={onClose}>
        <button>Hai</button>
      </Dialog>,
    )
    await user.click(screen.getByRole('dialog'))
    expect(onClose).not.toHaveBeenCalled()
    await user.click(screen.getByTestId('dialog-backdrop'))
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('does not close when a drag starts inside and ends on the backdrop', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    render(
      <Dialog title="Hộp" open onClose={onClose}>
        <input aria-label="Ô" />
      </Dialog>,
    )
    await user.pointer({ keys: '[MouseLeft>]', target: screen.getByLabelText('Ô') })
    await user.pointer({ keys: '[/MouseLeft]', target: screen.getByTestId('dialog-backdrop') })
    expect(onClose).not.toHaveBeenCalled()
  })

  it('keeps Escape and Tab inside after a click on non-focusable content', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    render(<Harness onClose={onClose} />)
    await user.click(screen.getByRole('button', { name: 'Mở' }))
    await user.click(screen.getByRole('heading', { name: 'Hộp' }))
    await user.tab()
    expect(screen.getByRole('dialog').contains(document.activeElement)).toBe(true)
    await user.click(screen.getByRole('heading', { name: 'Hộp' }))
    await user.tab({ shift: true })
    expect(screen.getByRole('dialog').contains(document.activeElement)).toBe(true)
    await user.click(screen.getByRole('heading', { name: 'Hộp' }))
    await user.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('skips a disabled first element, and keeps the focus in from a heading', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    render(
      <>
        <button>Ngoài</button>
        <Dialog title="Hộp" open onClose={onClose}>
          <input aria-label="Khoá" disabled />
          <p tabIndex={-1}>Đầu</p>
          <button>Hai</button>
          <button>Ba</button>
        </Dialog>
      </>,
    )
    expect(screen.getByRole('button', { name: 'Hai' })).toHaveFocus()
    screen.getByText('Đầu').focus()
    await user.tab({ shift: true })
    expect(screen.getByRole('button', { name: 'Ba' })).toHaveFocus()
    screen.getByText('Đầu').focus()
    await user.tab()
    expect(screen.getByRole('button', { name: 'Hai' })).toHaveFocus()
    await user.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalled()
  })

  it('takes the focus itself when nothing in it can', () => {
    render(<Dialog title="Hộp" open onClose={() => {}}><button disabled>Chờ</button></Dialog>)
    expect(screen.getByRole('dialog')).toHaveFocus()
  })
})
