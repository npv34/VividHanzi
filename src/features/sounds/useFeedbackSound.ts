import { useEffect, useRef } from 'react'
import { useSettings } from '../settings/settingsContext.ts'
import { playSound, type SoundKind } from './sounds.ts'

/** Plays `kind` once when the component appears, unless sound effects are off. */
export function useFeedbackSound(kind: SoundKind): void {
  const { soundEffects } = useSettings().settings
  // Read through a ref: turning sounds on while a verdict is shown must not play it late
  const enabled = useRef(soundEffects)
  useEffect(() => {
    enabled.current = soundEffects
  }, [soundEffects])
  useEffect(() => {
    if (enabled.current) playSound(kind)
  }, [kind])
}
