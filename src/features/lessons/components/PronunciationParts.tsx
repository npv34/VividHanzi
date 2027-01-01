import { Button } from '../../../components/ui/Button.tsx'
import { ProgressBar } from '../../../components/ui/ProgressBar.tsx'
import { t } from '../../../i18n/index.ts'
import { useFeedbackSound } from '../../sounds/useFeedbackSound.ts'
import { PlayIcon, StopIcon } from '../../speech/icons.tsx'
import { scorer, type ScorerLanguage } from '../../speech/pronunciation/scorer.ts'
import { toneTip } from '../../speech/pronunciation/tips.ts'
import { useScorer } from '../../speech/pronunciation/useScorer.ts'
import { SpeakButton } from '../../speech/SpeakButton.tsx'
import type { OwnVoice } from './useOwnVoice.ts'
import { isKorean, type Pronunciation, type Verdict } from './usePronunciation.ts'
import { missedLines, verdictTitle } from './verdictText.ts'

/** What a word card, a lecture example and the sentence to read show in common around PronunciationPractice and SpeakStep. */

/** What was wrong and how to say it: a line for each, with the model of just that one, and a tip for the first. */
export function Missed({ verdict }: { verdict: Verdict | 'error' }) {
  if (verdict === 'error' || verdict.status !== 'mistakes') return null
  const first = isKorean(verdict) ? undefined : verdict.chars?.find((c) => !c.ok)
  const tip = isKorean(verdict) ? t('lesson.speak.koreanTarget') : first ? t(toneTip(first.expected)) : t('lesson.speak.genericTarget')
  return (
    <div className="flex w-full flex-col gap-2 text-left text-sm">
      {missedLines(verdict).map(({ text, line }, i) => (
        <div key={i} className="flex items-center gap-2">
          <p className="flex-1">{line}</p>
          <SpeakButton text={text} className="flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-line bg-surface hover:bg-accent-soft" label={t('lesson.speak.listenChar', { char: text })} />
        </div>
      ))}
      <p className="rounded-xl bg-gold-soft px-3 py-2">{t('lesson.speak.target', { tip })}</p>
    </div>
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
          ? [verdictTitle(verdict, word), ...missedLines(verdict).map(({ line }) => line)].join('. ')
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
export function ScorerStatus({ lang }: { lang: ScorerLanguage }) {
  const state = useScorer()
  const retry = () => void scorer.load(lang).catch(() => {})
  if (state.status === 'idle')
    return (
      <div className="flex flex-col items-center gap-2 text-sm">
        <p>{t('lesson.speak.scorer.offer')}</p>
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
