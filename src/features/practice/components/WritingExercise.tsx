import { useEffect, useId, useRef, useState } from 'react'
import { Button } from '../../../components/ui/Button.tsx'
import { Card } from '../../../components/ui/Card.tsx'
import { HanziText } from '../../../components/ui/HanziText.tsx'
import { Kbd } from '../../../components/ui/Kbd.tsx'
import { t } from '../../../i18n/index.ts'
import { formatPinyin, type Dictionary } from '../../dictionary/dictionary.ts'
import { useProgress } from '../../progress/progressContext.ts'
import type { StudyItem } from '../../dictionary/studyItem.ts'
import { PinyinText } from '../../dictionary/components/PinyinText.tsx'
import { ToneHanzi } from '../../dictionary/components/ToneHanzi.tsx'
import { useMeaning } from '../../meanings/meaningContext.ts'
import { PenChoice } from '../../settings/components/PenChoice.tsx'
import { useMeaningLanguage } from '../../settings/settingsContext.ts'
import { dictionaryLanguage, meaningText } from '../choiceExercises.ts'
import { SpeakButton } from '../../speech/SpeakButton.tsx'
import { useCanSpeak } from '../../speech/useCanSpeak.ts'
import { useSessionShortcuts } from '../shortcuts.ts'
import type { WritingExercise as WritingExerciseType } from '../types.ts'
import { useElementWidth } from '../useElementWidth.ts'
import { getCharactersToTeach, gradeWriting, NO_HELP, type WritingHelp } from '../writing.ts'
import { LessonFeedback } from '../../lessons/components/LessonFeedback.tsx'
import { ActionBar } from './ActionBar.tsx'
import { LookUpButtons } from './LookUpButtons.tsx'
import { QuestionTitle } from './QuestionHead.tsx'
import { WritingPad, type WritingPadHandle, type WritingPadMode } from './WritingPad.tsx'

/** Below this width (a phone in portrait) only the character being written gets a pad, as big as fits. */
const NARROW_WIDTH = 560
const MAX_NARROW_PAD = 360
/** How long a finished character stays on screen before its pad is replaced by the next one. */
export const PAUSE_AFTER_CHARACTER_MS = 900
/** The pad for learning a character on wider screens. */
const LESSON_PAD = 240

/** A step to learn a new character before writing the item from memory. */
interface Lesson {
  character: string
  mode: Exclude<WritingPadMode, 'memory'>
}

type WritingExerciseProps = {
  exercise: WritingExerciseType
  dictionary: Dictionary
  onAnswer: (correct: boolean) => void
  /** The strokes couldn't be loaded: leave the exercise without counting it. */
  onSkip: () => void
  onLookUp: (item: StudyItem) => void
  /**
   * In a lesson, where writing is being taught: help (hints, missed strokes)
   * still counts as right, only "Show me" as wrong; and a "Skip writing"
   * button (onSkip) stays until the word is written.
   */
  inLesson?: boolean
}

/**
 * Writing exercise: from the meaning and pinyin, the user writes the hanzi
 * one character at a time. Written characters stay in their box. When all
 * are done it is graded (gradeWriting) and the answer is shown, as in a
 * choice question.
 *
 * Characters never written before are taught first: each is traced over
 * its outline, then written with hints (see getCharactersToTeach). Help in
 * those steps doesn't count; only the writing from memory afterwards is graded.
 */
export function WritingExercise({ exercise, dictionary, onAnswer, onSkip, onLookUp, inLesson = false }: WritingExerciseProps) {
  const { item } = exercise
  const meanings = useMeaning()
  const meaningLabel = meaningText(item, meanings(item).source, meanings, dictionaryLanguage([item], useMeaningLanguage()))
  const characters = Array.from(item.entry.hanzi)
  const { progress, markCharactersTaught } = useProgress()
  // Fixed when the exercise opens, so marking a character taught doesn't change it
  const [lessons] = useState<Lesson[]>(() =>
    getCharactersToTeach(item, progress).flatMap((character) => [
      { character, mode: 'trace' },
      { character, mode: 'guided' },
    ]),
  )
  const [lessonIndex, setLessonIndex] = useState(0)
  const lesson = lessons[lessonIndex]
  const padsRef = useRef<HTMLDivElement>(null)
  const width = useElementWidth(padsRef)
  const isNarrow = width !== undefined && width < NARROW_WIDTH
  const [current, setCurrent] = useState(0)
  const [help, setHelp] = useState<WritingHelp>(NO_HELP)
  const [unavailable, setUnavailable] = useState(false)
  const [penOpen, setPenOpen] = useState(false)
  const penPanelId = useId()
  const canSpeak = useCanSpeak()
  /** What was wrong with the last stroke, until a right one. */
  const [wrong, setWrong] = useState<'writing.wrongStroke' | 'writing.backwards'>()
  const padRef = useRef<WritingPadHandle>(null)
  const isDone = current >= characters.length
  const isCorrect = isDone && (inLesson ? !help.revealed : gradeWriting(help))
  // Once all are written, the last pad stays on screen with its character drawn
  const shown = Math.min(current, characters.length - 1)

  const hint = () => {
    if (lesson?.mode === 'trace') return padRef.current?.showStroke()
    // While learning a character, help is free
    if (!lesson) setHelp((previous) => ({ ...previous, hintUsed: true }))
    padRef.current?.hint()
  }
  // A finished character stays on screen for a moment, to see how it came out
  const [pausing, setPausing] = useState(false)
  const pauseTimerRef = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(pauseTimerRef.current), [])
  const afterPause = (advance: () => void) => {
    setPausing(true)
    pauseTimerRef.current = setTimeout(() => {
      setPausing(false)
      advance()
    }, PAUSE_AFTER_CHARACTER_MS)
  }
  const finishLesson = (finished: Lesson) => {
    if (finished.mode === 'guided') markCharactersTaught([finished.character])
    afterPause(() => setLessonIndex((index) => index + 1))
  }
  const reveal = () => {
    setWrong(undefined)
    setHelp((previous) => ({ ...previous, revealed: true }))
    padRef.current?.reveal()
  }
  const next = () => onAnswer(isCorrect)
  const onMistake = (misses: number, backwards: boolean) => {
    setWrong(backwards ? 'writing.backwards' : 'writing.wrongStroke')
    // Help while learning a character doesn't count
    if (!lesson) setHelp((previous) => ({ ...previous, maxMissesOnStroke: Math.max(previous.maxMissesOnStroke, misses) }))
  }
  const onCorrectStroke = () => setWrong(undefined)
  const hasLocalCopy = item.entry.hskLevel !== undefined
  // On wider screens all the pads sit side by side, smaller for words
  const wideSize = characters.length === 1 ? 240 : 150

  const canHint = !unavailable && !pausing
  useSessionShortcuts(isDone ? { Enter: next, ' ': next } : canHint ? { h: hint, H: hint } : {})

  return (
    <Card className="relative flex flex-col gap-4 sm:gap-6">
      <button
        type="button"
        aria-label={t('writing.pen.title')}
        title={t('writing.pen.title')}
        aria-expanded={penOpen}
        aria-controls={penPanelId}
        onClick={() => setPenOpen(!penOpen)}
        className="absolute top-0 right-0 flex size-11 items-center justify-center rounded-xl border border-line bg-surface hover:bg-accent-soft aria-expanded:border-accent aria-expanded:bg-accent-soft"
      >
        <PenIcon />
      </button>
      {/* Clear of the pen button; what was wrong takes the place of the instruction, so the pad does not move */}
      <div className="min-h-11 pr-14">
        <div className={wrong ? 'sr-only' : undefined}>
          <QuestionTitle>{t(lesson ? `writing.${lesson.mode}` : lessons.length > 0 ? 'writing.fromMemory' : 'writing.question')}</QuestionTitle>
        </div>
        <p role="status" className="text-2xl leading-snug font-bold tracking-tight text-danger empty:hidden">
          {wrong && t(wrong)}
        </p>
      </div>
      <div className="flex flex-col items-center gap-2 text-center">
        <p className="text-sm font-medium tracking-wide text-ink-muted uppercase">
          {t(item.kind === 'character' ? 'practice.kind.character' : 'practice.kind.word')}
          {lessons.length > 0 && ` · ${t('writing.step', { step: Math.min(lessonIndex, lessons.length) + 1, total: lessons.length + 1 })}`}
        </p>
        <p className="text-2xl font-medium">{meaningLabel}</p>
        <div className="flex items-center gap-2">
          <PinyinText pinyin={formatPinyin(item.entry)} className="text-lg text-accent-strong" />
          {canSpeak && (
            <SpeakButton text={item.entry.hanzi} label={t('lesson.listen')} className="flex size-11 items-center justify-center rounded-xl border border-line bg-surface text-xl hover:bg-accent-soft" />
          )}
        </div>
      </div>

      <div id={penPanelId} hidden={!penOpen} className="rounded-xl border border-line bg-paper p-2">
        <PenChoice compact />
      </div>

      <div ref={padsRef}>
        {lesson ? (
          <div className="flex justify-center">
            <WritingPad
              key={lessonIndex}
              ref={padRef}
              hanzi={lesson.character}
              mode={lesson.mode}
              hasLocalCopy={hasLocalCopy}
              size={isNarrow ? Math.min(width, MAX_NARROW_PAD) : LESSON_PAD}
              onMistake={onMistake}
              onCorrectStroke={onCorrectStroke}
              onDone={() => finishLesson(lesson)}
              onUnavailable={() => setUnavailable(true)}
            />
          </div>
        ) : isNarrow ? (
          <div className="flex flex-col items-center gap-3">
            {characters.length > 1 && (
              <CharacterProgress characters={characters} current={current} />
            )}
            <WritingPad
              key={shown}
              ref={padRef}
              hanzi={characters[shown]!}
              hasLocalCopy={hasLocalCopy}
              size={Math.min(width, MAX_NARROW_PAD)}
              onMistake={onMistake}
              onCorrectStroke={onCorrectStroke}
              // Its pad is replaced by the next character's: pause first (not after the last one, which stays)
              onDone={() => (shown + 1 < characters.length ? afterPause(() => setCurrent(shown + 1)) : setCurrent(shown + 1))}
              onUnavailable={() => setUnavailable(true)}
            />
          </div>
        ) : (
          <ol aria-label={t('writing.characters')} className="flex flex-wrap justify-center gap-3">
            {characters.map((character, index) => (
              <li key={index}>
                {index <= current ? (
                  <WritingPad
                    ref={index === current ? padRef : undefined}
                    hanzi={character}
                    hasLocalCopy={hasLocalCopy}
                    size={wideSize}
                    onMistake={onMistake}
                    onCorrectStroke={onCorrectStroke}
                    onDone={() => setCurrent(index + 1)}
                    onUnavailable={() => setUnavailable(true)}
                  />
                ) : (
                  // Characters still to write: an empty box
                  <div aria-hidden="true" className="rounded-xl border border-dashed border-line" style={{ width: wideSize, height: wideSize }} />
                )}
              </li>
            ))}
          </ol>
        )}
      </div>

      {isDone && !unavailable && <LookUpButtons item={item} dictionary={dictionary} onLookUp={onLookUp} />}
      {isDone && !unavailable ? (
        <LessonFeedback
          correct={isCorrect}
          labelAnswer={false}
          title={t(help.revealed ? 'writing.revealed' : gradeWriting(help) ? 'practice.choice.correct' : 'writing.withHelp')}
          answer={
            <>
              <ToneHanzi entry={item.entry} /> <PinyinText pinyin={formatPinyin(item.entry)} /> <span className="text-ink-muted">{meaningLabel}</span>
            </>
          }
          onContinue={next}
        />
      ) : (
        <ActionBar>
          <div className="flex flex-col gap-2">
            {unavailable ? (
              <Button variant="secondary" className="min-h-11 w-full" onClick={onSkip}>
                {t('writing.skip')}
              </Button>
            ) : lesson ? (
              <Button variant="secondary" className="min-h-11 w-full" aria-keyshortcuts="H" disabled={pausing} onClick={hint}>
                {t(lesson.mode === 'trace' ? 'writing.strokeAgain' : 'writing.hint')} <Kbd>H</Kbd>
              </Button>
            ) : (
              <div className="grid grid-cols-2 gap-3">
                <Button variant="secondary" className="min-h-11" aria-keyshortcuts="H" disabled={pausing} onClick={hint}>
                  {t('writing.hint')} <Kbd>H</Kbd>
                </Button>
                <Button variant="secondary" className="min-h-11" disabled={pausing} onClick={reveal}>
                  {t('writing.showMe')}
                </Button>
              </div>
            )}
            {/* Tracing needs a pointer: whoever can't draw must have a way on */}
            {(inLesson || lesson) && !unavailable && (
              <Button variant="secondary" className="min-h-11 self-center px-3 py-1.5 text-sm" onClick={onSkip}>
                {t(inLesson ? 'writing.skipLesson' : 'writing.skip')}
              </Button>
            )}
          </div>
        </ActionBar>
      )}
    </Card>
  )
}

function PenIcon() {
  return (
    <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 20l1-5L16 4l4 4L9 19zM13.5 6.5l4 4" />
    </svg>
  )
}

/**
 * On a phone, where only one pad fits: the word's characters as small boxes,
 * written ones filled in and the one being written marked.
 */
function CharacterProgress({ characters, current }: { characters: string[]; current: number }) {
  return (
    <ol aria-label={t('writing.characters')} className="flex gap-2">
      {characters.map((character, index) => (
        <li
          key={index}
          aria-current={index === current ? 'step' : undefined}
          className={`flex size-10 items-center justify-center rounded-lg border text-2xl ${
            index === current ? 'border-2 border-accent' : index < current ? 'border-line' : 'border-dashed border-line'
          }`}
        >
          {index < current && <HanziText>{character}</HanziText>}
        </li>
      ))}
    </ol>
  )
}
