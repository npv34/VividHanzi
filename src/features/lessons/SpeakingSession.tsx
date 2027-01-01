import { useState } from 'react'
import { useNavigate } from 'react-router'
import { Button } from '../../components/ui/Button.tsx'
import { Card } from '../../components/ui/Card.tsx'
import { t, tCount } from '../../i18n/index.ts'
import type { LessonSentence } from '../content/course.ts'
import { ActionBar } from '../practice/components/ActionBar.tsx'
import { SessionFrame } from '../practice/components/SessionFrame.tsx'
import { useLanguagePack } from '../../languages/LanguagePackContext.ts'
import { SessionGains } from '../achievements/components/SessionGains.tsx'
import { useProgress } from '../progress/progressContext.ts'
import { LessonStepView } from './components/LessonStepView.tsx'
import { SpeakingRecap, type SessionReading } from './components/SpeakingRecap.tsx'
import type { CheckedReading } from './components/SpeakStep.tsx'

type SpeakingSessionProps = { sentences: readonly LessonSentence[]; onRestart: () => void; onExit: () => void }

/** Sentences to hear, say and hear back, one by one. Each one checked counts for the day; no word is reviewed by it, as in the lessons. */
export function SpeakingSession({ sentences, onRestart, onExit }: SpeakingSessionProps) {
  const [index, setIndex] = useState(0)
  const navigate = useNavigate()
  const total = sentences.length
  const sentence = sentences[index]
  // By sentence; kept only while this screen is open, recordings included
  const [readings, setReadings] = useState<readonly (SessionReading | undefined)[]>([])
  const heard = readings.filter((reading) => reading !== undefined)
  const { recordStudy } = useProgress()
  const { code } = useLanguagePack()
  const onRead = (now: CheckedReading) => {
    // The first reading only, like any other question
    if (!readings[index]) recordStudy(now.good, code)
    setReadings((all) => {
      const first = all[index]
      const next: SessionReading = first
        ? // Read again: the tones are those of the first time, what to practise those of the last
          { ...first, recording: now.recording, latest: now.parts, fixed: [...new Set([...first.fixed, ...now.fixed])], rightLater: first.rightLater || now.good }
        : { recording: now.recording, parts: now.parts, latest: now.parts, fixed: now.fixed, sentence: sentence!, rightLater: now.good }
      return Object.assign([...all], { [index]: next })
    })
  }
  if (!sentence) {
    return (
      <SessionFrame progressText={t('quiz.progress', { current: total, total })} value={total} max={total} onExit={onExit}>
        {() => (
          <Card className="mx-auto flex w-full max-w-xl flex-col gap-4">
            <h2 className="text-center text-2xl font-semibold tracking-tight">{t('practice.summary.title')}</h2>
            <SessionGains now={new Date()} />
            {heard.length > 0 ? <SpeakingRecap readings={heard} /> : <p className="text-center text-lg text-ink-muted">{tCount(total, 'speaking.doneOne', 'speaking.done')}</p>}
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
      onRead={onRead}
    />
  )
}
