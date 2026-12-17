import { useEffect, useMemo, useRef, useState } from 'react'
import { t } from '../../../i18n/index.ts'
import { PlayIcon, StopIcon } from '../../speech/icons.tsx'
import { stopSpeaking } from '../../speech/speech.ts'
import { useVoiceRecording } from '../../speech/useVoiceRecording.ts'

/** The learner's recording and the button to hear it, for PronunciationPractice. Neither playback nor the model voice ends up in a recording. */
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
  const ownVoice = audioUrl && (
    <button
      type="button"
      className={`flex size-12 items-center justify-center rounded-full border ${playing ? 'border-accent bg-accent-soft text-accent-strong' : 'border-line bg-surface'}`}
      aria-label={t(playing ? 'lesson.stopListening' : 'lesson.speak.playMine')}
      title={t(playing ? 'lesson.stopListening' : 'lesson.speak.playMine')}
      onClick={playing ? pause : play}
    >
      {playing ? <StopIcon /> : <PlayIcon />}
    </button>
  )
  return { rec, ownVoice, pause }
}
