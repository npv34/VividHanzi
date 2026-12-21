import { useState } from 'react'
import { useNavigate } from 'react-router'
import { Button } from '../../components/ui/Button.tsx'
import { Card } from '../../components/ui/Card.tsx'
import { t, tCount } from '../../i18n/index.ts'
import type { LessonSentence } from '../content/course.ts'
import { ActionBar } from '../practice/components/ActionBar.tsx'
import { SessionFrame } from '../practice/components/SessionFrame.tsx'
import { LessonStepView } from './components/LessonStepView.tsx'

type SpeakingSessionProps = { sentences: readonly LessonSentence[]; onRestart: () => void; onExit: () => void }

/** Sentences to hear, say and hear back, one by one. Nothing is graded or recorded into the progress, as in the lessons. */
export function SpeakingSession({ sentences, onRestart, onExit }: SpeakingSessionProps) {
  const [index, setIndex] = useState(0)
  const navigate = useNavigate()
  const total = sentences.length
  const sentence = sentences[index]
  if (!sentence) {
    return (
      <SessionFrame progressText={t('quiz.progress', { current: total, total })} value={total} max={total} onExit={onExit}>
        {() => (
          <Card className="mx-auto w-full max-w-xl text-center">
            <h2 className="text-2xl font-semibold tracking-tight">{t('practice.summary.title')}</h2>
            <p className="mt-2 text-lg text-ink-muted">{tCount(total, 'speaking.doneOne', 'speaking.done')}</p>
            <ActionBar>
              <div className="grid grid-cols-2 gap-3">
                <Button variant="secondary" onClick={() => navigate('/')}>
                  {t('notFound.backHome')}
                </Button>
                <Button onClick={onRestart}>{t('practice.again')}</Button>
              </div>
            </ActionBar>
          </Card>
        )}
      </SessionFrame>
    )
  }
  return (
    <LessonStepView
      stepKey={index}
      step={{ kind: 'speak', sentence, section: 'sentences' }}
      progressText={t('quiz.progress', { current: index + 1, total })}
      value={index}
      max={total}
      onAnswer={() => {}}
      onContinue={() => setIndex(index + 1)}
      onExit={onExit}
    />
  )
}
