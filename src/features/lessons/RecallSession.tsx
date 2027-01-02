import { useState } from 'react'
import { useNavigate } from 'react-router'
import { Button } from '../../components/ui/Button.tsx'
import { Card } from '../../components/ui/Card.tsx'
import { Confetti } from '../../components/ui/Confetti.tsx'
import { HanziText } from '../../components/ui/HanziText.tsx'
import { Mascot } from '../../components/ui/Mascot.tsx'
import { t } from '../../i18n/index.ts'
import type { LessonSentence } from '../content/course.ts'
import { pickLocalized } from '../content/localized.ts'
import { ActionBar } from '../practice/components/ActionBar.tsx'
import { SessionFrame } from '../practice/components/SessionFrame.tsx'
import { useLanguagePack } from '../../languages/LanguagePackContext.ts'
import { SessionGains } from '../achievements/components/SessionGains.tsx'
import { useProgress } from '../progress/progressContext.ts'
import { useSettings } from '../settings/settingsContext.ts'
import { SpeakButton } from '../speech/SpeakButton.tsx'
import { RecallStep, type RecallOutcome } from './components/RecallStep.tsx'

type RecallSessionProps = { sentences: readonly LessonSentence[]; onRestart: () => void; onExit: () => void }

/** Sentences to say from what they mean, one by one. Each one said counts for the day; no word is reviewed by it, as in the speaking session. */
export function RecallSession({ sentences, onRestart, onExit }: RecallSessionProps) {
  const { meaningLanguage } = useSettings().settings
  const [outcomes, setOutcomes] = useState<readonly RecallOutcome[]>([])
  const { recordStudy } = useProgress()
  const { code } = useLanguagePack()
  const navigate = useNavigate()
  const index = outcomes.length
  const total = sentences.length
  const sentence = sentences[index]
  const missed = sentences.filter((_, i) => i < index && outcomes[i] !== 'said')
  return (
    <SessionFrame progressText={t('quiz.progress', { current: Math.min(index + 1, total), total })} value={index} max={total} onExit={onExit}>
      {() =>
        sentence ? (
          // key: each sentence starts from scratch, with its own recording
          <RecallStep
            key={index}
            sentence={sentence}
            onDone={(outcome) => {
              if (outcome !== 'looked') recordStudy(outcome === 'said', code)
              setOutcomes([...outcomes, outcome])
            }}
          />
        ) : (
          <Card className="mx-auto flex w-full max-w-xl flex-col gap-4">
            {missed.length < total && <Confetti />}
            <Mascot pose={missed.length < total ? 'party' : 'cheer'} className="mx-auto w-24" />
            <h2 className="text-center text-2xl font-semibold tracking-tight">{t('practice.summary.title')}</h2>
            <p className="text-center text-lg text-ink-muted">{t('recall.done', { said: total - missed.length, total })}</p>
            <SessionGains now={new Date()} />
            {missed.length > 0 && (
              <section>
                <h3 className="mb-2 font-medium">{t('lesson.summary.hard')}</h3>
                <ul className="divide-y divide-line">
                  {missed.map((one) => {
                    const text = one.words.map((word) => word.text).join('')
                    return (
                      <li key={text} className="flex items-center justify-between gap-3 py-2">
                        <div>
                          <HanziText className="text-xl">{text}</HanziText>
                          <p className="text-sm text-ink-muted">{pickLocalized(one.translation, meaningLanguage)}</p>
                        </div>
                        <SpeakButton text={text} className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-line bg-surface hover:bg-accent-soft" label={t('lesson.speak.listenChar', { char: text })} />
                      </li>
                    )
                  })}
                </ul>
              </section>
            )}
            <ActionBar>
              <div className="grid grid-cols-2 gap-3">
                <Button variant="secondary" onClick={() => navigate('/')}>
                  {t('notFound.backHome')}
                </Button>
                <Button onClick={onRestart}>{t('practice.again')}</Button>
              </div>
            </ActionBar>
          </Card>
        )
      }
    </SessionFrame>
  )
}
