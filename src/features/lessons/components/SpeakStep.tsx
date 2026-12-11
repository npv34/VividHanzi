import { useEffect, useRef, useState } from 'react'
import { Button } from '../../../components/ui/Button.tsx'
import { Card } from '../../../components/ui/Card.tsx'
import { HanziText } from '../../../components/ui/HanziText.tsx'
import { t } from '../../../i18n/index.ts'
import type { LessonSentence } from '../../content/course.ts'
import { pickLocalized } from '../../content/localized.ts'
import { useSettings } from '../../settings/settingsContext.ts'
import { canRecognize, recognizeOnce, startRecording, type Recording } from '../../speech/recorder.ts'
import { speakLines, stopSpeaking } from '../../speech/speech.ts'
import { useCanSpeak } from '../../speech/useCanSpeak.ts'
import { SpeakButtons } from './SpeakButtons.tsx'

/** Longest recording: a lesson sentence takes a few seconds. */
const MAX_RECORD_MS = 15_000

type Phase = 'idle' | 'recording' | 'listening'

/**
 * Say a sentence: listen to the model, record yourself, play both back. Not
 * graded: the browser can't tell tones apart (see recognizeOnce), so the
 * optional machine check only says which words it understood.
 */
export function SpeakStep({ sentence, onContinue }: { sentence: LessonSentence; onContinue: () => void }) {
  const { meaningLanguage } = useSettings().settings
  const canSpeak = useCanSpeak()
  const [phase, setPhase] = useState<Phase>('idle')
  const [audioUrl, setAudioUrl] = useState<string>()
  const [micBlocked, setMicBlocked] = useState(false)
  const [heard, setHeard] = useState<string>()
  const recording = useRef<Recording>(undefined)

  const text = sentence.words.map((word) => word.text).join('')
  const pinyin = sentence.words.flatMap((word) => (word.pinyin ? [word.pinyin] : [])).join(' ')
  const translation = pickLocalized(sentence.translation, meaningLanguage)

  // Leaving the step: release the microphone, the recording and the voice
  useEffect(
    () => () => {
      void recording.current?.stop()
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
    setMicBlocked(false)
    try {
      recording.current = await startRecording(MAX_RECORD_MS)
      setPhase('recording')
    } catch {
      setMicBlocked(true)
    }
  }
  const stop = async () => {
    const blob = await recording.current?.stop()
    recording.current = undefined
    setPhase('idle')
    if (blob) setAudioUrl(URL.createObjectURL(blob))
  }
  const playMine = () => audioUrl && void new Audio(audioUrl).play()
  const compare = () => speakLines([{ text, speaker: 'model' }], playMine)
  const check = async () => {
    setPhase('listening')
    setHeard(await recognizeOnce())
    setPhase('idle')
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

      {canRecognize() && (
        <div className="flex flex-col items-center gap-2 border-t border-line pt-4 text-center">
          <Button className="min-h-11" variant="secondary" disabled={phase !== 'idle'} onClick={() => void check()}>
            {t('lesson.speak.check')}
          </Button>
          {heard !== undefined && (
            <p aria-live="polite" className="text-lg">
              {heard ? t('lesson.speak.heard', { text: heard }) : t('lesson.speak.heardNothing')}
            </p>
          )}
          <p className="text-sm text-ink-muted">{t('lesson.speak.noTones')}</p>
        </div>
      )}

      <div className="sticky bottom-(--mobile-nav-height) w-full bg-surface py-2 md:bottom-0">
        <Button className="min-h-11 w-full" onClick={onContinue}>
          {t('practice.continue')}
        </Button>
      </div>
    </Card>
  )
}
