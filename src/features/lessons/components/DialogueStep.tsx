import { Button } from '../../../components/ui/Button.tsx'
import { ActionBar } from '../../practice/components/ActionBar.tsx'
import { t } from '../../../i18n/index.ts'
import type { ReadingContent } from '../../content/reading.ts'
import { DialogueView } from './DialogueView.tsx'

/** The lesson's dialogue as chat bubbles (tap a word for its meaning), then Continue. */
export function DialogueStep({ content, onContinue }: { content: ReadingContent; onContinue: () => void }) {
  return (
    <div className="flex flex-col gap-4">
      <DialogueView content={content} />
      <ActionBar>
        <Button className="min-h-11 w-full" onClick={onContinue}>
          {t('practice.continue')}
        </Button>
      </ActionBar>
    </div>
  )
}
