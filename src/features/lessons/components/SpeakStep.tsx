import { useEffect, useMemo, useRef, useState } from 'react'
import { Button } from '../../../components/ui/Button.tsx'
import { ActionBar } from '../../practice/components/ActionBar.tsx'
import { Card } from '../../../components/ui/Card.tsx'
import { HanziText } from '../../../components/ui/HanziText.tsx'
import { PinyinText } from '../../dictionary/components/PinyinText.tsx'
import { t } from '../../../i18n/index.ts'
import type { LessonSentence } from '../../content/course.ts'
import { pickLocalized } from '../../content/localized.ts'
import { useSettings } from '../../settings/settingsContext.ts'
import { textLanguage } from '../../../languages/script.ts'
import { canSpeak as canSpeakNow, speak, stopSpeaking } from '../../speech/speech.ts'
import { PlayIcon, StopIcon } from '../../speech/icons.tsx'
import { useVoiceRecording } from '../../speech/useVoiceRecording.ts'
import { PronunciationPractice } from './PronunciationPractice.tsx'

const ROUND = 'flex items-center justify-center rounded-full disabled:opacity-50'
import { SpeakButtons } from './SpeakButtons.tsx'
import { spokenTones } from '../../speech/pronunciation/target.ts'
import { PinyinToggle, ToneChips } from './ToneChips.tsx'


/**
 * Say a sentence: listen to the model, record yourself, play both back. The
 * recording can be checked tone by tone on the device (PronunciationPractice); it is not graded.
 */
export function SpeakStep({ sentence, onContinue }: { sentence: LessonSentence; onContinue: () => void }) {
  const { meaningLanguage, autoSpeak } = useSettings().settings
  const playback = useRef<HTMLAudioElement>(undefined)
  // The last playback must not end up in the recording
  const rec = useVoiceRecording(() => playback.current?.pause())
  const { blob } = rec

  const text = sentence.words.map((word) => word.text).join('')
  const pinyin = sentence.words.flatMap((word) => (word.pinyin ? [word.pinyin] : [])).join(' ')
  const translation = pickLocalized(sentence.translation, meaningLanguage)

  // Leaving the step: stop the playback and the voice (the hook releases the microphone)
  useEffect(
    () => () => {
      playback.current?.pause()
      stopSpeaking()
    },
    [],
  )
  // The sentence to copy is heard first, like a new word
  useEffect(() => {
    if (autoSpeak && canSpeakNow(textLanguage(text))) speak(text)
  }, [autoSpeak, text])
  const audioUrl = useMemo(() => blob && URL.createObjectURL(blob), [blob])
  useEffect(
    () => () => {
      if (audioUrl) URL.revokeObjectURL(audioUrl)
    },
    [audioUrl],
  )

  /** The element is made during the tap: iOS only lets a page play sound it started from a tap. */
  const prepare = () => {
    playback.current?.pause()
    const audio = new Audio(audioUrl)
    playback.current = audio
    return audio
  }
  const [playingMine, setPlayingMine] = useState(false)
  const spoken = useMemo(() => spokenTones(sentence), [sentence])
  const [pinyinHidden, setPinyinHidden] = useState(false)
  const playMine = () => {
    const audio = prepare()
    const done = () => setPlayingMine(false)
    audio.addEventListener('ended', done)
    audio.addEventListener('pause', done)
    setPlayingMine(true)
    void audio.play().catch(done)
  }
  return (
    <Card className="flex flex-col gap-4">
      <div className="flex flex-col items-center gap-2 text-center">
        <h2 className="text-lg text-ink-muted">{t('lesson.speak.title')}</h2>
        <p className="text-3xl">
          <HanziText>{text}</HanziText>
        </p>
        {pinyin && !pinyinHidden && (
          <>
            <p>
              <PinyinText pinyin={pinyin} className="text-lg text-accent-strong" />
            </p>
            <ToneChips pinyin={pinyin} spoken={spoken} />
          </>
        )}
        <p>{translation}</p>
        <SpeakButtons text={text}>{pinyin && <PinyinToggle hidden={pinyinHidden} onToggle={() => setPinyinHidden(!pinyinHidden)} />}</SpeakButtons>
      </div>

      <PronunciationPractice
        sentence={sentence}
        rec={rec}
        readyTip={t('lesson.speak.sentenceTip')}
        ownVoice={
          audioUrl && (
            <>
              <button
                type="button"
                className={`${ROUND} size-12 border ${playingMine ? 'border-accent bg-accent-soft text-accent-strong' : 'border-line bg-surface'}`}
                aria-label={t(playingMine ? 'lesson.stopListening' : 'lesson.speak.playMine')}
                title={t(playingMine ? 'lesson.stopListening' : 'lesson.speak.playMine')}
                onClick={playingMine ? () => playback.current?.pause() : playMine}
              >
                {playingMine ? <StopIcon /> : <PlayIcon />}
              </button>
            </>
          )
        }
      />
      <p className="text-center text-sm text-ink-muted">{t('lesson.speak.private')}</p>

      <ActionBar>
        <Button className="min-h-11 w-full" onClick={onContinue}>
          {t('practice.continue')}
        </Button>
      </ActionBar>
    </Card>
  )
}
