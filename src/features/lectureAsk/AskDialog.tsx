import { useEffect, useRef, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { Button } from '../../components/ui/Button.tsx'
import { TeacherIcon } from '../../components/ui/icons.tsx'
import { t } from '../../i18n/index.ts'

/** Within this many pixels of the end, the learner is reading the newest message. */
const NEAR_END = 40

type AskDialogProps = {
  /** Gets the focus back on close. */
  opener: RefObject<HTMLElement | null>
  /** Under the title: questions left. */
  subtitle?: string | undefined
  onClose: () => void
  children: ReactNode
  footer: ReactNode
}

/** A full-screen chat over the lesson: top bar, scrolling messages, and a bottom bar that stays above the phone's keyboard. */
export function AskDialog({ opener, subtitle, onClose, children, footer }: AskDialogProps) {
  const root = useRef<HTMLDivElement>(null)
  const messages = useRef<HTMLDivElement>(null)
  const close = useRef(onClose)
  useEffect(() => {
    close.current = onClose
  }, [onClose])

  useEffect(() => {
    const others = [...document.body.children].filter((el) => el !== root.current && !el.hasAttribute('inert'))
    const back = opener.current
    others.forEach((el) => el.setAttribute('inert', ''))
    if (!root.current?.contains(document.activeElement)) root.current?.focus()
    // The lesson listens on document for 1-4, Enter and Space: no key gets there while this is open
    const onKeyDown = (event: KeyboardEvent) => {
      event.stopPropagation()
      // 229: Safari's key that ends an input method composition
      if (event.key === 'Escape' && !event.isComposing && event.keyCode !== 229) close.current()
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => {
      window.removeEventListener('keydown', onKeyDown, true)
      others.forEach((el) => el.removeAttribute('inert'))
      back?.focus()
      // The opener may be gone (asking was switched off): stay in the lesson under the chat
      if (document.activeElement !== back) document.querySelector<HTMLElement>('[role="dialog"][aria-modal="true"]')?.focus()
    }
  }, [opener])

  useEffect(() => {
    if (messages.current) messages.current.scrollTop = messages.current.scrollHeight
  }, [])

  // A phone's keyboard covers the page without resizing it: follow the part that is still visible
  useEffect(() => {
    const view = window.visualViewport
    if (!view) return
    const fit = () => {
      const list = messages.current
      if (!root.current || !list) return
      const atEnd = list.scrollHeight - list.scrollTop - list.clientHeight < NEAR_END
      // Zooming shrinks the view too: times scale, only the keyboard counts. Zoomed in, the learner pans freely
      root.current.style.height = `${view.height * view.scale}px`
      if (view.scale < 1.01) root.current.style.top = `${view.offsetTop}px`
      // The keyboard takes its room from the bottom: the newest message would end up behind it
      if (atEnd) list.scrollTop = list.scrollHeight
    }
    fit()
    view.addEventListener('resize', fit)
    view.addEventListener('scroll', fit)
    return () => {
      view.removeEventListener('resize', fit)
      view.removeEventListener('scroll', fit)
    }
  }, [])

  // The focused control can go away (the form, at a limit)
  useEffect(() => {
    if (document.activeElement === document.body) root.current?.focus()
  })

  return createPortal(
    <div ref={root} role="dialog" aria-modal="true" aria-label={t('lesson.ask.button')} tabIndex={-1} className="fixed inset-x-0 top-0 z-50 flex h-dvh flex-col bg-paper outline-none">
      <header className="shrink-0 border-b border-line bg-surface px-4 pt-[calc(0.5rem+env(safe-area-inset-top))] pb-2">
        <div className="mx-auto flex max-w-2xl items-center gap-3">
          <span aria-hidden="true" className="flex size-11 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent-strong">
            <TeacherIcon className="size-6" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="font-semibold">{t('lesson.ask.teacher')}</h2>
            {subtitle && <p className="text-sm text-ink-muted">{subtitle}</p>}
          </div>
          <Button variant="secondary" className="min-h-11 min-w-11 px-3" onClick={onClose}>
            <span aria-hidden="true">✕ </span>
            {t('lesson.ask.close')}
          </Button>
        </div>
      </header>
      <div ref={messages} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4">
        <div className="mx-auto flex max-w-2xl flex-col gap-4">{children}</div>
      </div>
      <footer className="shrink-0 border-t border-line bg-surface px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
        <div className="mx-auto flex max-w-2xl flex-col gap-2">{footer}</div>
      </footer>
    </div>,
    document.body,
  )
}
