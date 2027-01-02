import { useEffect, useState } from 'react'
import { Card } from '../../../components/ui/Card.tsx'
import type { AskBlock } from '../../content/lecture.ts'
import { pickLocalized } from '../../content/localized.ts'
import { AskTeacher } from '../../lectureAsk/AskTeacher.tsx'
import { optionColumns } from '../../practice/choiceState.ts'
import { useSettings } from '../../settings/settingsContext.ts'
import { canSpeak, speak } from '../../speech/speech.ts'
import { QuestionHead, QuestionTitle } from '../../practice/components/QuestionHead.tsx'
import { AnswerOptions } from './AnswerOptions.tsx'
import { LessonFeedback } from './LessonFeedback.tsx'
import { SpeakButtons } from './SpeakButtons.tsx'
import { MascotSays } from '../../../components/ui/Mascot.tsx'
import { textLanguage } from '../../../languages/script.ts'

/** A quiz inside a lecture: sometimes something to hear first, and the teacher's explanation after the answer. */
export function LectureQuestion({ block, onAnswer }: { block: AskBlock; onAnswer: (correct: boolean) => void }) {
  const [selected, setSelected] = useState<number>()
  const { meaningLanguage } = useSettings().settings
  const { question, listen, explain } = block
  // What there is to hear is the question itself, so it does not depend on the voice button
  useEffect(() => {
    if (listen && canSpeak(textLanguage(listen))) speak(listen)
  }, [listen])
  const correct = selected === question.answer
  const options = question.options.map((option) => pickLocalized(option, meaningLanguage))

  return (
    <Card className="flex flex-col gap-6">
      {listen ? (
        <QuestionHead title={pickLocalized(question.prompt, meaningLanguage)}>
          <MascotSays><SpeakButtons text={listen} big /></MascotSays>
        </QuestionHead>
      ) : (
        <QuestionTitle>{pickLocalized(question.prompt, meaningLanguage)}</QuestionTitle>
      )}
      <AnswerOptions
        options={options.map((text, index) => ({
          key: String(index),
          correct: index === question.answer,
          content: <span className="text-lg">{text}</span>,
          select: () => setSelected(index),
        }))}
        onContinue={() => onAnswer(correct)}
        columns={optionColumns(options)}
      />
      {selected !== undefined && (
        <LessonFeedback correct={correct} answer={options[question.answer]} translation={pickLocalized(explain, meaningLanguage)} onContinue={() => onAnswer(correct)} />
      )}
      {selected !== undefined && <AskTeacher block={block} />}
    </Card>
  )
}
