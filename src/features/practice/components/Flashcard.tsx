import { HANGUL } from '../../../languages/script.ts'
import { useEffect, useRef, useState } from 'react'
import { Button } from '../../../components/ui/Button.tsx'
import { Card } from '../../../components/ui/Card.tsx'
import { Kbd } from '../../../components/ui/Kbd.tsx'
import { t, type MessageKey } from '../../../i18n/index.ts'
import { formatPinyin, getMeanings, type Dictionary } from '../../dictionary/dictionary.ts'
import { getRelatedItems, type StudyItem } from '../../dictionary/studyItem.ts'
import type { SkillResults } from '../../progress/skills.ts'
import { useSessionShortcuts } from '../shortcuts.ts'
import type { FlashcardExercise } from '../types.ts'
import { useMeaning } from '../../meanings/meaningContext.ts'
import { useMeaningLanguage } from '../../settings/settingsContext.ts'
import { ActionBar } from './ActionBar.tsx'
import { QuestionTitle } from './QuestionHead.tsx'
import { LessonExample } from '../../lessons/components/LessonExample.tsx'
import { LookUpButtons } from './LookUpButtons.tsx'
import { PinyinText } from '../../dictionary/components/PinyinText.tsx'
import { ToneHanzi } from '../../dictionary/components/ToneHanzi.tsx'

/** Maximum number of related items shown (a character can appear in many words). */
const MAX_RELATED_ITEMS = 4

type FlashcardProps = {
  exercise: FlashcardExercise
  dictionary: Dictionary
  /** Correct only if both were known; `skills` says which one was. */
  onAnswer: (correct: boolean, skills: SkillResults) => void
  onLookUp: (item: StudyItem) => void
}

/**
 * The four self-grading buttons, in key order. Knowing only one of the two
 * counts as a miss for spaced repetition, but each skill keeps its own
 * result, so later sessions test the weaker one more (see pickDefinition).
 */
const GRADES = [
  { label: 'practice.knewNeither', pinyin: false, meaning: false },
  { label: 'practice.knewPinyin', pinyin: true, meaning: false },
  { label: 'practice.knewMeaning', pinyin: false, meaning: true },
  { label: 'practice.knewBoth', pinyin: true, meaning: true },
] as const satisfies readonly { label: MessageKey; pinyin: boolean; meaning: boolean }[]

/** A Korean word is read as it is written: known or not. */
const KOREAN_GRADES = [
  { label: 'practice.knewNot', pinyin: false, meaning: false },
  { label: 'practice.knewIt', pinyin: true, meaning: true },
] as const satisfies readonly { label: MessageKey; pinyin: boolean; meaning: boolean }[]

export function Flashcard({ exercise, dictionary, onAnswer, onLookUp }: FlashcardProps) {
  const [isRevealed, setIsRevealed] = useState(false)
  const answerRef = useRef<HTMLDivElement>(null)
  const { item } = exercise
  const grades = HANGUL.test(item.entry.hanzi) ? KOREAN_GRADES : GRADES
  const reveal = () => setIsRevealed(true)
  const grade = ({ pinyin, meaning }: { pinyin: boolean; meaning: boolean }) => onAnswer(pinyin && meaning, { pinyin, meaning })
  useSessionShortcuts(
    isRevealed
      ? Object.fromEntries(grades.map((option, index) => [String(index + 1), () => grade(option)]))
      : { ' ': reveal, Enter: reveal },
  )

  // On reveal, the "Show answer" button disappears: we move focus to the
  // answer so the keyboard and screen reader stay in place.
  useEffect(() => {
    if (isRevealed) answerRef.current?.focus()
  }, [isRevealed])

  return (
    <Card className="flex flex-col items-center gap-3 sm:gap-6 text-center">
      <QuestionTitle>{t('practice.flashcardQuestion')}</QuestionTitle>
      {/* In the middle while it is all there is; tone colors give away the pronunciation: only after showing the answer */}
      <div className={`flex items-center ${isRevealed ? '' : 'min-h-[45dvh]'}`}>
        <ToneHanzi entry={item.entry} showTones={isRevealed} className="text-7xl leading-tight sm:text-8xl" />
      </div>

      {isRevealed && (
        <div
          ref={answerRef}
          role="group"
          tabIndex={-1}
          aria-label={t('practice.answer')}
          className="flex w-full flex-col items-center gap-4 sm:gap-6 outline-none"
        >
          <FlashcardAnswer item={item} dictionary={dictionary} />
          <LookUpButtons item={item} dictionary={dictionary} onLookUp={onLookUp} />
        </div>
      )}
      <ActionBar>
        {isRevealed ? (
          <fieldset>
            <legend className="mb-2 w-full text-center text-sm text-ink-muted">{t('practice.whatDidYouKnow')}</legend>
            <div className={`grid gap-2 ${grades.length === 2 ? 'grid-cols-2' : 'grid-cols-4'}`}>
              {grades.map((option, index) => (
                <Button
                  key={option.label}
                  variant={option.pinyin && option.meaning ? 'primary' : 'secondary'}
                  className="min-h-11 px-2 py-2 text-sm"
                  aria-keyshortcuts={String(index + 1)}
                  onClick={() => grade(option)}
                >
                  {t(option.label)} <Kbd>{String(index + 1)}</Kbd>
                </Button>
              ))}
            </div>
          </fieldset>
        ) : (
          <Button className="min-h-11 w-full" aria-keyshortcuts="Space" onClick={reveal}>
            {t('practice.showAnswer')} <Kbd>Space</Kbd>
          </Button>
        )}
      </ActionBar>
    </Card>
  )
}

function FlashcardAnswer({ item, dictionary }: { item: StudyItem; dictionary: Dictionary }) {
  const related = getRelatedItems(dictionary, item).slice(0, MAX_RELATED_ITEMS)
  const meaning = useMeaning()(item)
  const dictionaryMeanings = getMeanings(item.entry.meanings, useMeaningLanguage())

  return (
    <div className="flex w-full flex-col items-center gap-4">
      <p className="text-2xl font-medium text-accent-strong">
        <PinyinText pinyin={formatPinyin(item.entry)} />
      </p>
      {meaning.source === 'set' ? (
        <>
          <p className="text-lg">{meaning.text}</p>
          {dictionaryMeanings.length > 0 && (
            <div className="text-sm text-ink-muted">
              <p className="font-medium">{t('practice.dictionaryMeanings')}</p>
              <ul className="space-y-0.5">
                {dictionaryMeanings.map((text) => (
                  <li key={text}>{text}</li>
                ))}
              </ul>
            </div>
          )}
        </>
      ) : (
        <ul className="space-y-1 text-lg">
          {dictionaryMeanings.map((text) => (
            <li key={text}>{text}</li>
          ))}
        </ul>
      )}

      <LessonExample item={item} />

      {related.length > 0 && (
        <div className="w-full border-t border-line pt-4">
          <p className="mb-2 text-sm text-ink-muted">
            {t(item.kind === 'word' ? 'practice.charactersInWord' : 'practice.wordsWithCharacter')}
          </p>
          <ul className="flex flex-wrap justify-center gap-2">
            {related.map(({ entry }) => (
              <li key={entry.id} className="rounded-lg bg-paper px-3 py-1.5">
                <ToneHanzi entry={entry} className="mr-2 text-lg" />
                <PinyinText pinyin={formatPinyin(entry)} className="text-sm text-ink-muted" />
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
