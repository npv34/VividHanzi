import { Button } from '../../../components/ui/Button.tsx'
import { t } from '../../../i18n/index.ts'
import type { LessonSentence } from '../../content/course.ts'
import { MicIcon } from '../../speech/icons.tsx'
import { SpeakButton } from '../../speech/SpeakButton.tsx'
import { CorrectSound, FixButton, LookAt, PlayMine, ScorerStatus, SpeakStatus } from './PronunciationParts.tsx'
import { SaidSentence } from './SaidSentence.tsx'
import type { OwnVoice } from './useOwnVoice.ts'
import { usePronunciation, type VoiceRecording } from './usePronunciation.ts'
import { verdictTitle } from './verdictText.ts'
import { VoiceMeter } from './VoiceMeter.tsx'

const LISTEN = 'flex min-h-11 items-center justify-center gap-2 rounded-xl border border-line bg-surface px-3 hover:bg-accent-soft'

/**
 * Saying a word, or an example of a lecture, inside its card: the microphone, then the word again with
 * each character in the color of how it was said. Practice is never required. The sentence to read has
 * its own screen (SpeakStep).
 */
export function PronunciationPractice({ sentence, word = false, rec, ownVoice, readyTip }: { sentence: LessonSentence; word?: boolean; rec: VoiceRecording; ownVoice?: OwnVoice | undefined; readyTip?: string }) {
  const said = usePronunciation(sentence, rec, word)
  const { state, verdict, marks, good, mainRef } = said
  const right = good || said.allFixed
  const text = sentence.words.map((w) => w.text).join('')
  const showsResult = state === 'result' && verdict !== undefined

  return (
    <div className="flex w-full flex-col items-center gap-3 text-center">
      {showsResult ? (
        <div className={`flex w-full flex-col items-center gap-3 rounded-2xl border p-4 ${right ? 'border-success/40 bg-success-soft' : 'border-danger/40 bg-danger-soft'}`}>
          {good && <CorrectSound />}
          <p className={`text-lg font-semibold ${right ? 'text-success' : 'text-danger'}`}>
            <span aria-hidden="true">{right ? '✓ ' : '✕ '}</span>
            {verdictTitle(said, word)}
          </p>
          {marks && (
            <div className="rounded-xl bg-surface px-3 py-2">
              <SaidSentence sentence={sentence} marks={marks} {...(said.firstWrong !== undefined && { onPick: (unit, mark) => mark === 'wrong' && said.look(unit.indexes.find((i) => marks[i] === 'wrong')) })} />
            </div>
          )}
          <div className="flex flex-wrap justify-center gap-2">
            <SpeakButton text={text} className={LISTEN} label={t('lesson.speak.listenModel')}>
              {t('lesson.speak.listenModel')}
            </SpeakButton>
            {ownVoice && <PlayMine voice={ownVoice} className={LISTEN} />}
          </div>
          {!right && <FixButton said={said} variant="secondary" />}
          <LookAt said={said} sentence={sentence} recording={rec.blob} />
        </div>
      ) : (
        state === 'ready' && readyTip && <p className="rounded-xl bg-accent-soft px-3 py-2 text-sm text-accent-strong">{t('lesson.speak.tipPrefix', { tip: readyTip })}</p>
      )}
      {/* A single character has nothing to follow */}
      {(state === 'recording' || state === 'analysing') && said.syllables > 1 && <SaidSentence sentence={sentence} lit={said.lit} />}
      {state === 'recording' ? (
        <VoiceMeter ref={mainRef} level={rec.level} onStop={said.stop} />
      ) : (
        // Secondary: the card's own "Continue" is the main button
        <Button ref={mainRef} variant="secondary" className="min-h-14 w-full" disabled={state === 'analysing' || said.starting} onClick={said.record}>
          <MicIcon />
          {t(showsResult ? (right ? 'lesson.speak.again' : 'lesson.speak.tryAgain') : 'lesson.speak.record')}
        </Button>
      )}
      <SpeakStatus said={said} word={word} heardNothing={rec.heardNothing} />
      {showsResult && !right && (
        <button type="button" className="min-h-11 text-sm text-ink-muted hover:underline" onClick={said.dismiss}>
          {t('lesson.speak.later')}
        </button>
      )}
      {/* Not while the microphone opens: playback would end up in the new recording */}
      {state === 'ready' && !said.starting && ownVoice && <PlayMine voice={ownVoice} className={LISTEN} />}
      {rec.micBlocked && (
        <p role="alert" className="text-danger">
          {t('lesson.speak.micBlocked')}
        </p>
      )}
      {/* On a word card the download offer only comes once the learner has tried */}
      {said.checkable && (rec.blob || !word) && <ScorerStatus lang={said.lang} />}
    </div>
  )
}
