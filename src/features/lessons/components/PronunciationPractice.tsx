import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Button } from '../../../components/ui/Button.tsx'
import { ProgressBar } from '../../../components/ui/ProgressBar.tsx'
import { t } from '../../../i18n/index.ts'
import type { LessonSentence } from '../../content/course.ts'
import { useFeedbackSound } from '../../sounds/useFeedbackSound.ts'
import { MicIcon, StopIcon } from '../../speech/icons.tsx'
import { judgeTones, type ToneVerdict } from '../../speech/pronunciation/judge.ts'
import { scorer, wasInstalled } from '../../speech/pronunciation/scorer.ts'
import { sentenceTarget } from '../../speech/pronunciation/target.ts'
import { toneTip } from '../../speech/pronunciation/tips.ts'
import { useScorer } from '../../speech/pronunciation/useScorer.ts'
import { SpeakButton } from '../../speech/SpeakButton.tsx'
import type { useVoiceRecording } from '../../speech/useVoiceRecording.ts'

type Recording = ReturnType<typeof useVoiceRecording>
type Outcome = { recording: Blob; verdict: ToneVerdict | 'error' }

const ROUND = 'flex size-16 items-center justify-center rounded-full disabled:opacity-60'
const tone = (n: number) => (n === 5 || n === 0 ? t('lesson.speak.toneNeutral') : t('lesson.speak.tone', { n }))

/**
 * Saying a word or sentence and getting its tones checked, in five states: ready, recording,
 * analysing, then correct or try again (docs/superpowers/specs/2026-12-14-pronunciation-states-design.md).
 * The parent owns the recording (`rec`) and the buttons to hear it (`ownVoice`); practice is never required.
 */
export function PronunciationPractice({ sentence, word = false, rec, ownVoice, readyTip }: { sentence: LessonSentence; word?: boolean; rec: Recording; ownVoice?: ReactNode; readyTip?: string }) {
  const scorerState = useScorer()
  const [outcome, setOutcome] = useState<Outcome>()
  // Stop has no phase of its own in the hook: show "analysing" from the tap until the recording arrives
  const [stoppingFor, setStoppingFor] = useState<Blob | 'none'>()
  // "Later" / "Say it again" put the result away until the next recording
  const [dismissedFor, setDismissedFor] = useState<Blob>()
  const target = sentenceTarget(sentence)
  const ready = scorerState.status === 'ready'
  const micRef = useRef<HTMLButtonElement>(null)
  // Putting the result away removes the focused button: focus goes back to the microphone
  const wantFocus = useRef(false)
  useEffect(() => {
    if (wantFocus.current && micRef.current && !micRef.current.disabled) {
      micRef.current.focus()
      wantFocus.current = false
    }
  })
  const { blob, phase } = rec

  useEffect(() => {
    if (target && wasInstalled(localStorage) && scorer.getState().status === 'idle') void scorer.load().catch(() => {})
  }, [target])

  useEffect(() => {
    const target = sentenceTarget(sentence)
    if (!ready || !blob || !target) return
    // A newer recording, or leaving, makes this result stale
    let stale = false
    scorer
      .score(blob, target)
      .then((result) => (stale ? undefined : judgeTones(result, sentence, word ? 'word' : 'sentence')))
      .catch(() => (stale ? undefined : ('error' as const)))
      .then((verdict) => {
        if (verdict) setOutcome({ recording: blob, verdict })
      })
    return () => {
      stale = true
    }
  }, [ready, blob, sentence, word])

  const stopping = stoppingFor !== undefined && stoppingFor === (blob ?? 'none')
  const verdict = outcome && outcome.recording === blob ? outcome.verdict : undefined
  const dismissed = blob !== undefined && dismissedFor === blob
  const analysing = stopping || (phase === 'idle' && blob !== undefined && target !== null && ready && !verdict && !dismissed)
  const showResult = phase === 'idle' && !stopping && !dismissed && verdict !== undefined
  const state = phase === 'recording' && !stopping ? 'recording' : analysing ? 'analysing' : showResult ? 'result' : 'ready'

  const stop = () => {
    setStoppingFor(blob ?? 'none')
    void rec.stop()
  }
  const record = () => {
    setStoppingFor(undefined)
    // A new try starts from ready: a blocked microphone must not bring the old verdict back
    if (blob) setDismissedFor(blob)
    wantFocus.current = true
    void rec.record()
  }
  const dismiss = () => {
    if (blob) setDismissedFor(blob)
    wantFocus.current = true
  }
  const announcement =
    state === 'recording'
      ? t('lesson.speak.listening')
      : state === 'analysing'
        ? t('lesson.speak.analysing')
        : state === 'result' && verdict
          ? resultText(verdict, word)
          : target && (blob || !word)
            ? scorerText(scorerState)
            : ''

  const mic =
    state === 'recording' ? (
      <button ref={micRef} type="button" className={`${ROUND} bg-danger text-on-accent`} aria-label={t('lesson.speak.stop')} title={t('lesson.speak.stop')} onClick={stop}>
        <StopIcon />
      </button>
    ) : (
      <button
        ref={micRef}
        type="button"
        className={`${ROUND} ${state === 'analysing' ? 'bg-line text-ink-muted' : 'bg-accent text-on-accent'}`}
        aria-label={t('lesson.speak.record')}
        title={t('lesson.speak.record')}
        disabled={state === 'analysing' || phase === 'starting'}
        onClick={record}
      >
        <MicIcon />
      </button>
    )
  const statusLine = state === 'recording' ? t('lesson.speak.listening') : state === 'analysing' ? t('lesson.speak.analysing') : t('lesson.speak.tapToStart')

  return (
    <div className="flex w-full flex-col items-center gap-3 text-center">
      {state === 'result' && verdict ? (
        <Result verdict={verdict} word={word} ownVoice={ownVoice} onTryAgain={record} onDismiss={dismiss} />
      ) : (
        <>
          {state === 'ready' && readyTip && <p className="rounded-xl bg-accent-soft px-3 py-2 text-sm text-accent-strong">{t('lesson.speak.tipPrefix', { tip: readyTip })}</p>}
          {mic}
        </>
      )}
      {/* One region, always there, so each change is announced: the status line under the
          microphone, and only for screen readers while the result frame shows */}
      <p aria-live="polite" className={state === 'result' ? 'sr-only' : 'text-sm text-ink-muted'}>
        {state === 'result' ? announcement : statusLine}
        {state === 'ready' && announcement && <span className="sr-only"> {announcement}</span>}
      </p>
      {/* Not while the microphone opens: playback would end up in the new recording */}
      {state === 'ready' && phase === 'idle' && blob && ownVoice && <div className="flex justify-center gap-3">{ownVoice}</div>}
      {rec.micBlocked && (
        <p role="alert" className="text-danger">
          {t('lesson.speak.micBlocked')}
        </p>
      )}
      {/* On a word card the download offer only comes once the learner has tried */}
      {target && (blob || !word) && <ScorerStatus />}
    </div>
  )
}

/** What the live region says about the checker while it is not ready (the progress bar itself is not read out). */
function scorerText(state: ReturnType<typeof useScorer>): string {
  if (state.status === 'failed')
    return state.reason === 'unsupported' ? t('lesson.speak.scorer.unsupported') : t(state.reason === 'memory' ? 'lesson.speak.scorer.memory' : 'lesson.speak.scorer.failed')
  if (state.status === 'downloading' && state.total === 0) return t('lesson.speak.scorer.loading')
  return ''
}

function verdictTitle(verdict: ToneVerdict | 'error', word: boolean): string {
  if (verdict === 'error') return t('lesson.speak.scoreError')
  if (verdict.status === 'good') return t('lesson.speak.correct')
  if (verdict.status === 'unclear') return t(word ? 'lesson.speak.unclearWord' : 'lesson.speak.unclear')
  return t('lesson.speak.almost')
}

const heardLine = (c: NonNullable<ToneVerdict['chars']>[number]) =>
  t('lesson.speak.heardAs', { char: c.char, pinyin: c.pinyin, heard: tone(c.heard) }) + (c.written !== undefined && c.written !== (c.expected || 5) ? ` (${t('lesson.speak.toneChange')})` : '')

/** The verdict as one announcement: title, then what was heard for each wrong character. */
function resultText(verdict: ToneVerdict | 'error', word: boolean): string {
  const wrong = verdict !== 'error' && verdict.status === 'mistakes' ? (verdict.chars?.filter((c) => !c.ok) ?? []) : []
  return [verdictTitle(verdict, word), ...wrong.map(heardLine)].join('. ')
}

/** Download offer, progress, or failure of the on-device checker; nothing once it is ready. */
function ScorerStatus() {
  const state = useScorer()
  const retry = () => void scorer.load().catch(() => {})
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

function Result({ verdict, word, ownVoice, onTryAgain, onDismiss }: { verdict: ToneVerdict | 'error'; word: boolean; ownVoice?: ReactNode; onTryAgain: () => void; onDismiss: () => void }) {
  const good = verdict !== 'error' && verdict.status === 'good'
  const wrong = verdict !== 'error' && verdict.status === 'mistakes' ? (verdict.chars?.filter((c) => !c.ok) ?? []) : []
  const title = verdictTitle(verdict, word)
  const first = wrong[0]
  return (
    <div className={`w-full rounded-2xl border p-4 text-left ${good ? 'border-success bg-success/10' : 'border-danger bg-danger/10'}`}>
      <p className={`font-semibold ${good ? 'text-success' : 'text-danger'}`}>
        <span aria-hidden="true">{good ? '✓ ' : '✕ '}</span>
        {title}
      </p>
      {good && <CorrectSound />}
      {good && <p className="text-sm">{t('lesson.speak.correctSub')}</p>}
      {verdict !== 'error' && verdict.status === 'mistakes' && (
        <>
          {!word && verdict.chars && (
            <ul className="my-2 flex flex-wrap gap-3 text-2xl">
              {verdict.chars.map((c, i) => (
                <li key={i} aria-label={`${c.char} ${t(c.ok ? 'lesson.speak.charOk' : 'lesson.speak.charWrong')}`}>
                  <span aria-hidden="true">{c.char}</span>
                  <span aria-hidden="true" className={`block text-center text-base ${c.ok ? 'text-success' : 'text-danger'}`}>
                    {c.ok ? '✓' : '✗'}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {wrong.map((c, i) => (
            <div key={i} className="flex items-center gap-2 text-sm">
              <p className="flex-1">{heardLine(c)}</p>
              <SpeakButton
                text={c.char}
                className="flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-line bg-surface hover:bg-accent-soft"
                label={t('lesson.speak.listenChar', { char: c.char })}
              />
            </div>
          ))}
          <p className="mt-1 text-sm font-medium">{t('lesson.speak.target', { tip: first ? t(toneTip(first.expected)) : t('lesson.speak.genericTarget') })}</p>
        </>
      )}
      {ownVoice && <div className="mt-3 flex gap-3">{ownVoice}</div>}
      <div className="mt-3 flex flex-wrap items-center gap-3">
        {good ? (
          <button type="button" className={`${ROUND} bg-accent text-on-accent`} aria-label={t('lesson.speak.again')} title={t('lesson.speak.again')} onClick={onTryAgain}>
            <MicIcon />
          </button>
        ) : (
          <>
            <Button className="min-h-11" onClick={onTryAgain}>
              {t('lesson.speak.tryAgain')}
            </Button>
            <button type="button" className="min-h-11 text-sm text-ink-muted hover:underline" onClick={onDismiss}>
              {t('lesson.speak.later')}
            </button>
          </>
        )}
      </div>
    </div>
  )
}

/** The "correct" chime, once per correct result. */
function CorrectSound() {
  useFeedbackSound('correct')
  return null
}
