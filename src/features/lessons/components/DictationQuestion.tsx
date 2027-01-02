import { useEffect, useId, useState } from 'react'
import { Card } from '../../../components/ui/Card.tsx'
import { HanziText } from '../../../components/ui/HanziText.tsx'
import { MascotSays } from '../../../components/ui/Mascot.tsx'
import { t } from '../../../i18n/index.ts'
import { textLanguage } from '../../../languages/script.ts'
import { pickLocalized } from '../../content/localized.ts'
import { PinyinText } from '../../dictionary/components/PinyinText.tsx'
import { CheckBar } from '../../practice/components/ChoiceParts.tsx'
import { useSettings } from '../../settings/settingsContext.ts'
import { canSpeak, speak } from '../../speech/speech.ts'
import { isDictationCorrect } from '../exercises.ts'
import { sentenceText } from '../studiedSentences.ts'
import type { LessonExercise } from '../types.ts'
import { QuestionHead } from '../../practice/components/QuestionHead.tsx'
import { LessonFeedback } from './LessonFeedback.tsx'
import { SpeakButtons } from './SpeakButtons.tsx'

type Props = {
  exercise: Extract<LessonExercise, { type: 'dictation' }>
  onAnswer: (correct: boolean) => void
}

/** Hear a sentence, type it; "Check" grades. */
export function DictationQuestion({ exercise, onAnswer }: Props) {
  const [typed, setTyped] = useState('')
  const [checked, setChecked] = useState(false)
  const inputId = useId()
  const { meaningLanguage } = useSettings().settings
  const { sentence } = exercise
  const full = sentenceText(sentence)
  const language = textLanguage(full)
  const pinyin = sentence.words.flatMap((word) => word.pinyin ?? []).join(' ')
  const correct = isDictationCorrect(sentence, typed)
  useEffect(() => {
    if (canSpeak(language)) speak(full)
  }, [language, full])

  return (
    <Card className="flex flex-col gap-4">
      <QuestionHead title={t('lesson.dictationQuestion')}>
        <MascotSays><SpeakButtons text={full} big /></MascotSays>
      </QuestionHead>
      <form
        className="flex flex-col gap-2"
        onSubmit={(event) => {
          event.preventDefault()
          if (typed.trim() !== '') setChecked(true)
        }}
      >
        <label htmlFor={inputId} className="text-sm text-ink-muted">
          {t(language === 'ko' ? 'lesson.dictationHintKo' : 'lesson.dictationHint')}
        </label>
        <input
          id={inputId}
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
          readOnly={checked}
          lang={language}
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          className="w-full rounded-xl border border-line bg-surface px-4 py-2.5 text-xl"
        />
      </form>
      {checked ? (
        <LessonFeedback
          correct={correct}
          answer={
            <>
              <HanziText>{full}</HanziText>
              {pinyin && <PinyinText pinyin={pinyin} className="block text-base" />}
              {!correct && <span className="block text-base text-ink-muted">{t('lesson.dictationYours', { text: typed.trim() })}</span>}
            </>
          }
          translation={pickLocalized(sentence.translation, meaningLanguage)}
          speakText={full}
          sentence
          onContinue={() => onAnswer(correct)}
        />
      ) : (
        <CheckBar disabled={typed.trim() === ''} onCheck={() => setChecked(true)} />
      )}
    </Card>
  )
}
