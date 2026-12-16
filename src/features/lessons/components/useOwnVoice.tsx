import { useEffect, useMemo, useRef } from 'react'
import { t } from '../../../i18n/index.ts'
import { PlayIcon } from '../../speech/icons.tsx'
import { stopSpeaking } from '../../speech/speech.ts'
import { useVoiceRecording } from '../../speech/useVoiceRecording.ts'

/** The learner's recording and the button to hear it, for PronunciationPractice. Neither playback nor the model voice ends up in a recording. */
export function useOwnVoice() {
  const playback = useRef<HTMLAudioElement>(undefined)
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
    playback.current = new Audio(audioUrl)
    void playback.current.play().catch(() => {})
  }
  const ownVoice = audioUrl && (
    <button
      type="button"
      className="flex size-12 items-center justify-center rounded-full border border-line bg-surface"
      aria-label={t('lesson.speak.playMine')}
      title={t('lesson.speak.playMine')}
      onClick={play}
    >
      <PlayIcon />
    </button>
  )
  return { rec, ownVoice, pause }
}
