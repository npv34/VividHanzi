import { useEffect, useState } from 'react'
import { Card } from '../../../components/ui/Card.tsx'
import { t, type MessageKey } from '../../../i18n/index.ts'
import type { Dictionary } from '../../dictionary/dictionary.ts'
import { getStudyItemId, type StudyItem } from '../../dictionary/studyItem.ts'
import { dictionaryLanguage, getPinyinLabel, isCorrectOption, meaningText } from '../choiceExercises.ts'
import type { ChoiceExercise, ChoiceExerciseType } from '../types.ts'
import { getOptionState, optionColumns } from '../choiceState.ts'
import { useMeaning } from '../../meanings/meaningContext.ts'
import { useMeaningLanguage, useSettings } from '../../settings/settingsContext.ts'
import { canSpeak, speak } from '../../speech/speech.ts'
import { SpeakButtons } from '../../lessons/components/SpeakButtons.tsx'
import { AnswerFeedback, CheckBar, OptionButton } from './ChoiceParts.tsx'
import { useCheckedChoice } from './useCheckedChoice.ts'
import { PinyinText } from '../../dictionary/components/PinyinText.tsx'
import { ToneHanzi } from '../../dictionary/components/ToneHanzi.tsx'
import { textLanguage } from '../../../languages/script.ts'

const QUESTIONS: Record<ChoiceExerciseType, MessageKey> = {
  'meaning-choice': 'practice.choice.meaningQuestion',
  'pinyin-choice': 'practice.choice.pinyinQuestion',
  'hanzi-choice': 'practice.choice.hanziQuestion',
}

type ChoiceQuestionProps = {
  exercise: ChoiceExercise
  dictionary: Dictionary
  onAnswer: (correct: boolean) => void
  onLookUp: (item: StudyItem) => void
}

/**
 * Multiple-choice question. Pick an option, then "Check" grades it (the
 * correct one in green, the picked one in red if wrong) and shows the full
 * answer; "Continue" moves on to the next exercise.
 */
export function ChoiceQuestion({ exercise, dictionary, onAnswer, onLookUp }: ChoiceQuestionProps) {
  const [selected, setSelected] = useState<StudyItem>()
  const { type, item, options, meaningSource } = exercise
  const meanings = useMeaning()
  // hanzi-choice shows one meaning (the question); the others show one per option
  const language = dictionaryLanguage(type === 'hanzi-choice' ? [item] : options, useMeaningLanguage())
  const isAnswered = selected !== undefined
  const isCorrect = isAnswered && isCorrectOption(exercise, selected)
  const next = () => onAnswer(isCorrect)
  const choice = useCheckedChoice(options.length, (index) => setSelected(options[index]), next)
  const { autoSpeak } = useSettings().settings
  // Hearing the word gives away pinyin and hanzi answers: only a meaning question reads it before answering
  const hearFirst = type === 'meaning-choice'
  const hanzi = item.entry.hanzi
  useEffect(() => {
    if ((hearFirst || isAnswered) && autoSpeak && canSpeak(textLanguage(hanzi))) speak(hanzi)
  }, [hearFirst, isAnswered, autoSpeak, hanzi])
  const label = (option: StudyItem) =>
    type === 'hanzi-choice' ? option.entry.hanzi : type === 'pinyin-choice' ? getPinyinLabel(option) : meaningText(option, meaningSource, meanings, language)

  return (
    <Card className="flex flex-col gap-3 sm:gap-6">
      <div className="flex flex-col items-center gap-2 text-center sm:gap-3">
        <p className="text-sm font-medium tracking-wide text-ink-muted uppercase">
          {t(item.kind === 'character' ? 'practice.kind.character' : 'practice.kind.word')}
        </p>
        {type === 'hanzi-choice' ? (
          <p className="text-2xl font-medium">{meaningText(item, meaningSource, meanings, language)}</p>
        ) : (
          // If the question is about pronunciation, tone colors do not appear until answered
          <ToneHanzi
            entry={item.entry}
            showTones={isAnswered || type !== 'pinyin-choice'}
            className="text-6xl leading-tight sm:text-8xl"
          />
        )}
        {hearFirst && !isAnswered && <SpeakButtons text={hanzi} />}
        <h2 className="text-lg text-ink-muted">{t(QUESTIONS[type])}</h2>
      </div>

      <ul aria-label={t('practice.choice.options')} className={`grid gap-2 sm:gap-3 ${optionColumns(options.map(label))}`}>
        {options.map((option, index) => (
          <li key={getStudyItemId(option)}>
            <OptionButton
              shortcut={String(index + 1)}
              state={getOptionState(isAnswered, isCorrectOption(exercise, option), index === choice.selected)}
              disabled={isAnswered}
              onSelect={() => choice.select(index)}
              onEnter={() => {
                choice.select(index)
                choice.check()
              }}
            >
              {type === 'hanzi-choice' ? (
                <ToneHanzi entry={option.entry} className="text-3xl" />
              ) : (
                <span className="text-lg">{type === 'pinyin-choice' ? <PinyinText pinyin={label(option)} showTones={false} /> : label(option)}</span>
              )}
            </OptionButton>
          </li>
        ))}
      </ul>

      {isAnswered ? (
        <AnswerFeedback item={item} meaningSource={meaningSource} isCorrect={isCorrect} dictionary={dictionary} onLookUp={onLookUp} onContinue={next} />
      ) : (
        <CheckBar disabled={choice.selected === null} onCheck={choice.check} />
      )}
    </Card>
  )
}
