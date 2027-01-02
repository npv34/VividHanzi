import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Button } from '../../components/ui/Button.tsx'
import { Loading } from '../../components/ui/Loading.tsx'
import { seededRandom } from '../../lib/random.ts'
import { t, type MessageKey } from '../../i18n/index.ts'
import type { LessonContent } from '../content/course.ts'
import { useCourseProgress } from '../courses/courseProgressContext.ts'
import { isRequiredPart, partKind } from '../courses/lessonParts.ts'
import { LoadEntries } from '../dictionary/components/LoadEntries.tsx'
import { useDictionary } from '../dictionary/dictionaryContext.ts'
import { getStudyItem, listStudyItems, type StudyItemId } from '../dictionary/studyItem.ts'
import { useGrammarNotes } from '../grammar/useGrammarNotes.ts'
import { ActionBar } from '../practice/components/ActionBar.tsx'
import { QuestionTag } from '../practice/components/QuestionHead.tsx'
import { SessionFrame } from '../practice/components/SessionFrame.tsx'
import { MeaningResolverContext } from '../meanings/meaningContext.ts'
import type { MeaningResolver } from '../meanings/resolveMeaning.ts'
import { useProgress } from '../progress/progressContext.ts'
import { useCheckIn } from '../progress/useCheckIn.tsx'
import { canRecord } from '../speech/recorder.ts'
import { canSpeak, stopSpeaking } from '../speech/speech.ts'
import { useSpeechStuck } from '../speech/useCanSpeak.ts'
import { LessonStepView } from './components/LessonStepView.tsx'
import { LessonSummary, PASS_SCORE, type Milestone } from './LessonSummary.tsx'
import { aroundLesson, describeQuestion, keyOfStep } from './questions.ts'
import { answerStep, continueStep, isFinished, passListening, lessonFingerprint, lessonScore, startLessonSession, type LessonSessionState, sessionPosition } from './session.ts'
import { mixInOldWords, pickOldWords } from './oldWords.ts'
import { buildLessonSteps, type LessonSection } from './steps.ts'
import { useLessonMeanings } from './useLessonMeanings.ts'
import type { LanguageCode } from '../../languages/index.ts'
import { usePublishedContent } from '../content/contentContext.ts'
import { usePublishedCourses } from '../courses/usePublishedCourses.ts'
import { useMeaningLanguage } from '../settings/settingsContext.ts'
import { useLanguagePack } from '../../languages/LanguagePackContext.ts'

const SECTION_LABELS: Record<LessonSection, MessageKey> = {
  lecture: 'lesson.section.lecture',
  vocab: 'lesson.section.vocab',
  grammar: 'lesson.section.grammar',
  sentences: 'lesson.section.sentences',
  dialogue: 'lesson.section.dialogue',
  check: 'lesson.section.check',
  recall: 'lesson.section.recall',
}

/** The longest the player waits for a Chinese voice (phones list theirs late); only a device without one waits it out. */
export const VOICES_WAIT_MS = 3000
const VOICES_POLL_MS = 200

type LessonPlayerProps = {
  lesson: LessonContent
  /** Needed to save progress. */
  courseSlug?: string
  /** false (admin preview): never writes course progress or SRS. */
  persist: boolean
  onExit: () => void
  onFinished?: (score: number) => void
  /** "Next lesson" button of the summary; hidden without it. */
  onNext?: () => void
  nextLabel?: string
  /** What this part finished, once it is done (see LessonSummary). */
  milestone?: Milestone | undefined
}

export function LessonPlayer(props: LessonPlayerProps) {
  const { lesson } = props
  const meanings = useLessonMeanings(lesson)
  const [attempt, setAttempt] = useState(0)
  if (usePublishedContent().partial) return <FrameLoading label={t('lesson.loading')} onExit={props.onExit} />
  return (
    <LoadEntries itemIds={lesson.words} fallback={<FrameLoading label={t('lesson.loading')} onExit={props.onExit} />}>
      <WaitForVoices onExit={props.onExit}>
        <LessonSession key={attempt} {...props} meanings={meanings} onRetry={() => setAttempt((n) => n + 1)} />
      </WaitForVoices>
    </LoadEntries>
  )
}

/** One resolver per session: the steps are built from it once, so later changes (content sync) must not reach the screen. */
function LessonSession(props: LessonPlayerProps & { meanings: MeaningResolver; onRetry: () => void }) {
  const [meanings] = useState(() => props.meanings)
  return (
    <MeaningResolverContext value={meanings}>
      <LessonSessionBody {...props} meanings={meanings} />
    </MeaningResolverContext>
  )
}

const voicesSettled = (code: LanguageCode) => canSpeak(code) || !('speechSynthesis' in globalThis)

/** The full-screen frame with the outline of a step, so a lesson opens in the frame it plays in. */
export function FrameLoading({ label, onExit }: { label: string; onExit: () => void }) {
  return (
    <SessionFrame progressText={label} value={0} max={1} loading onExit={onExit}>
      {() => <Loading label={label} shape="step" />}
    </SessionFrame>
  )
}

/** Steps depend on whether the device can speak, so wait (briefly) until that is known. */
export function WaitForVoices({ children, loading = t('lesson.loading'), onExit }: { children: ReactNode; loading?: string; onExit: () => void }) {
  const { code } = useLanguagePack()
  const [ready, setReady] = useState(() => voicesSettled(code))
  useEffect(() => {
    if (ready) return
    const synth = globalThis.speechSynthesis
    // Phones list their voices in batches, the first often without a Chinese one, and iOS Safari
    // may fire no event at all: wait for a Chinese voice itself, checking on events and by polling
    const check = () => {
      if (voicesSettled(code)) setReady(true)
    }
    synth.addEventListener('voiceschanged', check)
    const poll = window.setInterval(check, VOICES_POLL_MS)
    // The voices may have arrived between the first render and this effect: that event is gone
    check()
    const timer = window.setTimeout(() => setReady(true), VOICES_WAIT_MS)
    return () => {
      synth.removeEventListener('voiceschanged', check)
      window.clearInterval(poll)
      window.clearTimeout(timer)
    }
  }, [ready, code])
  if (!ready) {
    return <FrameLoading label={loading} onExit={onExit} />
  }
  return children
}

function LessonSessionBody({
  lesson,
  courseSlug,
  persist,
  onExit,
  onFinished,
  onNext,
  nextLabel,
  milestone,
  meanings,
  onRetry,
}: LessonPlayerProps & { meanings: MeaningResolver; onRetry: () => void }) {
  const dictionary = useDictionary()
  const { code: language } = useLanguagePack()
  const grammarNotes = useGrammarNotes()
  const { progress: courseProgress, setCurrent, markLessonDone, clearCurrent } = useCourseProgress()
  const { progress, recordResult, recordStudy, recordQuestion, introduceItem } = useProgress()
  const course = persist ? courseSlug : undefined
  const { courses } = usePublishedCourses({ anyLanguage: true })
  const meaningLanguage = useMeaningLanguage()
  const checkIn = useCheckIn(persist)
  // Only vocabulary parts teach their words
  const teaches = partKind(lesson.id) === 'vocab'
  const isLecture = partKind(lesson.id) === 'lecture'

  // Built once: resumes the saved position when the lesson comes out the same, else starts over
  const [setup] = useState(() => {
    // Listening steps only with a voice for the lesson's language
    const speaks = canSpeak(language)
    const pool = listStudyItems(dictionary)
    const around = aroundLesson(courses, courseSlug, lesson.id)
    const build = (seed: number, oldWords: readonly string[] = []) => {
      const random = seededRandom(seed)
      const own = buildLessonSteps(lesson, {
        items: (id) => getStudyItem(dictionary, id),
        grammar: (slug) => grammarNotes.find((note) => note.id === slug),
        pool,
        canSpeak: speaks,
        canRecord: canRecord(),
        random,
        meanings,
        around,
      })
      const old = oldWords.flatMap((id) => getStudyItem(dictionary, id as StudyItemId) ?? [])
      const steps = old.length > 0 ? mixInOldWords(own, old, { pool, random, meanings }) : own
      return { steps, seed, oldWords, speaks, fingerprint: lessonFingerprint(steps, speaks) }
    }
    const saved = course === undefined ? undefined : courseProgress[course]?.current
    if (saved?.lessonId === lesson.id) {
      const resumed = build(saved.seed, saved.oldWords)
      if (resumed.fingerprint === saved.fingerprint && Number.isInteger(saved.step) && saved.step >= 0 && saved.step <= resumed.steps.length) {
        return { ...resumed, startAt: saved.step, firstTry: saved.firstTry, wrong: saved.wrong }
      }
    }
    const oldWords = course !== undefined && teaches ? pickOldWords(progress, lesson.words, language, new Date()) : []
    return { ...build(Math.floor(Math.random() * 2 ** 31), oldWords), startAt: 0, firstTry: undefined, wrong: undefined }
  })
  const [state, setState] = useState(() => startLessonSession(setup.steps, setup.startAt, setup.firstTry, setup.wrong))
  const originalCount = setup.steps.length - setup.startAt
  // A double tap on "Continue" must not skip the next step too
  const handled = useRef(-1)
  const readAt = useRef(-1)
  const once = (action: () => void) => {
    if (handled.current === state.index) return
    handled.current = state.index
    action()
  }
  // Until the lesson is left
  const [muted, setMuted] = useState(false)
  const advance = (to: LessonSessionState, silent = muted) => {
    const next = silent ? passListening(to, continueStep) : to
    setState(next)
    if (course === undefined || isFinished(next)) return
    // Leaving during the retry part saves step = steps.length: only the questions still wrong are asked on resume
    const step = next.index < originalCount ? next.queue[next.index]!.origin : setup.steps.length
    setCurrent(course, {
      lessonId: lesson.id,
      step,
      seed: setup.seed,
      fingerprint: setup.fingerprint,
      firstTry: next.firstTry,
      ...(next.wrong.length > 0 && { wrong: next.wrong }),
      ...(setup.oldWords.length > 0 && { oldWords: [...setup.oldWords] }),
      updatedAt: new Date().toISOString(),
    })
  }

  // A saved required part with nothing to play counts as done (else it would block the lesson); an optional or unsaved one is not finished
  const finished = (setup.steps.length > 0 || (course !== undefined && isRequiredPart(lesson.id))) && isFinished(state)
  // Nothing to play counts as full marks
  const finalScore = setup.steps.length === 0 ? 1 : lessonScore(state)
  const isTest = partKind(lesson.id) === 'review'
  // A lecture is done at its end; a part that teaches, once every missed question was redone right; the test needs the score
  const passed = isLecture || finalScore >= PASS_SCORE || (!isTest && state.wrong.length === 0)
  // Its questions count for the day as they are answered; a talk without any counts at the end, nothing to play does not
  const countsAtEnd = persist && isLecture && setup.steps.length > 0 && !setup.steps.some((step) => step.kind === 'lecture-ask')
  const finishedOnce = useRef(false)
  useEffect(() => {
    if (!finished || finishedOnce.current) return
    finishedOnce.current = true
    if (countsAtEnd) recordStudy(true, language)
    if (course !== undefined) {
      if (passed) {
        markLessonDone(course, lesson.id, finalScore)
        if (teaches) lesson.words.forEach(introduceItem)
      } else {
        clearCurrent(course)
      }
    }
    onFinished?.(finalScore)
  }, [finished, finalScore, passed, countsAtEnd, language, course, lesson, teaches, markLessonDone, clearCurrent, introduceItem, recordStudy, onFinished])

  useEffect(() => stopSpeaking, [])

  // Every step with an attempt was missed; the ones about a word are in `missed`
  const missedQuestions = finished && course !== undefined
    ? Object.keys(state.attempts).flatMap((origin) => {
        const key = keyOfStep(setup.steps[Number(origin)]!, course, lesson.id)
        const text = key && describeQuestion(key, courses, meaningLanguage)
        return text && !text.word ? [text] : []
      })
    : []

  // The last screens fill the progress bar
  const total = setup.steps.length
  const endFrame = (content: ReactNode) => (
    <SessionFrame progressText={t('lesson.progress', { current: total, total })} value={total} max={total} onExit={onExit}>
      {() => content}
    </SessionFrame>
  )
  if (finished) {
    return endFrame(
      checkIn.screen ?? (
        <LessonSummary
          score={finalScore}
          passed={passed}
          newWords={teaches ? lesson.words.length : 0}
          missed={state.missed}
          missedQuestions={missedQuestions}
          isTest={isTest}
          milestone={milestone}
          onRetry={onRetry}
          onExit={() => checkIn.leave(onExit)}
          onNext={onNext && (() => checkIn.leave(onNext))}
          nextLabel={nextLabel}
        />
      ),
    )
  }

  if (setup.steps.length === 0) {
    return endFrame(
      <>
        <p>{t('lesson.noSteps')}</p>
        <ActionBar>
          <Button variant="secondary" className="min-h-11 w-full" onClick={onExit}>
            {t('lesson.exit')}
          </Button>
        </ActionBar>
      </>,
    )
  }
  const step = state.queue[state.index]!
  // A sentence read aloud counts for the day once, the first time it is checked
  const onRead = ({ good }: { good: boolean }) => {
    if (!persist || readAt.current === state.index) return
    readAt.current = state.index
    recordStudy(good, language)
  }
  const next = () => once(() => advance(continueStep(state)))
  const answer = (correct: boolean, record?: () => void) =>
    once(() => {
      record?.()
      // Questions about no item count for the day, the first answer only; word and writing ones count through recordResult
      if (persist && (step.kind === 'lecture-ask' || step.kind === 'lesson') && !retry) recordStudy(correct, language)
      const key = course !== undefined && !retry && keyOfStep(step, course, lesson.id)
      if (key) recordQuestion(key, correct)
      advance(answerStep(state, correct))
    })
  // Past the lesson's own steps come the redone questions
  const position = sessionPosition(state)
  const { retry } = position
  const current = position.index + (retry ? 0 : setup.startAt) + 1
  const max = retry ? position.total : total
  const progressText = retry ? t('session.retryProgress', { current, total: max }) : `${t(SECTION_LABELS[step.section])} · ${t('lesson.progress', { current, total })}`

  return (
    <LessonStepView
      stepKey={state.index}
      step={step}
      progressText={progressText}
      count={retry ? progressText : `${current}/${total}`}
      value={current - 1}
      max={max}
      onAnswer={answer}
      onContinue={next}
      onExit={onExit}
      onCannotListen={() =>
        once(() => {
          stopSpeaking()
          setMuted(true)
          advance(state, true)
        })
      }
      run={state.run}
      onRead={onRead}
      notice={
        <>
          {setup.speaks ? <SpeechStuckNote /> : <NoVoiceNote />}
          {retry ? <QuestionTag kind="missed" /> : step.section === 'recall' && <QuestionTag kind="old" />}
        </>
      }
      recordResult={course !== undefined ? (result) => recordResult({ ...result, ...(retry && { retry: true as const }) }) : undefined}
    />
  )
}

export function SpeechStuckNote() {
  return useSpeechStuck() && <p role="status" className="rounded-xl border border-line bg-surface p-3 text-sm">{t('lesson.speechStuck')}</p>
}

/** Without a Chinese voice the lesson is silent and has no listening exercises: say why and how to fix it. */
function NoVoiceNote() {
  return (
    <div role="note" className="rounded-xl border border-line bg-surface p-3 text-sm">
      <p>{t('lesson.noVoice')}</p>
      <details className="mt-1">
        <summary className="cursor-pointer text-accent-strong">{t('lesson.noVoiceHow')}</summary>
        <p className="mt-1 text-ink-muted">{t('lesson.noVoiceSteps')}</p>
      </details>
    </div>
  )
}
