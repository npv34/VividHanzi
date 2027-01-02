import type { ReadingContent } from '../../content/reading.ts'
import { t } from '../../../i18n/index.ts'
import { QuestionTitle } from '../../practice/components/QuestionHead.tsx'
import { DialogueView } from './DialogueView.tsx'

/** The lesson's dialogue as chat bubbles (tap a word for its meaning), the next line on the main button, then Continue. */
export function DialogueStep({ content, onContinue }: { content: ReadingContent; onContinue: () => void }) {
  return (
    <div className="flex flex-col gap-4">
      <QuestionTitle>{t('lesson.dialogueTitle')}</QuestionTitle>
      <DialogueView content={content} onContinue={onContinue} />
    </div>
  )
}
