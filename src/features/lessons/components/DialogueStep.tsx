import type { ReadingContent } from '../../content/reading.ts'
import { DialogueView } from './DialogueView.tsx'

/** The lesson's dialogue as chat bubbles (tap a word for its meaning), the next line on the main button, then Continue. */
export function DialogueStep({ content, onContinue }: { content: ReadingContent; onContinue: () => void }) {
  return <DialogueView content={content} onContinue={onContinue} />
}
