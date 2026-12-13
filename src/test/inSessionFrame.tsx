import type { ReactNode } from 'react'
import { SessionFrame } from '../features/practice/components/SessionFrame.tsx'

/** Puts a question in a session frame, so its ActionBar lands in the bottom bar (`action-bar`). */
export function inSessionFrame(ui: ReactNode) {
  return (
    <SessionFrame progressText="Card 1 of 1" value={0} max={1} onExit={() => {}}>
      {() => ui}
    </SessionFrame>
  )
}
