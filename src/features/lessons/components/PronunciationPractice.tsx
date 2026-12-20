import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Button } from '../../../components/ui/Button.tsx'
import { ProgressBar } from '../../../components/ui/ProgressBar.tsx'
import { t } from '../../../i18n/index.ts'
import type { LessonSentence } from '../../content/course.ts'
import { useFeedbackSound } from '../../sounds/useFeedbackSound.ts'
import { MicIcon, StopIcon } from '../../speech/icons.tsx'
import { judgeKorean, judgeTones, type KoreanVerdict, type ToneVerdict } from '../../speech/pronunciation/judge.ts'
import { koreanSentenceTarget } from '../../speech/pronunciation/koreanTarget.ts'
import { HANGUL } from '../../../languages/script.ts'
import { scorer, wasInstalled, type ScorerLanguage } from '../../speech/pronunciation/scorer.ts'
import { sentenceTarget } from '../../speech/pronunciation/target.ts'
import { toneTip } from '../../speech/pronunciation/tips.ts'
import { useScorer } from '../../speech/pronunciation/useScorer.ts'
import { SpeakButton } from '../../speech/SpeakButton.tsx'
import { MAX_RECORD_MS, type useVoiceRecording } from '../../speech/useVoiceRecording.ts'

type Recording = ReturnType<typeof useVoiceRecording>
type Verdict = ToneVerdict | KoreanVerdict
type Outcome = { recording: Blob; verdict: Verdict | 'error' }

/** The language a sentence is said in, and its scoring target (null when it cannot be scored). */
const languageOf = (sentence: LessonSentence): ScorerLanguage => (HANGUL.test(sentence.words.map((w) => w.text).join('')) ? 'ko' : 'zh')
const targetOf = (sentence: LessonSentence) => (languageOf(sentence) === 'ko' ? koreanSentenceTarget(sentence) : sentenceTarget(sentence))

const ROUND = 'flex size-20 items-center justify-center rounded-full disabled:opacity-60'
const PLAY = 'flex size-11 items-center justify-center rounded-full border border-line bg-surface hover:bg-accent-soft'
// The ring's length (2πr, r = 46): the animation runs the dash offset from 0 to it
const RING = 289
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
  const lang = languageOf(sentence)
  const target = useMemo(() => targetOf(sentence), [sentence])
  // The checker of this sentence's language: another one loaded is not ready for it
  const ready = scorerState.status === 'ready' && scorerState.lang === lang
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
    // Only when none is loaded: swapping a loaded checker for another language waits for a recording,
    // or two practices of different languages on a page would swap it back and forth
    if (target && wasInstalled(localStorage) && scorer.getState().status === 'idle') void scorer.load(lang).catch(() => {})
  }, [target, lang])

  useEffect(() => {
    const target = targetOf(sentence)
    if (!ready || !blob || !target) return
    // A newer recording, or leaving, makes this result stale
    let stale = false
    scorer
      .score(blob, target)
      .then((result) => (stale ? undefined : languageOf(sentence) === 'ko' ? judgeKorean(result) : judgeTones(result, sentence, word ? 'word' : 'sentence')))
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
    const now = scorer.getState()
    if (target && wasInstalled(localStorage) && now.status === 'ready' && now.lang !== lang) void scorer.load(lang).catch(() => {})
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

  const good = verdict !== undefined && verdict !== 'error' && verdict.status === 'good'
  const micLabel = state === 'result' ? t(good ? 'lesson.speak.again' : 'lesson.speak.tryAgain') : t('lesson.speak.record')
  const mic = (
    <div className="relative flex items-center justify-center p-2">
      {state === 'recording' && (
        // Fills once in the longest recording: the learner sees the time left. Drawn over Stop, so taps go through it
        <svg aria-hidden="true" viewBox="0 0 100 100" className="pointer-events-none absolute inset-0 size-full -rotate-90">
          <circle cx="50" cy="50" r="46" fill="none" strokeWidth="4" className="stroke-accent-soft" />
          <circle
            data-record-ring
            cx="50"
            cy="50"
            r="46"
            fill="none"
            strokeWidth="4"
            strokeDasharray={RING}
            className="stroke-accent"
            style={{ animationName: 'record-ring', animationDuration: `${MAX_RECORD_MS}ms`, animationTimingFunction: 'linear', animationFillMode: 'forwards' }}
          />
        </svg>
      )}
      {state === 'recording' ? (
        <button ref={micRef} type="button" className={`${ROUND} bg-danger text-on-accent`} aria-label={t('lesson.speak.stop')} title={t('lesson.speak.stop')} onClick={stop}>
          <StopIcon />
        </button>
      ) : (
        <button
          ref={micRef}
          type="button"
          className={`${ROUND} ${state === 'analysing' ? 'bg-line text-ink-muted' : 'bg-accent text-on-accent shadow-[0_0_0_8px] shadow-accent-soft'}`}
          aria-label={micLabel}
          title={micLabel}
          disabled={state === 'analysing' || phase === 'starting'}
          onClick={record}
        >
          <MicIcon />
        </button>
      )}
    </div>
  )
  const statusLine = state === 'recording' ? t('lesson.speak.listening') : state === 'analysing' ? t('lesson.speak.analysing') : t('lesson.speak.tapToStart')

  return (
    <div className="flex w-full flex-col items-center gap-3 text-center">
      {state === 'result' && verdict ? (
        <Result verdict={verdict} word={word} text={sentence.words.map((w) => w.text).join('')} ownVoice={ownVoice} onDismiss={dismiss} />
      ) : (
        state === 'ready' && readyTip && <p className="rounded-xl bg-accent-soft px-3 py-2 text-sm text-accent-strong">{t('lesson.speak.tipPrefix', { tip: readyTip })}</p>
      )}
      {mic}
      {state === 'result' && <p className="text-sm text-ink-muted">{t('lesson.speak.recordAgain')}</p>}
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
      {target && (blob || !word) && <ScorerStatus lang={lang} />}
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

const isKorean = (verdict: Verdict): verdict is KoreanVerdict => 'words' in verdict

function verdictTitle(verdict: Verdict | 'error', word: boolean): string {
  if (verdict === 'error') return t('lesson.speak.scoreError')
  if (verdict.status === 'good') return t(isKorean(verdict) ? 'lesson.speak.correct' : 'lesson.speak.correctTitle')
  if (verdict.status === 'unclear') return t(word ? 'lesson.speak.unclearWord' : 'lesson.speak.unclear')
  return t('lesson.speak.almost')
}

const heardLine = (c: NonNullable<ToneVerdict['chars']>[number]) =>
  t('lesson.speak.heardAs', { char: c.char, pinyin: c.pinyin, heard: tone(c.heard) }) + (c.written !== undefined && c.written !== (c.expected || 5) ? ` (${t('lesson.speak.toneChange')})` : '')

/** The verdict as one announcement: title, then what was heard for each wrong character. */
function resultText(verdict: Verdict | 'error', word: boolean): string {
  if (verdict !== 'error' && isKorean(verdict)) {
    const unclear = verdict.status === 'mistakes' ? (verdict.words?.filter((w) => !w.ok) ?? []) : []
    return [verdictTitle(verdict, word), ...unclear.map((w) => t('lesson.speak.wordUnclear', { word: w.word }))].join('. ')
  }
  const wrong = verdict !== 'error' && verdict.status === 'mistakes' ? (verdict.chars?.filter((c) => !c.ok) ?? []) : []
  return [verdictTitle(verdict, word), ...wrong.map(heardLine)].join('. ')
}

/** Download offer, progress, or failure of the on-device checker; nothing once it is ready. */
function ScorerStatus({ lang }: { lang: ScorerLanguage }) {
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

function Result({ verdict, word, text, ownVoice, onDismiss }: { verdict: Verdict | 'error'; word: boolean; text: string; ownVoice?: ReactNode; onDismiss: () => void }) {
  const good = verdict !== 'error' && verdict.status === 'good'
  const korean = verdict !== 'error' && isKorean(verdict) ? verdict : undefined
  const tones = verdict !== 'error' && !isKorean(verdict) ? verdict : undefined
  const wrong = tones?.status === 'mistakes' ? (tones.chars?.filter((c) => !c.ok) ?? []) : []
  const title = verdictTitle(verdict, word)
  const first = wrong[0]
  const chars = tones && tones.status !== 'unclear' ? tones.chars : undefined
  const words = korean && korean.status !== 'unclear' ? korean.words : undefined
  const unclearWords = korean?.status === 'mistakes' ? (korean.words?.filter((w) => !w.ok) ?? []) : []
  const score = verdict !== 'error' ? verdict.score : undefined
  return (
    <div className={`flex w-full flex-col gap-3 rounded-2xl border p-4 text-left ${good ? 'border-success/40 bg-success/10' : 'border-danger/40 bg-danger/10'}`}>
      <p className={`text-lg font-semibold ${good ? 'text-success' : 'text-danger'}`}>
        <span aria-hidden="true">{good ? '✓ ' : '✕ '}</span>
        {title}
      </p>
      {good && <CorrectSound />}
      {/* The model and my voice side by side, then how sure the checker is */}
      <div className="flex items-center gap-3">
        <span className="font-medium">{t('lesson.speak.model')}</span>
        <SpeakButton text={text} className={PLAY} label={t('lesson.speak.listenModel')} />
        {ownVoice && (
          <>
            <span aria-hidden="true" className="mx-1 h-8 border-l border-line" />
            <span className="font-medium">{t('lesson.speak.you')}</span>
            {ownVoice}
          </>
        )}
        {score !== undefined && <span className={`ml-auto text-xl font-semibold ${good ? 'text-success' : 'text-danger'}`}>{score}%</span>}
      </div>
      {chars && (
        <ul className="flex flex-wrap justify-center gap-2">
          {chars.map((c, i) => (
            <li key={i} aria-label={`${c.char} ${t(c.ok ? 'lesson.speak.charOk' : 'lesson.speak.charWrong')}`} className="flex items-center gap-1 rounded-xl border border-line bg-surface px-3 py-1 text-xl">
              <span aria-hidden="true" className="font-hanzi">{c.char}</span>
              <span aria-hidden="true" className={`text-base ${c.ok ? 'text-success' : 'text-danger'}`}>
                {c.ok ? '✓' : '✗'}
              </span>
            </li>
          ))}
        </ul>
      )}
      {words && (
        <ul className="flex flex-wrap justify-center gap-2">
          {words.map((w, i) => (
            <li key={i} aria-label={`${w.word} ${t(w.ok ? 'lesson.speak.charOk' : 'lesson.speak.wordWrong')}`} className="flex items-center gap-1 rounded-xl border border-line bg-surface px-3 py-1 text-xl">
              <span aria-hidden="true">{w.word}</span>
              <span aria-hidden="true" className={`text-base ${w.ok ? 'text-success' : 'text-danger'}`}>
                {w.ok ? '✓' : '✗'}
              </span>
            </li>
          ))}
        </ul>
      )}
      {korean?.status === 'mistakes' && (
        <>
          {unclearWords.map((w, i) => (
            <div key={i} className="flex items-center gap-2 text-sm">
              <p className="flex-1">{t('lesson.speak.wordUnclear', { word: w.word })}</p>
              <SpeakButton
                text={w.word}
                className="flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-line bg-surface hover:bg-accent-soft"
                label={t('lesson.speak.listenChar', { char: w.word })}
              />
            </div>
          ))}
          <p className="text-sm font-medium">{t('lesson.speak.target', { tip: t('lesson.speak.koreanTarget') })}</p>
        </>
      )}
      {tones?.status === 'mistakes' && (
        <>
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
          <p className="text-sm font-medium">{t('lesson.speak.target', { tip: first ? t(toneTip(first.expected)) : t('lesson.speak.genericTarget') })}</p>
        </>
      )}
      {!good && (
        <button type="button" className="min-h-11 self-start text-sm text-ink-muted hover:underline" onClick={onDismiss}>
          {t('lesson.speak.later')}
        </button>
      )}
    </div>
  )
}

/** The "correct" chime, once per correct result. */
function CorrectSound() {
  useFeedbackSound('correct')
  return null
}
