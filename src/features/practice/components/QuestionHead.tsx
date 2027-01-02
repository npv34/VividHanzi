import type { ReactNode } from 'react'
import { t } from '../../../i18n/index.ts'

/** What to do, in large type at the top of the question. */
export const QuestionTitle = ({ children }: { children: ReactNode }) => <h2 className="w-full text-left text-2xl leading-snug font-bold tracking-tight">{children}</h2>

/**
 * The title, then what is asked about in the middle of a space of its own, so the options come down to the thumb.
 * The space follows the screen, not the room left: the options stay in place when the answer comes up.
 */
export function QuestionHead({ title, children }: { title: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <QuestionTitle>{title}</QuestionTitle>
      <div className="flex min-h-[20dvh] flex-col items-center justify-center gap-3 py-2 text-center">{children}</div>
    </div>
  )
}

/** Why this question is here: missed earlier, or a word from before. Above its title. */
export const QuestionTag = ({ kind }: { kind: 'missed' | 'old' }) => (
  <p className={`self-start rounded-full px-3 py-1 text-sm font-bold ${kind === 'missed' ? 'bg-gold-soft' : 'bg-accent-soft text-accent-strong'}`}>{t(kind === 'missed' ? 'practice.retry' : 'lesson.section.recall')}</p>
)
