import { Button } from '../../components/ui/Button.tsx'
import { Card } from '../../components/ui/Card.tsx'
import { t } from '../../i18n/index.ts'
import { PinyinText } from '../dictionary/components/PinyinText.tsx'
import { ToneHanzi } from '../dictionary/components/ToneHanzi.tsx'
import { formatPinyin } from '../dictionary/dictionary.ts'
import type { StudyItem } from '../dictionary/studyItem.ts'
import type { QuestionText } from './questions.ts'
import { ActionBar } from '../practice/components/ActionBar.tsx'
import { useMeaning } from '../meanings/meaningContext.ts'
import { useProgress } from '../progress/progressContext.ts'
import { useFeedbackSound } from '../sounds/useFeedbackSound.ts'
import { getCurrentStreak } from '../progress/streak.ts'

const icon = { 'aria-hidden': true, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', className: 'size-10' } as const
const TrophyIcon = () => (
  <svg {...icon}>
    <path d="M8 4h8v6a4 4 0 0 1-8 0V4Z" />
    <path d="M8 6H4v1a4 4 0 0 0 4 4M16 6h4v1a4 4 0 0 1-4 4M12 14v4M8 20h8" />
  </svg>
)
// A flexed arm: a bump of the bicep on a forearm line
const FlexIcon = () => (
  <svg {...icon}>
    <path d="M4 19c0-5 3-8 7-8 1 0 2 .5 3 1.5l2-4a2.5 2.5 0 0 1 4 2.5l-2 6c-.5 2-2 3-4 3H4Z" />
  </svg>
)

/** Share of first-try answers needed to finish a lesson. */
export const PASS_SCORE = 0.8

type LessonSummaryProps = {
  score: number
  /** Instead of the PASS_SCORE rule: a lecture is done at its end, whatever the score. */
  passed?: boolean
  newWords: number
  missed: readonly StudyItem[]
  /** Questions about a sentence or the dialogue answered wrong. */
  missedQuestions?: readonly QuestionText[]
  /** The lesson's test: only the score counts, not the redone questions. */
  isTest?: boolean
  onRetry: () => void
  onExit: () => void
  /** Plan 4 wires "next lesson"; without it the button is not shown. */
  onNext?: () => void
  /** Text of the next button, instead of "Next part". */
  nextLabel?: string
}

export function LessonSummary({ score, passed = score >= PASS_SCORE, newWords, missed, missedQuestions = [], isTest = false, onRetry, onExit, onNext, nextLabel }: LessonSummaryProps) {
  const meanings = useMeaning()
  const { progress } = useProgress()
  const streak = getCurrentStreak(progress.activity, new Date())
  useFeedbackSound('finish')
  const tiles = [
    { label: t('lesson.summary.accuracyLabel'), value: `${Math.round(score * 100)}%` },
    // Not passed: its words were not added to the reviews. A part that teaches none has no tile
    ...(newWords > 0 ? [{ label: t(passed ? 'lesson.summary.newWordsLabel' : 'lesson.summary.wordsLabel'), value: String(newWords) }] : []),
    { label: t('lesson.summary.streak'), value: String(streak) },
  ]
  return (
    <Card className="mx-auto flex max-w-xl flex-col gap-5 sm:gap-6">
      <div className="text-center">
        <div
          aria-hidden
          className={`mx-auto mb-3 flex size-20 items-center justify-center rounded-full ${passed ? 'bg-success-soft text-success' : 'bg-accent-soft text-accent-strong'}`}
        >
          {passed ? <TrophyIcon /> : <FlexIcon />}
        </div>
        <h1 className="text-2xl font-semibold tracking-tight">{t(passed ? 'lesson.summary.title' : 'lesson.summary.failedTitle')}</h1>
        {!passed && <p className="mt-2 text-ink-muted">{t(isTest ? 'lesson.summary.retryHintTest' : 'lesson.summary.retryHint')}</p>}
      </div>
      <dl className={`grid gap-3 ${tiles.length === 3 ? 'grid-cols-3' : 'grid-cols-2'}`}>
        {tiles.map((tile) => (
          <div key={tile.label} className="flex flex-col-reverse rounded-xl bg-paper px-2 py-3 text-center">
            <dt className="text-sm text-ink-muted">{tile.label}</dt>
            <dd className="text-2xl font-semibold">{tile.value}</dd>
          </div>
        ))}
      </dl>
      {(missed.length > 0 || missedQuestions.length > 0) && (
        <section>
          <h2 className="mb-3 font-medium">{t('lesson.summary.hard')}</h2>
          <ul className="divide-y divide-line">
            {missed.map((item) => (
              <li key={`${item.kind}:${item.entry.id}`} className="flex items-baseline gap-4 py-2">
                <ToneHanzi entry={item.entry} className="text-2xl" />
                <PinyinText pinyin={formatPinyin(item.entry)} className="text-accent-strong" />
                <span className="text-ink-muted">{meanings(item).text}</span>
              </li>
            ))}
            {missedQuestions.map((question) => (
              <li key={`${question.kind}:${question.prompt}:${question.answer ?? ''}`} className="py-2">
                <p>{question.prompt}</p>
                {question.translation && <p className="text-sm text-ink-muted">{question.translation}</p>}
                {question.answer && (
                  <p className="text-sm">
                    {t('lesson.correctAnswer')}: <span className="font-medium text-success">{question.answer}</span>
                  </p>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
      <ActionBar>
        <div className="flex flex-col gap-3">
          {!passed && <Button onClick={onRetry}>{t('lesson.summary.retry')}</Button>}
          {passed && onNext && <Button onClick={onNext}>{nextLabel ?? t('lesson.summary.next')}</Button>}
          <Button variant={passed && !onNext ? 'primary' : 'secondary'} onClick={onExit}>
            {t('lesson.summary.later')}
          </Button>
        </div>
      </ActionBar>
    </Card>
  )
}
