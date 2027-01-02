import { createContext, use } from 'react'

/** The bottom bar element of the nearest SessionFrame; undefined outside one. */
export const ActionBarSlotContext = createContext<HTMLElement | undefined>(undefined)

export function useInSessionFrame() {
  return use(ActionBarSlotContext) !== undefined
}

/** Passes over the questions to hear ("I can't listen now"); undefined where the current one is not by ear. */
export const SkipListeningContext = createContext<(() => void) | undefined>(undefined)
