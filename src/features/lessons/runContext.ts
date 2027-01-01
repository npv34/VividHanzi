import { createContext } from 'react'

/** Right answers in a row before the current step; undefined where a run is not praised (tests, free practice). */
export const RunContext = createContext<number | undefined>(undefined)
