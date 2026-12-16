import { useSyncExternalStore } from 'react'
import { canSpeak, canSpeakVietnamese } from './speech.ts'

// Chrome lists no voice at first: re-read when the list arrives
function subscribe(onChange: () => void): () => void {
  const synth = (globalThis as { speechSynthesis?: SpeechSynthesis }).speechSynthesis
  if (!synth?.addEventListener) return () => {}
  synth.addEventListener('voiceschanged', onChange)
  return () => synth.removeEventListener('voiceschanged', onChange)
}

/** Whether the device has a Chinese voice, updated when the browser's voices arrive. */
export function useCanSpeak(): boolean {
  return useSyncExternalStore(subscribe, canSpeak, () => false)
}

/** Like useCanSpeak, for a Vietnamese voice. */
export function useCanSpeakVietnamese(): boolean {
  return useSyncExternalStore(subscribe, canSpeakVietnamese, () => false)
}
