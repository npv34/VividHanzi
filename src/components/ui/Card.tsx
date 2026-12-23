import { createContext, use, type ComponentProps, type ReactNode } from 'react'

const BOX = 'rounded-2xl border border-line bg-surface shadow-sm'
const InGroup = createContext(false)

/** A card; inside a CardGroup, one part of it, set apart by a line. */
export function Card({ className = '', ...props }: ComponentProps<'section'>) {
  const grouped = use(InGroup)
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
