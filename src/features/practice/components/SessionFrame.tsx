import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Button } from '../../../components/ui/Button.tsx'
import { Kbd } from '../../../components/ui/Kbd.tsx'
import { ProgressBar } from '../../../components/ui/ProgressBar.tsx'
import { t } from '../../../i18n/index.ts'
import { DictionaryPanel } from '../../dictionary/components/DictionaryPanel.tsx'
import { getStudyItemId, type StudyItem } from '../../dictionary/studyItem.ts'
import { ShortcutsEnabledContext, useSessionShortcuts } from '../shortcuts.ts'
import { ActionBarSlotContext } from '../actionBar.ts'

type SessionFrameProps = {
  /** Progress text, e.g. "Card 3 of 10". */
  progressText: string
  value: number
  max: number
  /** Still loading: the progress text is only for screen readers. */
  loading?: boolean
  /** A short count shown on the right, e.g. "3/12"; the progress text is then for screen readers only. */
  count?: string
  /** The ✕ button: leaves the session (answers are already saved). */
  onExit: () => void
  /** Undoes the last answer; without it (nothing answered yet) there is no Undo button. */
  onUndo?: () => void
  /** Shown at the top of the middle part, e.g. a "no voice" note. */
  notice?: ReactNode
  /** The content receives `lookUp` to open an item's entry in the panel. */
  children: (lookUp: (item: StudyItem) => void) => ReactNode
}

/** Undo with Backspace, which no exercise uses; off while the dictionary is open. */
function UndoButton({ onUndo }: { onUndo: () => void }) {
  useSessionShortcuts({ Backspace: onUndo })
  return (
    <Button
      variant="secondary"
      className="min-h-11 min-w-11 px-3 py-1.5 text-sm"
      aria-keyshortcuts="Backspace"
      title={t('practice.backHint')}
      onClick={onUndo}
    >
      {t('session.undo')} <Kbd>⌫</Kbd>
    </Button>
  )
}

/**
 * What Learn, Study and lesson sessions share: a full-screen frame with a fixed
 * top bar (exit, progress, undo), a scrolling middle and a bottom bar that
 * `ActionBar` fills. A look-up opens the dictionary panel on top of the session:
 * the content stays mounted underneath, with its state, and on close all is as it was.
 */
export function SessionFrame({ progressText, value, max, loading = false, count, onExit, onUndo, notice, children }: SessionFrameProps) {
  // `opener`: the look-up button that opened the panel gets focus back on close
  const [dictionaryOpen, setDictionaryOpen] = useState<{ item: StudyItem; opener: HTMLElement | null }>()
  const [actionSlot, setActionSlot] = useState<HTMLElement | null>(null)
  const frameRef = useRef<HTMLDivElement>(null)
  const bodyRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (bodyRef.current) bodyRef.current.scrollTop = 0
  }, [value, progressText])

  // Focus must not stray into the navigation under the session: everything else is inert
  useEffect(() => {
    const others = [...document.body.children].filter((el) => el !== frameRef.current && !el.hasAttribute('inert'))
    others.forEach((el) => el.setAttribute('inert', ''))
    // The launching button just went inert: focus the dialog so it is announced (unless a child already took focus)
    if (!frameRef.current?.contains(document.activeElement)) frameRef.current?.focus()
    return () => others.forEach((el) => el.removeAttribute('inert'))
  }, [])

  const closeDictionary = () => {
    dictionaryOpen?.opener?.focus()
    setDictionaryOpen(undefined)
  }
  const lookUp = (item: StudyItem) => {
    setDictionaryOpen({ item, opener: document.activeElement instanceof HTMLElement ? document.activeElement : null })
  }
  // With the dictionary open on desktop, the session moves to the left so both are visible
  const shift = dictionaryOpen ? 'md:pr-[28rem]' : ''

  return createPortal(
    <div
      ref={frameRef}
      role="dialog"
      tabIndex={-1}
      aria-modal="true"
      aria-label={progressText}
      className="fixed inset-0 z-30 flex h-dvh flex-col bg-paper outline-none"
    >
      {/* The shortcuts (Undo included) are off while the dictionary is open */}
      <ShortcutsEnabledContext value={dictionaryOpen === undefined}>
        <ActionBarSlotContext value={actionSlot ?? undefined}>
          <div className={`flex shrink-0 flex-col gap-2 px-4 pt-3 ${shift}`}>
            <div className="mx-auto flex w-full max-w-xl items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Button variant="secondary" className="min-h-11 min-w-11 px-3 py-1.5 text-sm" aria-label={t('session.exit')} title={t('session.exit')} onClick={onExit}>
                  <span aria-hidden="true">✕</span>
                </Button>
                <p className={loading || count !== undefined ? 'sr-only' : 'text-sm text-ink-muted'} aria-live="polite">
                  {progressText}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {count !== undefined && !loading && (
                  <span aria-hidden="true" className="text-sm font-medium text-ink-muted tabular-nums">
                    {count}
                  </span>
                )}
                {onUndo && <UndoButton onUndo={onUndo} />}
              </div>
            </div>
            <div className="mx-auto w-full max-w-xl">
              <ProgressBar value={value} max={max} label={progressText} />
            </div>
          </div>
          <div ref={bodyRef} data-testid="session-body" className={`min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-3 sm:py-4 ${shift}`}>
            <div className="mx-auto flex w-full max-w-xl flex-col gap-3 sm:gap-4">
              {notice}
              {/* children wait for the bottom bar, so an ActionBar can take focus on mount */}
              {actionSlot && children(lookUp)}
            </div>
          </div>
          <div
            ref={setActionSlot}
            data-testid="action-bar"
            className={`max-h-[40dvh] shrink-0 overflow-y-auto overscroll-contain ${shift}`}
          />
        </ActionBarSlotContext>
      </ShortcutsEnabledContext>
      {dictionaryOpen && (
        <DictionaryPanel
          // key: looking up another item opens its entry even if the panel was already open
          key={getStudyItemId(dictionaryOpen.item)}
          initialItem={dictionaryOpen.item}
          onClose={closeDictionary}
        />
      )}
    </div>,
    document.body,
  )
}
