import { useEffect, useMemo, useRef, useState } from 'react'
import { Button } from '../../../components/ui/Button.tsx'
import { ModalDialog } from '../../../components/ui/ModalDialog.tsx'
import { t } from '../../../i18n/index.ts'
import type { LessonSentence } from '../../content/course.ts'
import { MicIcon, PlayIcon, StopIcon } from '../../speech/icons.tsx'
import { pitchTrack, sliceOf, toneCurve, usualPitch } from '../../speech/pitch.ts'
import { playSamples } from '../../speech/playSamples.ts'
import type { CharVerdict, WordVerdict } from '../../speech/pronunciation/judge.ts'
import { redoOf } from '../../speech/pronunciation/redo.ts'
import { decodeRecording } from '../../speech/pronunciation/scorer.ts'
import { toneTip } from '../../speech/pronunciation/tips.ts'
import { SpeakButton } from '../../speech/SpeakButton.tsx'
import { stopSpeaking } from '../../speech/speech.ts'
import { useVoiceRecording } from '../../speech/useVoiceRecording.ts'
import { ToneCurve } from './ToneCurve.tsx'
import { isKorean, usePronunciation } from './usePronunciation.ts'
import { heardLine, tone } from './verdictText.ts'
import { VoiceMeter } from './VoiceMeter.tsx'

const RATE = 16_000
const LISTEN = 'flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-line bg-surface px-3 hover:bg-accent-soft disabled:opacity-50'

/** How one character (a Korean word) was said, and where in which recording. */
type Attempt = { recording: Blob; said: readonly (CharVerdict | WordVerdict)[]; at: number }

const isChar = (said: CharVerdict | WordVerdict): said is CharVerdict => 'char' in said

type SyllableDialogProps = {
  sentence: LessonSentence
  recording: Blob
  said: readonly (CharVerdict | WordVerdict)[]
  /** The one to look at. */
  index: number
  /** It was said right this time: the places in the sentence that are now right. */
  onFixed: (indexes: number[]) => void
  /** Say the whole sentence again, where the character cannot be practised alone. */
  onSentence: () => void
  onClose: () => void
}

/** One character said wrong: how it went beside how it should, each to hear, and the same word to say again until it is right. */
export function SyllableDialog({ sentence, recording, said, index, onFixed, onSentence, onClose }: SyllableDialogProps) {
  const redo = useMemo(() => redoOf(sentence, index), [sentence, index])
  const first: Attempt = { recording, said, at: index }
  const [attempt, setAttempt] = useState(first)
  const current = attempt.said[attempt.at]!
  const text = isChar(current) ? current.char : current.word

  // The pitch of the whole sentence is the learner's own middle; a word said again is drawn around it too
  const sound = useSound(recording)
  const usual = useMemo(() => sound && usualPitch(sound.track), [sound])
  const later = useSound(attempt.recording === recording ? undefined : attempt.recording)
  const shown = attempt.recording === recording ? sound : later
  // Nothing plays while the microphone is open: the checker would hear the model
  const [recordingAgain, setRecordingAgain] = useState(false)
  const slice = shown && sliceOf(attempt.said, attempt.at, shown.samples.length / RATE)
  const curve = shown && slice && usual ? toneCurve(shown.track, ...slice, usual) : []

  const [playing, setPlaying] = useState(false)
  const stopMine = useRef<() => void>(undefined)
  useEffect(
    () => () => {
      stopMine.current?.()
      stopSpeaking()
    },
    [],
  )
  const playMine = () => {
    if (!shown || !slice) return
    stopSpeaking()
    setPlaying(true)
    stopMine.current = playSamples(shown.samples.slice(Math.round(slice[0] * RATE), Math.round(slice[1] * RATE)), () => setPlaying(false))
  }

  return (
    <ModalDialog sheet title={isChar(current) && current.pinyin ? `${text} · ${current.pinyin}` : text} onClose={onClose}>
      <p className="text-danger">{isChar(current) ? `${t('lesson.speak.need', { tone: tone(current.expected) })} ${heardLine(current)}` : t('lesson.speak.wordUnclear', { word: text })}</p>
      {isChar(current) && <ToneCurve expected={current.expected} mine={curve} />}
      <p className="rounded-xl bg-gold-soft px-3 py-2 text-sm">{isChar(current) ? t(toneTip(current.expected)) : t('lesson.speak.koreanTarget')}</p>
      <div className="flex flex-wrap gap-2">
        {/* Alone, a character whose tone its neighbours change would be heard with another tone */}
        {redo && (
          <SpeakButton text={redo.text} disabled={recordingAgain} className={LISTEN} label={t('lesson.speak.listenChar', { char: redo.text })}>
            {t('lesson.speak.listenModel')}
          </SpeakButton>
        )}
        <button type="button" className={LISTEN} disabled={!shown || recordingAgain} onClick={playing ? () => stopMine.current?.() : playMine}>
          {playing ? <StopIcon /> : <PlayIcon />}
          {t(playing ? 'lesson.stopListening' : 'lesson.speak.playMine')}
        </button>
      </div>
      {redo ? (
        <Again
          key={redo.text}
          text={redo.text}
          sentence={redo.sentence}
          onRight={(count) => onFixed(Array.from({ length: count }, (_, i) => redo.first + i))}
          // Still wrong: look at the same character, or at the one that is wrong now
          onWrong={(next, recorded) => {
            const same = index - redo.first
            setAttempt({ recording: recorded, said: next, at: next[same] && !next[same].ok ? same : next.findIndex(({ ok }) => !ok) })
          }}
          beforeRecord={() => stopMine.current?.()}
          onBusy={setRecordingAgain}
        />
      ) : (
        <>
          <p className="text-sm text-ink-muted">{t('lesson.speak.onlyInSentence')}</p>
          <Button onClick={onSentence}>
            <MicIcon />
            {t('lesson.speak.againSentence')}
          </Button>
        </>
      )}
      <button type="button" className="min-h-11 text-sm text-ink-muted hover:underline" onClick={onClose}>
        {t('lesson.speak.close')}
      </button>
    </ModalDialog>
  )
}

type AgainProps = {
  text: string
  sentence: LessonSentence
  onRight: (count: number) => void
  onWrong: (said: readonly (CharVerdict | WordVerdict)[], recording: Blob) => void
  beforeRecord: () => void
  /** The microphone opens or closes. */
  onBusy: (busy: boolean) => void
}

/** Says one word again and hands on how it went. */
function Again({ text, sentence, onRight, onWrong, beforeRecord, onBusy }: AgainProps) {
  const rec = useVoiceRecording(beforeRecord)
  const said = usePronunciation(sentence, rec, true)
  const { state, verdict, mainRef } = said
  const { blob } = rec
  const busy = rec.phase !== 'idle'
  useEffect(() => onBusy(busy), [onBusy, busy])
  const told = useRef<Blob>(undefined)
  useEffect(() => {
    if (!verdict || verdict === 'error' || !blob || told.current === blob) return
    told.current = blob
    const parts = isKorean(verdict) ? verdict.words : verdict.chars
    if (verdict.status === 'good') onRight(parts?.length ?? 1)
    else if (verdict.status === 'mistakes' && parts) onWrong(parts, blob)
  })
  const unclear = verdict === 'error' || verdict?.status === 'unclear'
  return (
    <div className="flex flex-col items-center gap-2 text-center">
      {state === 'recording' ? (
        <VoiceMeter ref={mainRef} level={rec.level} onStop={said.stop} />
      ) : (
        <Button ref={mainRef} className="min-h-14 w-full" disabled={state === 'analysing' || said.starting} onClick={said.record}>
          <MicIcon />
          {t('lesson.speak.sayAgain', { text })}
        </Button>
      )}
      <p aria-live="polite" className="text-sm text-ink-muted">
        {rec.micBlocked
          ? t('lesson.speak.micBlocked')
          : state === 'recording'
            ? t('lesson.speak.listening')
            : state === 'analysing'
              ? t('lesson.speak.analysing')
              : unclear
                ? t('lesson.speak.unclearWord')
                : state === 'result'
                  ? t('lesson.speak.stillWrong')
                  : t(rec.heardNothing ? 'lesson.speak.nothing' : 'lesson.speak.tapToStart')}
      </p>
    </div>
  )
}

/** A recording decoded, with its pitch; undefined until then, or when it cannot be read (the rest works without). */
function useSound(recording: Blob | undefined) {
  const [sound, setSound] = useState<{ recording: Blob; samples: Float32Array<ArrayBuffer>; track: number[] }>()
  useEffect(() => {
    if (!recording) return
    let stale = false
    decodeRecording(recording).then(
      (samples) => !stale && setSound({ recording, samples: samples as Float32Array<ArrayBuffer>, track: pitchTrack(samples) }),
      () => {},
    )
    return () => {
      stale = true
    }
  }, [recording])
  return sound && sound.recording === recording ? sound : undefined
}
