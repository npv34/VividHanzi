import { useEffect, useId, useRef, type KeyboardEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

const FOCUSABLE = 'button:not(:disabled), a[href], input:not(:disabled)'

type ModalDialogProps = {
  title: string
  /** Escape or a tap on the backdrop; without it the question must be answered with one of its buttons. */
  onClose?: () => void
  /** On a phone, up from the bottom, within reach of the thumb. */
  sheet?: boolean
  children: ReactNode
}

/**
 * A question over the page. Focus starts on its first control (put the safe answer first), stays inside,
 * and goes back to what opened it.
 */
export function ModalDialog({ title, onClose, sheet = false, children }: ModalDialogProps) {
  const root = useRef<HTMLDivElement>(null)
  const titleId = useId()

  useEffect(() => {
    const opener = document.activeElement
    const others = [...document.body.children].filter((el) => el !== root.current && !el.hasAttribute('inert'))
    others.forEach((el) => el.setAttribute('inert', ''))
    root.current?.querySelector<HTMLElement>(FOCUSABLE)?.focus()
    return () => {
      others.forEach((el) => el.removeAttribute('inert'))
      if (opener instanceof HTMLElement) opener.focus()
    }
  }, [])

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') return onClose?.()
    if (event.key !== 'Tab') return
    const items = [...root.current!.querySelectorAll<HTMLElement>(FOCUSABLE)]
    if (document.activeElement !== (event.shiftKey ? items[0] : items.at(-1))) return
    event.preventDefault()
    ;(event.shiftKey ? items.at(-1) : items[0])?.focus()
  }

  return createPortal(
    <div ref={root} className={`fixed inset-0 z-50 flex justify-center bg-backdrop ${sheet ? 'items-end sm:items-center sm:p-4' : 'items-center p-4'}`} onKeyDown={onKeyDown} onClick={(event) => event.target === event.currentTarget && onClose?.()}>
      <div role="dialog" aria-modal="true" aria-labelledby={titleId} className={`flex max-h-full w-full max-w-md flex-col gap-4 overflow-y-auto border border-line bg-surface p-5 shadow-xl ${sheet ? 'anim-up rounded-t-3xl pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:rounded-2xl' : 'rounded-2xl'}`}>
        <h2 id={titleId} className="text-xl font-semibold">
          {title}
        </h2>
        {children}
      </div>
    </div>,
    document.body,
  )
}
