import { useEffect, useRef, useState, type ReactNode } from 'react'
import { t } from '../../i18n/index.ts'
import { StopIcon } from './icons.tsx'
import { textLanguage } from '../../languages/script.ts'
import { speakMixed, stopSpeaking } from './speech.ts'
import { SpeakerIcon } from './SpeakerIcon.tsx'

type SpeakButtonProps = {
  text: string
  rate?: number
  label: string
  className: string
  slow?: boolean
  disabled?: boolean
  /** Beside the icon: a word, or the rate. */
  children?: ReactNode
}

/** Reads `text` in its language (Chinese or Korean): the files made for it, else the device's voice. While it is heard the button shows Stop, and a tap stops it. */
export function SpeakButton({ text, rate, label, className, slow = false, disabled = false, children }: SpeakButtonProps) {
  const [playing, setPlaying] = useState(false)
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  return (
    <button
      type="button"
      disabled={disabled}
      aria-label={playing ? t('lesson.stopListening') : label}
      className={`${className} ${playing ? 'border-accent! bg-accent-soft! text-accent-strong!' : ''}`}
      onClick={() => {
        if (playing) return stopSpeaking()
        setPlaying(true)
        // Ends however it ends: read to the end, cut by another voice or a stop, or never heard
        speakMixed([{ lang: textLanguage(text), text, ...(rate !== undefined && { rate }) }], () => mounted.current && setPlaying(false))
      }}
    >
      {playing ? <StopIcon /> : <SpeakerIcon slow={slow} />}
      {children}
    </button>
  )
}
