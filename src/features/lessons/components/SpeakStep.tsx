import { useEffect, useRef, useState } from 'react'
import { Button } from '../../../components/ui/Button.tsx'
import { ActionBar } from '../../practice/components/ActionBar.tsx'
import { Card } from '../../../components/ui/Card.tsx'
import { HanziText } from '../../../components/ui/HanziText.tsx'
import { t } from '../../../i18n/index.ts'
import type { LessonSentence } from '../../content/course.ts'
import { pickLocalized } from '../../content/localized.ts'
import { useSettings } from '../../settings/settingsContext.ts'
import { startRecording, type Recording } from '../../speech/recorder.ts'
import { speakLines, stopSpeaking } from '../../speech/speech.ts'
import { useCanSpeak } from '../../speech/useCanSpeak.ts'
import { SpeakButtons } from './SpeakButtons.tsx'
import { ToneCheck } from './ToneCheck.tsx'

/** Longest recording: a lesson sentence takes a few seconds. */
const MAX_RECORD_MS = 15_000

type Phase = 'idle' | 'starting' | 'recording'

/**
 * Say a sentence: listen to the model, record yourself, play both back. The
 * recording can be checked tone by tone on the device (ToneCheck); it is not graded.
 */
export function SpeakStep({ sentence, onContinue }: { sentence: LessonSentence; onContinue: () => void }) {
  const { meaningLanguage } = useSettings().settings
  const canSpeak = useCanSpeak()
  const [phase, setPhase] = useState<Phase>('idle')
  const [audioUrl, setAudioUrl] = useState<string>()
  const [micBlocked, setMicBlocked] = useState(false)
  const [blob, setBlob] = useState<Blob>()
  const recording = useRef<Recording>(undefined)
  const playback = useRef<HTMLAudioElement>(undefined)
  const left = useRef(false)

  const text = sentence.words.map((word) => word.text).join('')
  const pinyin = sentence.words.flatMap((word) => (word.pinyin ? [word.pinyin] : [])).join(' ')
  const translation = pickLocalized(sentence.translation, meaningLanguage)

  // Leaving the step: release the microphone, the recognition, the playback and the voice
  useEffect(
    () => () => {
      left.current = true
      void recording.current?.stop()
      playback.current?.pause()
      stopSpeaking()
    },
    [],
  )
  useEffect(
    () => () => {
      if (audioUrl) URL.revokeObjectURL(audioUrl)
    },
    [audioUrl],
  )

  const record = async () => {
    // Neither the model voice nor the last playback must end up in the recording
    stopSpeaking()
    playback.current?.pause()
    setMicBlocked(false)
    setPhase('starting')
    try {
      const started = await startRecording(MAX_RECORD_MS)
      // The learner left while the microphone was opening: close it right away
      if (left.current) return void started.stop()
      recording.current = started
      setPhase('recording')
    } catch {
      if (left.current) return
      setMicBlocked(true)
      setPhase('idle')
    }
  }
  const stop = async () => {
    const recorded = await recording.current?.stop()
    recording.current = undefined
    setPhase('idle')
    setBlob(recorded)
    if (recorded) setAudioUrl(URL.createObjectURL(recorded))
  }
  /** The element is made during the tap: iOS only lets a page play sound it started from a tap. */
  const prepare = () => {
    playback.current?.pause()
    const audio = new Audio(audioUrl)
    playback.current = audio
    return audio
  }
  const playMine = () => void prepare().play().catch(() => {})
  const compare = () => {
    const audio = prepare()
    // Unlock it now, silently, so it may play after the model voice ends
    audio.muted = true
    const primed = audio
      .play()
      .then(() => {
        audio.pause()
        audio.currentTime = 0
      })
      .catch(() => {})
      .finally(() => {
        audio.muted = false
      })
    // Only when the model voice was read to the end: not cut by Record, Check, another voice or leaving
    speakLines([{ text, speaker: 'model' }], (completed) => {
      if (completed && !left.current && playback.current === audio) void primed.then(() => audio.play().catch(() => {}))
    })
  }
  return (
    <Card className="flex flex-col gap-4">
      <div className="flex flex-col items-center gap-2 text-center">
        <h2 className="text-lg text-ink-muted">{t('lesson.speak.title')}</h2>
        <p className="text-3xl">
          <HanziText>{text}</HanziText>
        </p>
        {pinyin && <p className="text-lg text-accent-strong">{pinyin}</p>}
        <p>{translation}</p>
        <SpeakButtons text={text} />
      </div>

      <div className="flex flex-wrap justify-center gap-2">
        {phase === 'recording' ? (
          <Button className="min-h-11" onClick={() => void stop()}>
            {t('lesson.speak.stop')}
          </Button>
        ) : (
          <Button className="min-h-11" variant="secondary" disabled={phase !== 'idle'} onClick={() => void record()}>
            {t('lesson.speak.record')}
          </Button>
        )}
        {audioUrl && phase === 'idle' && (
          <>
            <Button className="min-h-11" variant="secondary" onClick={playMine}>
              {t('lesson.speak.playMine')}
            </Button>
            {canSpeak && (
              <Button className="min-h-11" variant="secondary" onClick={compare}>
                {t('lesson.speak.compare')}
              </Button>
            )}
          </>
        )}
      </div>
      {micBlocked && (
        <p role="alert" className="text-center text-danger">
          {t('lesson.speak.micBlocked')}
        </p>
      )}

      <p className="text-center text-sm text-ink-muted">{t('lesson.speak.private')}</p>
      <ToneCheck sentence={sentence} recording={blob} />

      <ActionBar>
        <Button className="min-h-11 w-full" onClick={onContinue}>
          {t('practice.continue')}
        </Button>
      </ActionBar>
    </Card>
  )
}
