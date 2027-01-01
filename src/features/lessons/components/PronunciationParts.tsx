import type { Ref } from 'react'
import { Button } from '../../../components/ui/Button.tsx'
import type { ButtonVariant } from '../../../components/ui/buttonStyles.ts'
import { ProgressBar } from '../../../components/ui/ProgressBar.tsx'
import { t } from '../../../i18n/index.ts'
import type { LessonSentence } from '../../content/course.ts'
import { useFeedbackSound } from '../../sounds/useFeedbackSound.ts'
import { PlayIcon, StopIcon } from '../../speech/icons.tsx'
import { scorer, type ScorerClient, type ScorerLanguage } from '../../speech/pronunciation/scorer.ts'
import { useScorer } from '../../speech/pronunciation/useScorer.ts'
import { SyllableDialog } from './SyllableDialog.tsx'
import type { OwnVoice } from './useOwnVoice.ts'
import type { Pronunciation } from './usePronunciation.ts'
import { missedLines, verdictTitle } from './verdictText.ts'

/** What a word card, a lecture example and the sentence to read show in common around PronunciationPractice and SpeakStep. */

/** The dialog of the character being looked at, if any. */
export function LookAt({ said, sentence, recording }: { said: Pronunciation; sentence: LessonSentence; recording: Blob | undefined }) {
  const { looking, parts } = said
  if (looking === undefined || !parts || !recording) return null
  // key: the next character is a new dialog, with its own recordings
  return <SyllableDialog key={looking} sentence={sentence} recording={recording} said={parts} index={looking} onFixed={said.fix} onSentence={said.record} onClose={() => said.look(undefined)} />
}

/** "Practise 四": the next character to put right. */
export function FixButton({ said, variant, ref }: { said: Pronunciation; variant?: ButtonVariant; ref?: Ref<HTMLButtonElement> }) {
  const { firstWrong, parts } = said
  if (firstWrong === undefined) return null
  const part = parts![firstWrong]!
  return (
    <Button ref={ref} {...(variant && { variant })} className="w-full" onClick={() => said.look(firstWrong)}>
      {t('lesson.speak.fix', { text: 'char' in part ? part.char : part.word })}
    </Button>
  )
}

/**
 * The line under the microphone, and what a screen reader hears of each state: one region, always
 * there, so each change is announced. With a result it is only for screen readers, who get it in full.
 */
export function SpeakStatus({ said, word, heardNothing }: { said: Pronunciation; word: boolean; heardNothing: boolean }) {
  const { state, verdict, scorerState, checkable } = said
  const line =
    state === 'recording'
      ? t('lesson.speak.listening')
      : state === 'analysing'
        ? t('lesson.speak.analysing')
        : state === 'result' && verdict
          ? [verdictTitle(said, word), ...missedLines(said)].join('. ')
          : t(heardNothing ? 'lesson.speak.nothing' : 'lesson.speak.tapToStart')
  const checker = state === 'ready' && checkable ? scorerText(scorerState) : ''
  return (
    <p aria-live="polite" className={state === 'result' ? 'sr-only' : 'text-sm text-ink-muted'}>
      {line}
      {checker && <span className="sr-only"> {checker}</span>}
    </p>
  )
}

/** What the live region says about the checker while it is not ready (the progress bar itself is not read out). */
function scorerText(state: ReturnType<typeof useScorer>): string {
  if (state.status === 'failed')
    return state.reason === 'unsupported' ? t('lesson.speak.scorer.unsupported') : t(state.reason === 'memory' ? 'lesson.speak.scorer.memory' : 'lesson.speak.scorer.failed')
  if (state.status === 'downloading' && state.total === 0) return t('lesson.speak.scorer.loading')
  return ''
}

/** Download offer, progress, or failure of the on-device checker; nothing once it is ready. */
export function ScorerStatus({ lang, client = scorer, offer = t('lesson.speak.scorer.offer') }: { lang: ScorerLanguage; client?: Pick<ScorerClient, 'subscribe' | 'getState' | 'load'>; offer?: string }) {
  const state = useScorer(client)
  const retry = () => void client.load(lang).catch(() => {})
  // The checker changes language by itself (usePronunciation); for the recognizer that is another download
  if (state.status === 'idle' || (client !== scorer && state.status === 'ready' && state.lang !== lang))
    return (
      <div className="flex flex-col items-center gap-2 text-sm">
        <p>{offer}</p>
        <Button className="min-h-11" variant="secondary" onClick={retry}>
          {t('lesson.speak.scorer.download')}
        </Button>
      </div>
    )
  if (state.status === 'downloading') {
    // A cache hit stays at 0 of 0 until ready: no percentage to divide
    const percent = state.total > 0 ? Math.round((state.loaded / state.total) * 100) : 0
    return state.total > 0 ? (
      <div className="w-full text-sm">
        <p>{t('lesson.speak.scorer.downloading', { percent })}</p>
        <ProgressBar value={percent} max={100} label={t('lesson.speak.scorer.downloading', { percent })} />
      </div>
    ) : (
      <p className="text-sm">{t('lesson.speak.scorer.loading')}</p>
    )
  }
  if (state.status === 'failed')
    return state.reason === 'unsupported' ? (
      <p className="text-sm">{t('lesson.speak.scorer.unsupported')}</p>
    ) : (
      <div className="flex flex-col items-center gap-2 text-sm">
        <p className="text-danger">{t(state.reason === 'memory' ? 'lesson.speak.scorer.memory' : 'lesson.speak.scorer.failed')}</p>
        <Button className="min-h-11" variant="secondary" onClick={retry}>
          {t('lesson.speak.scorer.retry')}
        </Button>
      </div>
    )
  return null
}

/** The "correct" chime, once per correct result. */
export function CorrectSound() {
  useFeedbackSound('correct')
  return null
}

/** "My voice": plays the learner's recording, and stops it. */
export function PlayMine({ voice: { playing, play, pause }, className }: { voice: OwnVoice; className: string }) {
  return (
    <button type="button" className={`${className} ${playing ? 'border-accent! bg-accent-soft! text-accent-strong!' : ''}`} onClick={playing ? pause : play}>
      {playing ? <StopIcon /> : <PlayIcon />}
      {t(playing ? 'lesson.stopListening' : 'lesson.speak.playMine')}
    </button>
  )
}
