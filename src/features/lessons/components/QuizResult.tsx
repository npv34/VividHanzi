import type { ReactNode } from 'react'
import { Button } from '../../../components/ui/Button.tsx'
import { Card } from '../../../components/ui/Card.tsx'
import { t } from '../../../i18n/index.ts'

type QuizResultProps = {
  title: string
  correct: number
  /** Questions asked: a placement test can stop early. */
  graded: number
  /** Without it there is nothing to gain from another try. */
  onRetry?: () => void
  /** What the result means, and the way on. */
  children: ReactNode
}

/** The end of a test: how many were right, what that means, and another try. */
export function QuizResult({ title, correct, graded, onRetry, children }: QuizResultProps) {
  return (
    <Card className="mx-auto flex w-full max-w-xl flex-col items-start gap-4">
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      <p className="text-lg">{t('quiz.score', { correct, total: graded })}</p>
      {children}
      {onRetry && (
        <Button variant="secondary" onClick={onRetry}>
          {t('quiz.retry')}
        </Button>
      )}
    </Card>
  )
}
