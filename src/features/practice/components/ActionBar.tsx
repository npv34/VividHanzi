import { createContext, use, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

/** undefined outside a SessionFrame; null inside one until its bottom bar is mounted. */
export const ActionBarSlotContext = createContext<HTMLElement | null | undefined>(undefined)

export function useInSessionFrame() {
  return use(ActionBarSlotContext) !== undefined
}

const tones = {
  neutral: 'bg-paper',
  correct: 'bg-success-soft',
  wrong: 'bg-danger-soft',
}

/** Renders its children in the session frame's bottom bar; in place outside a frame. */
export function ActionBar({ children, tone = 'neutral' }: { children: ReactNode; tone?: keyof typeof tones }) {
  const slot = use(ActionBarSlotContext)
  if (slot === null) return null
  const content = <div className={`border-t border-line px-4 py-3 ${tones[tone]}`}>{children}</div>
  return slot ? createPortal(content, slot) : content
}
