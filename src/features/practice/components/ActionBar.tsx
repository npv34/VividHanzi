import { use, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { ActionBarSlotContext } from '../actionBar.ts'

const tones = {
  neutral: 'bg-surface',
  correct: 'bg-success-soft',
  wrong: 'bg-danger-soft',
}

/** Renders its children in the session frame's bottom bar; in place outside a frame. */
export function ActionBar({ children, tone = 'neutral' }: { children: ReactNode; tone?: keyof typeof tones }) {
  const slot = use(ActionBarSlotContext)
  // overflow-hidden: a verdict sliding in from below must not flash a scrollbar
  const content = <div className={`overflow-hidden border-t border-line px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] ${tones[tone]}`}><div className="mx-auto w-full max-w-xl">{children}</div></div>
  return slot ? createPortal(content, slot) : content
}
