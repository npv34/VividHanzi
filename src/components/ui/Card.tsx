import { createContext, use, type ComponentProps, type ReactNode } from 'react'

const BOX = 'rounded-2xl border border-line bg-surface shadow-sm'
const InGroup = createContext(false)
/** In a full-screen session the screen is the card: no box around what is asked. */
export const BareCards = createContext(false)

/** A card; inside a CardGroup, one part of it, set apart by a line. */
export function Card({ className = '', ...props }: ComponentProps<'section'>) {
  const grouped = use(InGroup)
  if (use(BareCards)) return <section className={`w-full ${className}`} {...props} />
  return <section className={`${grouped ? 'p-4 sm:p-6' : `${BOX} p-4 sm:p-6`} ${className}`} {...props} />
}

/** Cards that belong together (account, classes, level) as one card with lines between them, not as equals of the rest. */
export function CardGroup({ children }: { children: ReactNode }) {
  return (
    <div className={`${BOX} divide-y divide-line empty:hidden`}>
      <InGroup value>{children}</InGroup>
    </div>
  )
}
