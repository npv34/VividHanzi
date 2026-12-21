import { useState } from 'react'
import { Button } from '../../../components/ui/Button.tsx'
import { ActionBar } from '../../practice/components/ActionBar.tsx'
import { t } from '../../../i18n/index.ts'
import type { ReadingContent } from '../../content/reading.ts'
import { DialogueView } from './DialogueView.tsx'

/** The lesson's dialogue as chat bubbles (tap a word for its meaning), then Continue; before any line was asked for, that button says it skips the dialogue. */
export function DialogueStep({ content, onContinue }: { content: ReadingContent; onContinue: () => void }) {
  const [started, setStarted] = useState(content.paragraphs.length === 0)
  return (
    <div className="flex flex-col gap-4">
      <DialogueView content={content} onStart={() => setStarted(true)} />
      <ActionBar>
        <Button variant={started ? 'primary' : 'secondary'} className="min-h-11 w-full" onClick={onContinue}>
          {t(started ? 'practice.continue' : 'lesson.skipDialogue')}
        </Button>
      </ActionBar>
    </div>
  )
}
