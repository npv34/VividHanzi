import { startTransition, useState, type ReactNode } from 'react'
import { isCheckInDue, markCheckInShown } from './checkIn.ts'
import { CheckInScreen } from './components/CheckInScreen.tsx'
import { useProgress } from './progressContext.ts'

/**
 * Once a day, the check-in between the end of a session and where the learner
 * goes next. Leaving through `leave` shows `screen` first when it is due; its
 * button then does what was asked. `enabled` false: never (a preview).
 */
export function useCheckIn(enabled = true): { screen: ReactNode | null; leave: (action: () => void) => void } {
  const { activity } = useProgress().progress
  const [pending, setPending] = useState<{ today: Date; action: () => void } | null>(null)
  const leave = (action: () => void) => {
    const today = new Date()
    if (!enabled || !isCheckInDue(activity, today)) return action()
    markCheckInShown(today)
    setPending({ today, action })
  }
  const proceed = () => {
    // The action may stay on this page. In a transition, like the router's navigation: otherwise the
    // summary would come back, with its sound, until the next page is ready
    startTransition(() => setPending(null))
    pending?.action()
  }
  return { screen: pending && <CheckInScreen today={pending.today} onContinue={proceed} />, leave }
}
