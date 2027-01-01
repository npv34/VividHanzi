import { useEffect, useMemo, useRef, useState } from 'react'
import type { LessonSentence } from '../../content/course.ts'
import { HANGUL } from '../../../languages/script.ts'
import { judgeKorean, judgeTones, type KoreanVerdict, type ToneVerdict } from '../../speech/pronunciation/judge.ts'
import { koreanSentenceTarget } from '../../speech/pronunciation/koreanTarget.ts'
import { bySyllable, createLiveReader } from '../../speech/pronunciation/live.ts'
import { scorer, wasInstalled, type ScorerLanguage } from '../../speech/pronunciation/scorer.ts'
import { sentenceTarget } from '../../speech/pronunciation/target.ts'
import { useScorer } from '../../speech/pronunciation/useScorer.ts'
import type { useVoiceRecording } from '../../speech/useVoiceRecording.ts'
import type { SaidMark } from './SaidSentence.tsx'

export type VoiceRecording = ReturnType<typeof useVoiceRecording>
export type Verdict = ToneVerdict | KoreanVerdict
/** This device is too slow to follow the learner: not tried again until the app is opened anew. */
let tooSlowToFollow = false
type Outcome = { recording: Blob; verdict: Verdict | 'error' }

export const isKorean = (verdict: Verdict): verdict is KoreanVerdict => 'words' in verdict

/** The language a sentence is said in, and its scoring target (null when it cannot be scored). */
const languageOf = (sentence: LessonSentence): ScorerLanguage => (HANGUL.test(sentence.words.map((w) => w.text).join('')) ? 'ko' : 'zh')
const targetOf = (sentence: LessonSentence) => (languageOf(sentence) === 'ko' ? koreanSentenceTarget(sentence) : sentenceTarget(sentence))

/** Each character (Korean: word) with how it was said; nothing when the checker could not tell. */
const partsOf = (verdict: Verdict | 'error' | undefined) => (!verdict || verdict === 'error' || verdict.status === 'unclear' ? undefined : isKorean(verdict) ? verdict.words : verdict.chars)

/**
 * Saying a word or sentence and having it checked, in four states: ready, recording, analysing and
 * result. The parent owns the recording (`rec`); how it looks is up to PronunciationPractice and SpeakStep.
 */
export function usePronunciation(sentence: LessonSentence, rec: VoiceRecording, word: boolean) {
  const scorerState = useScorer()
  const [outcome, setOutcome] = useState<Outcome>()
  // The ones wrong in the recording that were then said right on their own, and the one being looked at
  const [fixed, setFixed] = useState<readonly number[]>([])
  const [looking, setLooking] = useState<number>()
  // "Later" and a new try put the result away until the next recording
  const [dismissedFor, setDismissedFor] = useState<Blob>()
  // How many characters have been heard so far, while reading
  const [lit, setLit] = useState(0)
  const reader = useRef<ReturnType<typeof createLiveReader>>(undefined)
  useEffect(() => () => reader.current?.stop(), [])
  const lang = languageOf(sentence)
  const target = useMemo(() => targetOf(sentence), [sentence])
  // The checker of this sentence's language: another one loaded is not ready for it
  const ready = scorerState.status === 'ready' && scorerState.lang === lang
  const { blob, phase } = rec
  // The recording is over: the full check must not wait for more passes
  useEffect(() => {
    if (phase !== 'recording' && phase !== 'starting') reader.current?.stop()
  }, [phase])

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

  const dismissed = blob !== undefined && dismissedFor === blob
  const checked = outcome && outcome.recording === blob && !dismissed ? outcome.verdict : undefined
  const verdict = phase === 'idle' ? checked : undefined
  const analysing = phase === 'stopping' || (phase === 'idle' && blob !== undefined && target !== null && ready && !verdict && !dismissed)
  const state = phase === 'recording' ? 'recording' : analysing ? 'analysing' : verdict ? 'result' : 'ready'

  // The button just pressed is gone in the next state: focus goes to the one in its place, unless the learner has moved on
  const mainRef = useRef<HTMLButtonElement>(null)
  const shown = useRef({ state, looking })
  useEffect(() => {
    if (shown.current.state === state && shown.current.looking === looking) return
    shown.current = { state, looking }
    if (document.activeElement === document.body) mainRef.current?.focus()
  }, [state, looking])

  const parts = partsOf(verdict)
  const marks = parts?.map(({ ok }, i): SaidMark => (ok ? 'ok' : fixed.includes(i) ? 'fixed' : 'wrong'))
  const firstWrong = marks?.indexOf('wrong') ?? -1

  const dismiss = () => blob && setDismissedFor(blob)
  const record = () => {
    // A new try starts from ready: a blocked microphone must not bring the old verdict back
    dismiss()
    setFixed([])
    setLooking(undefined)
    const now = scorer.getState()
    if (target && wasInstalled(localStorage) && now.status === 'ready' && now.lang !== lang) void scorer.load(lang).catch(() => {})
    reader.current?.stop()
    reader.current = undefined
    setLit(0)
    // Korean is heard too late or not at all in pieces: only the wave moves (spec 2027-01-01-live-reading-design §7)
    if (target && ready && lang === 'zh' && !tooSlowToFollow) {
      const following = bySyllable(target)
      const live = createLiveReader({ target: following, score: scorer.scoreSamples, onLit: setLit })
      reader.current = live
      return void rec.record({
        onSamples: (samples) => {
          live.push(samples)
          if (!live.working) tooSlowToFollow = true
        },
        unfinished: () => live.working && live.lit < following.words.length,
        heard: () => live.lit > 0,
      })
    }
    // Nothing tells how far the learner is: a sentence may always have more to come
    void rec.record(word ? {} : { unfinished: () => true })
  }

  return {
    state: state as 'ready' | 'recording' | 'analysing' | 'result',
    /** The microphone is opening. */
    starting: phase === 'starting',
    verdict,
    parts,
    fixed,
    marks,
    /** The next character to work on; undefined when none is left. */
    firstWrong: firstWrong < 0 ? undefined : firstWrong,
    /** Some were wrong, and every one of them was then said right. */
    allFixed: marks !== undefined && firstWrong < 0 && marks.includes('fixed'),
    looking: verdict ? looking : undefined,
    look: setLooking,
    fix: (indexes: readonly number[]) => {
      setFixed([...fixed, ...indexes])
      setLooking(undefined)
    },
    /** Characters heard so far, from the first; only while the verdict is not there yet. */
    lit: state === 'recording' || state === 'analysing' ? lit : 0,
    good: verdict !== undefined && verdict !== 'error' && verdict.status === 'good',
    syllables: target?.words.reduce((n, { syllables }) => n + syllables.length, 0) ?? 0,
    /** The checker can read this sentence. */
    checkable: target !== null,
    lang,
    scorerState,
    /** The main button of each state. */
    mainRef,
    record,
    stop: () => void rec.stop(),
    dismiss,
  }
}
export type Pronunciation = ReturnType<typeof usePronunciation>
