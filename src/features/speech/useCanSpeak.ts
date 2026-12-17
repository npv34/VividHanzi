import { useSyncExternalStore } from 'react'
import { subscribeClips } from './clipPlayer.ts'
import { canSpeak, canSpeakVietnamese, isSpeechStuck, subscribeSpeechStuck } from './speech.ts'

// Chrome lists no voice at first: re-read when the list arrives
// Chrome lists no voice at first, and the settings of the pre-generated files arrive after the start
function subscribe(onChange: () => void): () => void {
  const synth = (globalThis as { speechSynthesis?: SpeechSynthesis }).speechSynthesis
  const offClips = subscribeClips(onChange)
  if (!synth?.addEventListener) return offClips
  synth.addEventListener('voiceschanged', onChange)
  return () => {
    offClips()
    synth.removeEventListener('voiceschanged', onChange)
  }
}

/** Whether the device has a Chinese voice, updated when the browser's voices arrive. */
export function useCanSpeak(): boolean {
  return useSyncExternalStore(subscribe, canSpeak, () => false)
}

/** Like useCanSpeak, for a Vietnamese voice. */
export function useCanSpeakVietnamese(): boolean {
  return useSyncExternalStore(subscribe, canSpeakVietnamese, () => false)
}

/** Whether the browser stopped speaking for good (see isSpeechStuck). */
export function useSpeechStuck(): boolean {
  return useSyncExternalStore(subscribeSpeechStuck, isSpeechStuck, () => false)
}
