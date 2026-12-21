import { useEffect, useRef, useState } from 'react'
import { Button } from '../../components/ui/Button.tsx'
import { seededRandom } from '../../lib/random.ts'
import { t } from '../../i18n/index.ts'
import type { LessonContent } from '../content/course.ts'
import { usePublishedContent } from '../content/contentContext.ts'
import { LoadEntries } from '../dictionary/components/LoadEntries.tsx'
import { useDictionary } from '../dictionary/dictionaryContext.ts'
import { getStudyItem, listStudyItems } from '../dictionary/studyItem.ts'
import { useGrammarNotes } from '../grammar/useGrammarNotes.ts'
import { ActionBar } from '../practice/components/ActionBar.tsx'
import { SessionFrame } from '../practice/components/SessionFrame.tsx'
import { MeaningResolverContext } from '../meanings/meaningContext.ts'
import type { MeaningResolver } from '../meanings/resolveMeaning.ts'
import { canSpeak } from '../speech/speech.ts'
import { LessonStepView } from './components/LessonStepView.tsx'
import { FrameLoading, WaitForVoices } from './LessonPlayer.tsx'
import { MIN_QUIZ_QUESTIONS, quizSteps, type LessonStep } from './steps.ts'
import { useLessonMeanings } from './useLessonMeanings.ts'
import { useLanguagePack } from '../../languages/LanguagePackContext.ts'

type QuizResult = { correct: number; graded: number }
type Progress = { pos: { chunk: number; index: number; correct: number }; results: QuizResult[]; done: boolean }
type Chunk = { lesson: LessonContent; count: number }

type QuizPlayerProps = {
  chunks: Chunk[]
  /** What it is for and what passing does, shown before the first question. */
  intro?: { title: string; points: (questions: number) => string[] }
  /** Called after each chunk; true ends the quiz early. */
  stopAfter?: (result: QuizResult) => boolean
  onDone: (results: QuizResult[]) => void
  onExit: () => void
}

/** Questions only, one answer each, no retries; never writes progress. */
export function QuizPlayer(props: QuizPlayerProps) {
  const { partial } = usePublishedContent()
  if (props.chunks.length === 0) return <TooFew onExit={props.onExit} />
  if (partial) return <FrameLoading label={t('quiz.loading')} onExit={props.onExit} />
  return <QuizLoader {...props} />
}

function TooFew({ onExit }: { onExit: () => void }) {
  return (
    <SessionFrame progressText={t('quiz.title')} value={0} max={0} onExit={onExit}>
      {() => (
        <>
          <p>{t('quiz.tooFew')}</p>
          <ActionBar>
            <Button variant="secondary" className="min-h-11 w-full" onClick={onExit}>
              {t('quiz.back')}
            </Button>
          </ActionBar>
        </>
      )}
    </SessionFrame>
  )
}

function QuizLoader(props: QuizPlayerProps) {
  // shortcut: the merged lesson is only a meaning source, built from the first render's chunks
  const [merged] = useState<LessonContent>(() => ({
    ...props.chunks[0]!.lesson,
    id: 'quiz',
    words: props.chunks.flatMap((c) => c.lesson.words),
    meanings: Object.assign({}, ...props.chunks.map((c) => c.lesson.meanings)),
  }))
  const meanings = useLessonMeanings(merged)
  return (
    <LoadEntries itemIds={merged.words} fallback={<FrameLoading label={t('quiz.loading')} onExit={props.onExit} />}>
      <WaitForVoices loading={t('quiz.loading')} onExit={props.onExit}>
        <QuizSession {...props} meanings={meanings} />
      </WaitForVoices>
    </LoadEntries>
  )
}

function QuizSession(props: QuizPlayerProps & { meanings: MeaningResolver }) {
  const [meanings] = useState(() => props.meanings)
  return (
    <MeaningResolverContext value={meanings}>
      <QuizBody {...props} meanings={meanings} />
    </MeaningResolverContext>
  )
}

function QuizBody({ chunks, intro, stopAfter, onDone, onExit, meanings }: QuizPlayerProps & { meanings: MeaningResolver }) {
  const dictionary = useDictionary()
  const { code } = useLanguagePack()
  const grammarNotes = useGrammarNotes()
  const [parts] = useState<LessonStep[][]>(() => {
    const pool = listStudyItems(dictionary)
    const random = seededRandom(Math.floor(Math.random() * 2 ** 31))
    return chunks.map(({ lesson, count }) =>
      quizSteps(
        lesson,
        { items: (id) => getStudyItem(dictionary, id), grammar: (slug) => grammarNotes.find((n) => n.id === slug), pool, canSpeak: canSpeak(code), random, meanings },
        count,
      ),
    )
  })
  const total = parts.reduce((sum, part) => sum + part.length, 0)
  // Chunks with no questions score {0, 0} without being played, so results[i] stays chunk i's
  const enter = (chunk: number, results: QuizResult[]): Progress => {
    for (let c = chunk; c < parts.length; c++) {
      if (parts[c]!.length > 0) return { pos: { chunk: c, index: 0, correct: 0 }, results, done: false }
      const empty = { correct: 0, graded: 0 }
      results = [...results, empty]
      if (stopAfter?.(empty)) break
    }
    return { pos: { chunk: parts.length, index: 0, correct: 0 }, results, done: true }
  }
  const [{ pos, results, done }, setProgress] = useState<Progress>(() => enter(0, []))
  const [started, setStarted] = useState(intro === undefined)
  // A double tap must not answer the next question too
  const handled = useRef('')

  const doneOnce = useRef(false)
  useEffect(() => {
    if (!done || total < MIN_QUIZ_QUESTIONS || doneOnce.current) return
    doneOnce.current = true
    onDone(results)
  }, [done, total, results, onDone])

  if (total < MIN_QUIZ_QUESTIONS) return <TooFew onExit={onExit} />
  if (done) return null
  if (intro && !started) {
    return (
      <SessionFrame progressText={intro.title} value={0} max={total} onExit={onExit}>
        {() => (
          <>
            <h1 className="text-2xl font-semibold tracking-tight">{intro.title}</h1>
            <ul className="flex list-disc flex-col gap-2 pl-5">
              {intro.points(total).map((point) => (
                <li key={point}>{point}</li>
              ))}
            </ul>
            <ActionBar>
              <Button className="min-h-11 w-full" onClick={() => setStarted(true)}>
                {t('quiz.start')}
              </Button>
            </ActionBar>
          </>
        )}
      </SessionFrame>
    )
  }

  const part = parts[pos.chunk]!
  const step = part[pos.index]!
  const key = `${pos.chunk}:${pos.index}`
  const answer = (correct: boolean, record?: () => void) => {
    if (handled.current === key) return
    handled.current = key
    record?.()
    const next = { ...pos, correct: pos.correct + (correct ? 1 : 0) }
    if (pos.index + 1 < part.length) return setProgress({ pos: { ...next, index: pos.index + 1 }, results, done })
    const result = { correct: next.correct, graded: part.length }
    setProgress(stopAfter?.(result) ? { pos, results: [...results, result], done: true } : enter(pos.chunk + 1, [...results, result]))
  }
  const before = parts.slice(0, pos.chunk).reduce((sum, p) => sum + p.length, 0) + pos.index
  return (
    <LessonStepView
      stepKey={key}
      step={step}
      progressText={t('quiz.progress', { current: before + 1, total })}
      value={before}
      max={total}
      onAnswer={answer}
      onContinue={() => answer(false)}
      onExit={onExit}
    />
  )
}
