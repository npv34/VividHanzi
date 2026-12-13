import { useRef, useState } from 'react'
import { useSessionShortcuts, type Shortcuts } from '../shortcuts.ts'

/**
 * Pick, then Check: a tap (or keys 1-4) only picks an option, and `check`
 * grades the pick once. Enter checks; once checked, Enter or Space continue.
 * Shortcuts skip Enter and Space on a focused button (the browser presses it),
 * so with focus on "Continue" nothing runs twice.
 */
export function useCheckedChoice(count: number, onGrade: (index: number) => void, onContinue: () => void) {
  const [selected, setSelected] = useState<number | null>(null)
  const [checked, setChecked] = useState(false)
  // Refs as well: two quick presses can both run before React re-renders
  const selectedRef = useRef<number | null>(null)
  const checkedRef = useRef(false)

  const select = (index: number) => {
    if (checkedRef.current) return
    selectedRef.current = index
    setSelected(index)
  }
  const check = () => {
    const index = selectedRef.current
    if (index === null || checkedRef.current) return
    checkedRef.current = true
    setChecked(true)
    onGrade(index)
  }

  const shortcuts: Shortcuts = checked
    ? { Enter: onContinue, ' ': onContinue }
    : { ...Object.fromEntries(Array.from({ length: count }, (_, index) => [String(index + 1), () => select(index)])), Enter: check }
  useSessionShortcuts(shortcuts)

  return { selected, checked, select, check }
}
