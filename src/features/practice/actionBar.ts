import { createContext, use } from 'react'

/** The bottom bar element of the nearest SessionFrame; undefined outside one. */
export const ActionBarSlotContext = createContext<HTMLElement | undefined>(undefined)

export function useInSessionFrame() {
  return use(ActionBarSlotContext) !== undefined
}
