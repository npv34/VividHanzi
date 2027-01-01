import { useEffect, useMemo, useRef, useState } from 'react'
import { stopSpeaking } from '../../speech/speech.ts'
import { useVoiceRecording } from '../../speech/useVoiceRecording.ts'

/** The learner's last recording, to hear it. */
export type OwnVoice = { playing: boolean; play: () => void; pause: () => void }

/** The learner's recording and how to hear it, for PronunciationPractice and SpeakStep. Neither playback nor the model voice ends up in a recording. */
export function useOwnVoice() {
  const playback = useRef<HTMLAudioElement>(undefined)
  const [playing, setPlaying] = useState(false)
  const pause = () => playback.current?.pause()
  const rec = useVoiceRecording(pause)
  const audioUrl = useMemo(() => rec.blob && URL.createObjectURL(rec.blob), [rec.blob])
  useEffect(
    () => () => {
      if (audioUrl) URL.revokeObjectURL(audioUrl)
      playback.current?.pause()
    },
    [audioUrl],
  )
  const play = () => {
    pause()
    stopSpeaking()
    // Made during the tap: iOS only plays sound started from one
    const audio = new Audio(audioUrl)
    playback.current = audio
    const done = () => setPlaying(false)
    audio.addEventListener('ended', done)
    audio.addEventListener('pause', done)
    setPlaying(true)
    void audio.play().catch(done)
  }
  const ownVoice: OwnVoice | undefined = audioUrl === undefined ? undefined : { playing, play, pause }
  return { rec, ownVoice, pause }
}
