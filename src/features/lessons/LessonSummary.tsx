import { Button } from '../../components/ui/Button.tsx'
import { shortMeaning } from '../practice/choiceExercises.ts'
import { Card } from '../../components/ui/Card.tsx'
import { Confetti } from '../../components/ui/Confetti.tsx'
import { Mascot } from '../../components/ui/Mascot.tsx'
import { t } from '../../i18n/index.ts'
import { PinyinText } from '../dictionary/components/PinyinText.tsx'
import { ToneHanzi } from '../dictionary/components/ToneHanzi.tsx'
import { formatPinyin } from '../dictionary/dictionary.ts'
import type { StudyItem } from '../dictionary/studyItem.ts'
import type { QuestionText } from './questions.ts'
import { ActionBar } from '../practice/components/ActionBar.tsx'
import { useMeaning } from '../meanings/meaningContext.ts'
import { SessionGains } from '../achievements/components/SessionGains.tsx'
import { useProgress } from '../progress/progressContext.ts'
import { useFeedbackSound } from '../sounds/useFeedbackSound.ts'
import { getCurrentStreak } from '../progress/streak.ts'

/** Share of first-try answers needed to finish a lesson. */
export const PASS_SCORE = 0.8

const MILESTONE_TITLES = { chapter: 'lesson.summary.chapterTitle', course: 'lesson.summary.courseTitle' } as const

/** The tiles' backgrounds, in order. */
const TILE_COLORS = ['bg-success-soft', 'bg-gold-soft', 'bg-accent-soft']

export type Milestone = { kind: 'chapter' | 'course'; title: string }

type LessonSummaryProps = {
  score: number
  /** Instead of the PASS_SCORE rule: a lecture is done at its end, whatever the score. */
  passed?: boolean
  newWords: number
  missed: readonly StudyItem[]
  /** Questions about a sentence or the dialogue answered wrong. */
  missedQuestions?: readonly QuestionText[]
  /** The part was the last one of its chapter, or of the course. */
  milestone?: Milestone | undefined
  /** The lesson's test: only the score counts, not the redone questions. */
  isTest?: boolean
  onRetry: () => void
  onExit: () => void
  /** Plan 4 wires "next lesson"; without it the button is not shown. */
  onNext?: () => void
  /** Text of the next button, instead of "Next part". */
  nextLabel?: string
}

export function LessonSummary({ score, passed = score >= PASS_SCORE, newWords, missed, missedQuestions = [], milestone, isTest = false, onRetry, onExit, onNext, nextLabel }: LessonSummaryProps) {
  const meanings = useMeaning()
  const { progress } = useProgress()
  const now = new Date()
  const streak = getCurrentStreak(progress.activity, now)
  useFeedbackSound('finish')
  const tiles = [
    { label: t('lesson.summary.accuracyLabel'), value: `${Math.round(score * 100)}%` },
    // Not passed: its words were not added to the reviews. A part that teaches none has no tile
    ...(newWords > 0 ? [{ label: t(passed ? 'lesson.summary.newWordsLabel' : 'lesson.summary.wordsLabel'), value: String(newWords) }] : []),
    { label: t('lesson.summary.streak'), value: String(streak) },
  ]
  return (
    <Card className="mx-auto flex min-h-[65dvh] max-w-xl flex-col justify-center gap-5 sm:gap-6">
      {passed && <Confetti />}
      <div className="text-center">
        <Mascot pose={passed ? 'party' : 'cheer'} className="mx-auto mb-3 w-24" />
        <h1 className="text-3xl font-bold tracking-tight">{t(!passed ? 'lesson.summary.failedTitle' : milestone ? MILESTONE_TITLES[milestone.kind] : 'lesson.summary.title')}</h1>
        {passed && milestone && <p className="anim-pop mx-auto mt-3 w-fit rounded-full bg-gold px-4 py-1 text-lg font-semibold text-on-gold">{milestone.title}</p>}
        {!passed && <p className="mt-2 text-ink-muted">{t(isTest ? 'lesson.summary.retryHintTest' : 'lesson.summary.retryHint')}</p>}
      </div>
      <dl className={`grid gap-3 ${tiles.length === 3 ? 'grid-cols-3' : 'grid-cols-2'}`}>
        {tiles.map((tile, index) => (
          <div key={tile.label} style={{ animationDelay: `${index * 150}ms` }} className={`anim-pop flex flex-col-reverse justify-end rounded-xl px-2 py-3 text-center ${TILE_COLORS[index]}`}>
            <dt className="text-sm text-ink-muted">{tile.label}</dt>
            <dd className="text-2xl font-semibold">{tile.value}</dd>
          </div>
        ))}
      </dl>
      <SessionGains now={now} />
      {(missed.length > 0 || missedQuestions.length > 0) && (
        <section>
          <h2 className="mb-3 font-medium">{t('lesson.summary.hard')}</h2>
          <ul className="divide-y divide-line">
            {missed.map((item) => (
              <li key={`${item.kind}:${item.entry.id}`} className="flex items-baseline gap-4 py-2">
                <ToneHanzi entry={item.entry} className="text-2xl" />
                <PinyinText pinyin={formatPinyin(item.entry)} className="text-accent-strong" />
                <span className="text-ink-muted">{shortMeaning(item, meanings)}</span>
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
