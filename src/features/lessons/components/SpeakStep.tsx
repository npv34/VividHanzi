import { useEffect, useState } from 'react'
import { Button } from '../../../components/ui/Button.tsx'
import { Card } from '../../../components/ui/Card.tsx'
import { t } from '../../../i18n/index.ts'
import { textLanguage } from '../../../languages/script.ts'
import type { LessonSentence } from '../../content/course.ts'
import { pickLocalized } from '../../content/localized.ts'
import { ActionBar } from '../../practice/components/ActionBar.tsx'
import { useSettings } from '../../settings/settingsContext.ts'
import { MicIcon } from '../../speech/icons.tsx'
import { canSpeak as canSpeakNow, speak, stopSpeaking } from '../../speech/speech.ts'
import { useCanSpeak } from '../../speech/useCanSpeak.ts'
import { CorrectSound, FixButton, LookAt, PlayMine, ScorerStatus, SpeakStatus } from './PronunciationParts.tsx'
import { SaidSentence, type SaidMark } from './SaidSentence.tsx'
import type { SaidUnit } from './saidUnits.ts'
import { QuestionTitle } from '../../practice/components/QuestionHead.tsx'
import { SpeakButtons } from './SpeakButtons.tsx'
import { PinyinToggle } from './ToneChips.tsx'
import { useOwnVoice } from './useOwnVoice.ts'
import { usePronunciation, type Pronunciation } from './usePronunciation.ts'
import { verdictTitle } from './verdictText.ts'
import { VoiceMeter } from './VoiceMeter.tsx'
import { WordMeaning } from './WordMeaning.tsx'

const TEXT_BUTTON = 'min-h-11 px-3 text-sm text-ink-muted hover:underline'

/** One reading of the sentence, checked, with the characters put right on their own since. */
export type CheckedReading = { recording: Blob; parts: NonNullable<Pronunciation['parts']>; fixed: readonly number[]; good: boolean }

type SpeakStepProps = {
  sentence: LessonSentence
  onContinue: () => void
  /** Leaves the speaking, for a learner who cannot talk where they are. */
  onCannotSpeak?: () => void
  /** Each time the sentence was read and checked, and again when a character of it is put right. */
  onRead?: ((reading: CheckedReading) => void) | undefined
}

/**
 * Read a sentence aloud: one tap, and it ends by itself. The sentence is also the result, each
 * character in the color of how it was said. Checked on the device; it is not graded.
 */
export function SpeakStep({ sentence, onContinue, onCannotSpeak, onRead }: SpeakStepProps) {
  const { meaningLanguage, autoSpeak } = useSettings().settings
  const speaks = useCanSpeak()
  const { rec, ownVoice, pause } = useOwnVoice()
  const said = usePronunciation(sentence, rec, false)
  const { state, verdict, good, mainRef } = said
  // Right at once, or put right since
  const right = good || said.allFixed
  const toFix = said.firstWrong !== undefined
  const [tapped, setTapped] = useState<number>()
  const [pinyinHidden, setPinyinHidden] = useState(false)
  const text = sentence.words.map((word) => word.text).join('')

  // Leaving the step: no voice goes on (the hooks stop the playback and release the microphone)
  useEffect(() => stopSpeaking, [])
  // The sentence to copy is heard first, like a new word
  useEffect(() => {
    if (autoSpeak && canSpeakNow(textLanguage(text))) speak(text)
  }, [autoSpeak, text])

  const { parts, fixed } = said
  const { blob } = rec
  useEffect(() => {
    if (blob && parts) onRead?.({ recording: blob, parts, fixed, good })
    // onRead is new at each render: only a new result is told
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blob, parts, fixed, good])

  const pick = (unit: SaidUnit, mark: SaidMark | undefined) => {
    if (mark === 'wrong') return said.look(unit.indexes.find((i) => said.marks?.[i] === 'wrong'))
    pause()
    if (speaks) speak(unit.text)
    setTapped(unit.word !== undefined && sentence.words[unit.word]!.pinyin ? unit.word : undefined)
  }
  const again = (
    <Button ref={right || toFix ? undefined : mainRef} variant={right || toFix ? 'secondary' : 'primary'} className="w-full" onClick={said.record}>
      <MicIcon />
      {t(right ? 'lesson.speak.again' : 'lesson.speak.againSentence')}
    </Button>
  )
  return (
    <Card className="flex flex-col gap-4">
      <QuestionTitle>{t('lesson.speak.title')}</QuestionTitle>
      {/* Nothing is heard while the microphone is open: a tap would read into the recording */}
      <SaidSentence sentence={sentence} marks={said.marks} lit={said.lit} hidePinyin={pinyinHidden} onPick={(state === 'ready' || state === 'result') && !said.starting ? pick : undefined} />
      <p className="text-center">{pickLocalized(sentence.translation, meaningLanguage)}</p>
      {/* Out of the way while reading */}
      {tapped !== undefined && (state === 'ready' || state === 'result') && <WordMeaning sentence={sentence} index={tapped} onClose={() => setTapped(undefined)} />}
      {state !== 'recording' && state !== 'analysing' && (
        <div className="flex flex-wrap justify-center gap-2">
          <SpeakButtons text={text}>
            {ownVoice && !said.starting && <PlayMine voice={ownVoice} className="flex min-h-11 items-center justify-center gap-2 rounded-xl border border-line bg-surface px-3 hover:bg-accent-soft" />}
            {sentence.words.some((word) => word.pinyin) && <PinyinToggle hidden={pinyinHidden} onToggle={() => setPinyinHidden(!pinyinHidden)} />}
          </SpeakButtons>
        </div>
      )}
      <LookAt said={said} sentence={sentence} recording={rec.blob} />
      {said.checkable && <ScorerStatus lang={said.lang} />}
      <p className="text-center text-sm text-ink-muted">{t('lesson.speak.private')}</p>

      <ActionBar tone={verdict ? (right ? 'correct' : 'wrong') : 'neutral'}>
        <div className="flex flex-col items-center gap-2 text-center">
          {good && <CorrectSound />}
          {verdict ? (
            <>
              <p className={`anim-up w-full text-left text-lg font-semibold ${right ? 'text-success' : 'text-danger'}`}>
                <span aria-hidden="true">{right ? '✓ ' : '✕ '}</span>
                {verdictTitle(said, false)}
              </p>
              <FixButton ref={mainRef} said={said} />
              {right && (
                <Button ref={mainRef} className="w-full" onClick={onContinue}>
                  {t('practice.continue')}
                </Button>
              )}
              {again}
            </>
          ) : state === 'recording' ? (
            <VoiceMeter ref={mainRef} level={rec.level} onStop={said.stop} />
          ) : (
            <Button ref={mainRef} className="min-h-16 w-full text-lg" disabled={state === 'analysing' || said.starting} onClick={said.record}>
              <MicIcon />
              {t('lesson.speak.record')}
            </Button>
          )}
          <SpeakStatus said={said} word={false} heardNothing={rec.heardNothing} />
          {rec.micBlocked && (
            <p role="alert" className="text-danger">
              {t('lesson.speak.micBlocked')}
            </p>
          )}
          {!right && (
            <div className="flex flex-wrap justify-center gap-x-2">
              <button type="button" className={TEXT_BUTTON} onClick={onContinue}>
                {t('practice.continue')}
              </button>
              {onCannotSpeak && !verdict && state === 'ready' && (
                <button type="button" className={TEXT_BUTTON} onClick={onCannotSpeak}>
                  {t('lesson.speak.cannotNow')}
                </button>
              )}
            </div>
          )}
        </div>
      </ActionBar>
    </Card>
  )
}
