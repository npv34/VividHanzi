import { useEffect, useRef, useState } from 'react'
import { Button } from '../../../components/ui/Button.tsx'
import { Card } from '../../../components/ui/Card.tsx'
import { HanziText } from '../../../components/ui/HanziText.tsx'
import { MascotSays } from '../../../components/ui/Mascot.tsx'
import { t } from '../../../i18n/index.ts'
import { STUDY_TEXT, textLanguage } from '../../../languages/script.ts'
import type { LessonSentence } from '../../content/course.ts'
import { pickLocalized } from '../../content/localized.ts'
import { ActionBar } from '../../practice/components/ActionBar.tsx'
import { useSettings } from '../../settings/settingsContext.ts'
import { MicIcon } from '../../speech/icons.tsx'
import { useScorer } from '../../speech/pronunciation/useScorer.ts'
import { compareSaid, type SaidComparison } from '../../speech/recognizer/compareSaid.ts'
import { recognizer, recognizerInstalled } from '../../speech/recognizer/recognizer.ts'
import { stopSpeaking } from '../../speech/speech.ts'
import { CorrectSound, PlayMine, ScorerStatus } from './PronunciationParts.tsx'
import { SaidSentence } from './SaidSentence.tsx'
import { QuestionTitle } from '../../practice/components/QuestionHead.tsx'
import { SpeakButtons } from './SpeakButtons.tsx'
import { useOwnVoice } from './useOwnVoice.ts'
import { VoiceMeter } from './VoiceMeter.tsx'

const TEXT_BUTTON = 'min-h-11 px-3 text-sm text-ink-muted hover:underline'

type Heard = SaidComparison & { recording: Blob; text: string }

/** The same letters, whatever the punctuation. */
const writtenAlike = (a: string, b: string) => a.replace(/[^\p{L}\p{N}]/gu, '') === b.replace(/[^\p{L}\p{N}]/gu, '')

export type RecallOutcome = 'said' | 'tried' | 'looked'

type RecallStepProps = {
  sentence: LessonSentence
  /** Goes on: the learner said it (by the recognizer or in their own judgement), tried and said something else, or only looked. */
  onDone: (outcome: RecallOutcome) => void
}

/**
 * See what a sentence means and say it from memory. What was said is recognized on the device and
 * set beside the sentence. Another way of saying it is not called wrong: the learner decides.
 */
export function RecallStep({ sentence, onDone }: RecallStepProps) {
  const { meaningLanguage } = useSettings().settings
  const text = sentence.words.map((word) => word.text).join('')
  const lang = textLanguage(text)
  const state = useScorer(recognizer)
  const ready = state.status === 'ready' && state.lang === lang
  const { rec, ownVoice } = useOwnVoice()
  const { blob, phase } = rec
  const [heard, setHeard] = useState<Heard | { recording: Blob; failed: true }>()
  // The recording before: a new try that brings none must not wait for it again
  const [putAway, setPutAway] = useState<Blob>()
  const [hints, setHints] = useState(0)
  const [revealed, setRevealed] = useState(false)
  const mainRef = useRef<HTMLButtonElement>(null)
  // The sentence before is gone, and its button with it: start from what this one means
  const meaningRef = useRef<HTMLParagraphElement>(null)
  useEffect(() => {
    if (document.activeElement === document.body) meaningRef.current?.focus()
  }, [])

  useEffect(() => stopSpeaking, [])
  // Downloaded before: made ready without asking; another language takes the place of the one loaded
  useEffect(() => {
    const now = recognizer.getState()
    if (recognizerInstalled(lang) && (now.status === 'idle' || (now.status === 'ready' && now.lang !== lang))) void recognizer.load(lang).catch(() => {})
  }, [lang])

  useEffect(() => {
    if (!blob || !ready) return
    let stale = false
    recognizer
      .score(blob, null)
      .then(async (text) => ({ recording: blob, text, ...(await compareSaid(text, sentence)) }))
      .catch(() => ({ recording: blob, failed: true as const }))
      .then((result) => !stale && setHeard(result))
    return () => {
      stale = true
    }
  }, [blob, ready, sentence])

  const current = phase === 'idle' && heard?.recording === blob ? heard : undefined
  const result = current && !('failed' in current) && current.text !== '' ? current : undefined
  // Nothing recognized, or it could not be read: only another try helps
  const unheard = (current !== undefined && !result) || rec.heardNothing
  const working = phase === 'stopping' || (phase === 'idle' && blob !== undefined && blob !== putAway && ready && !current)
  const same = result?.same === true
  const shown = revealed || result !== undefined
  const words = sentence.words.filter((word) => STUDY_TEXT.test(word.text))

  // The button just pressed is gone: focus goes to the one in its place, unless the learner has moved on
  const screen = phase === 'recording' ? 'recording' : working ? 'working' : shown ? 'shown' : 'ready'
  const before = useRef(screen)
  useEffect(() => {
    if (before.current === screen) return
    before.current = screen
    if (document.activeElement === document.body) mainRef.current?.focus()
  }, [screen])

  const record = () => {
    setHeard(undefined)
    setPutAway(blob)
    setRevealed(false)
    // Thinking in the middle of a sentence is part of remembering it
    void rec.record({ unfinished: () => true })
  }
  const status =
    phase === 'recording'
      ? t('lesson.speak.listening')
      : working
        ? t('recall.working')
        : same
          ? t('recall.same')
          : result
            ? `${t('recall.different')} ${t('recall.heard', { text: result.text })}`
            : unheard
              ? t('recall.unheard')
              : ready
                ? t('lesson.speak.tapToStart')
                : ''

  return (
    <Card className="flex flex-col gap-4 text-center">
      <QuestionTitle>{t(lang === 'ko' ? 'recall.titleKo' : 'recall.titleZh')}</QuestionTitle>
      <MascotSays>
        <p ref={meaningRef} tabIndex={-1} className="px-1 text-left text-xl font-semibold outline-none">{pickLocalized(sentence.translation, meaningLanguage)}</p>
      </MascotSays>
      {shown ? (
        <>
          {result && (!same || !writtenAlike(result.text, text)) && (
            <p className="rounded-xl bg-gold-soft px-3 py-2">{t('recall.heard', { text: result.text })}</p>
          )}
          <div>
            {!same && <p className="mb-1 text-sm text-ink-muted">{t('recall.model')}</p>}
            {result && lang === 'zh' && <p className="mt-1 text-sm text-ink-muted">{t('recall.noTones')}</p>}
            {/* What was not said stays plain: it is not a mistake */}
            <SaidSentence sentence={sentence} marks={result?.said.map((said) => (said ? 'ok' : undefined))} />
          </div>
          <div className="flex flex-wrap justify-center gap-2">
            <SpeakButtons text={text}>
              {ownVoice && result && <PlayMine voice={ownVoice} className="flex min-h-11 items-center justify-center gap-2 rounded-xl border border-line bg-surface px-3 hover:bg-accent-soft" />}
            </SpeakButtons>
          </div>
        </>
      ) : (
        <div className="flex flex-col items-center gap-2">
          <p aria-live="polite" className="text-2xl empty:hidden">
            {hints > 0 && <HanziText>{words.map((word, i) => (i < hints ? word.text : '＿'.repeat(Math.min(3, [...word.text].length)))).join(' ')}</HanziText>}
          </p>
          {/* The hint of a single word would be the answer */}
          {words.length > 1 && hints < words.length && (
            <Button variant="secondary" onClick={() => setHints(hints + 1)}>
              {t('recall.hint')}
            </Button>
          )}
        </div>
      )}
      {!ready && <ScorerStatus client={recognizer} lang={lang} offer={t('recall.offer')} />}
      <p className="text-sm text-ink-muted">{t('lesson.speak.private')}</p>

      <ActionBar tone={same ? 'correct' : 'neutral'}>
        <div className="flex flex-col items-center gap-2">
          {same && (
            <>
              <CorrectSound />
              <p className="anim-up w-full text-left text-lg font-semibold text-success">
                <span aria-hidden="true">✓ </span>
                {t('recall.same')}
              </p>
            </>
          )}
          {phase === 'recording' ? (
            <VoiceMeter ref={mainRef} level={rec.level} onStop={() => void rec.stop()} />
          ) : same ? (
            <Button ref={mainRef} className="w-full" onClick={() => onDone('said')}>
              {t('practice.continue')}
            </Button>
          ) : (
            <Button ref={ready ? mainRef : undefined} className="min-h-14 w-full" disabled={!ready || working || phase === 'starting'} onClick={record}>
              <MicIcon />
              {t(shown ? 'recall.again' : 'recall.speak')}
            </Button>
          )}
          {/* One region, always there, so each change is read out */}
          <p aria-live="polite" className={shown && phase === 'idle' ? 'sr-only' : 'text-sm text-ink-muted'}>
            {status}
          </p>
          {rec.micBlocked && (
            <p role="alert" className="text-danger">
              {t('lesson.speak.micBlocked')}
            </p>
          )}
          {!same && phase === 'idle' && !working && (
            <div className="flex flex-wrap justify-center gap-x-2">
              {result && (
                <button type="button" className={TEXT_BUTTON} onClick={() => onDone('said')}>
                  {t('recall.meantIt')}
                </button>
              )}
              {shown ? (
                <button ref={ready ? undefined : mainRef} type="button" className={TEXT_BUTTON} onClick={() => onDone(result ? 'tried' : 'looked')}>
                  {t('practice.continue')}
                </button>
              ) : (
                <button type="button" className={TEXT_BUTTON} onClick={() => setRevealed(true)}>
                  {t('recall.reveal')}
                </button>
              )}
            </div>
          )}
        </div>
      </ActionBar>
    </Card>
  )
}
