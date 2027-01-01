import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { Button } from '../../components/ui/Button.tsx'
import { Card } from '../../components/ui/Card.tsx'
import { Confetti } from '../../components/ui/Confetti.tsx'
import { HanziText } from '../../components/ui/HanziText.tsx'
import { t } from '../../i18n/index.ts'
import { shuffle } from '../../lib/random.ts'
import { useCourseProgress } from '../courses/courseProgressContext.ts'
import { AnswerOptions } from '../lessons/components/AnswerOptions.tsx'
import { LessonFeedback } from '../lessons/components/LessonFeedback.tsx'
import { SpeakButtons } from '../lessons/components/SpeakButtons.tsx'
import { ActionBar } from '../practice/components/ActionBar.tsx'
import { QuestionHead, QuestionTitle } from '../practice/components/QuestionHead.tsx'
import { SessionFrame } from '../practice/components/SessionFrame.tsx'
import { WritingPad } from '../practice/components/WritingPad.tsx'
import { SessionGains } from '../achievements/components/SessionGains.tsx'
import { useProgress } from '../progress/progressContext.ts'
import { useFeedbackSound } from '../sounds/useFeedbackSound.ts'
import { canSpeak, speak, stopSpeaking } from '../speech/speech.ts'
import { buildHangulSteps, GROUPS, HANGUL_PROGRESS, latinOf, LETTERS, type HangulGroup, type HangulQuestion, type HangulStep } from './hangul.ts'
import { LetterCard } from './LetterCard.tsx'

const PAD_SIZE = 260

type Queued = HangulStep & { again?: true }

/** One group of letters: see, hear and write each, then answer about them; a question missed comes back until it is right. */
export function HangulSession({ group, onExit }: { group: HangulGroup; onExit: () => void }) {
  const [queue, setQueue] = useState<readonly Queued[]>(() => buildHangulSteps(group, { canSpeak: canSpeak('ko'), random: Math.random }))
  const [index, setIndex] = useState(0)
  const [right, setRight] = useState(0)
  const { recordStudy } = useProgress()
  const { markLessonDone } = useCourseProgress()
  useEffect(() => stopSpeaking, [])

  const own = queue.filter((step) => !step.again).length
  const asked = queue.filter((step) => step.kind === 'question' && !step.again).length
  const step = queue[index]
  const finished = step === undefined
  const score = asked === 0 ? 1 : right / asked
  const saved = useRef(false)
  useEffect(() => {
    if (!finished || saved.current) return
    saved.current = true
    markLessonDone(HANGUL_PROGRESS, group.id, score)
  }, [finished, markLessonDone, group, score])

  const next = () => setIndex(index + 1)
  const answer = (question: HangulQuestion, correct: boolean) => {
    // The first answer counts for the day, as in the lessons
    if (!step?.again) {
      recordStudy(correct, 'ko')
      if (correct) setRight(right + 1)
    }
    if (!correct) setQueue([...queue, { kind: 'question', question: { ...question, options: shuffle(question.options, Math.random) }, again: true }])
    next()
  }

  // The questions asked again are counted apart, so the lesson never seems to grow
  const again = index >= own
  const progressText = finished ? t('lesson.progress', { current: own, total: own }) : again ? t('session.retryProgress', { current: index - own + 1, total: queue.length - own }) : t('lesson.progress', { current: index + 1, total: own })
  return (
    <SessionFrame progressText={progressText} value={finished ? own : Math.min(index, own)} max={own} onExit={onExit}>
      {() =>
        finished ? (
          <Summary group={group} score={score} onExit={onExit} />
        ) : step.kind === 'question' ? (
          // key: each step starts from scratch
          <Question key={index} question={step.question} onAnswer={(correct) => answer(step.question, correct)} />
        ) : step.kind === 'letter' ? (
          <Letter key={index} letter={step.letter} onContinue={next} />
        ) : (
          <Write key={index} letter={step.letter} onContinue={next} />
        )
      }
    </SessionFrame>
  )
}

function Letter({ letter, onContinue }: { letter: string; onContinue: () => void }) {
  const { example } = LETTERS[letter]!
  useEffect(() => {
    if (canSpeak('ko')) speak(example)
  }, [example])
  return (
    <Card>
      <LetterCard letter={letter} />
      <ActionBar>
        <Button className="min-h-11 w-full" onClick={onContinue}>
          {t('practice.continue')}
        </Button>
      </ActionBar>
    </Card>
  )
}

function Write({ letter, onContinue }: { letter: string; onContinue: () => void }) {
  const [done, setDone] = useState(false)
  const [wrong, setWrong] = useState<'writing.wrongStroke' | 'writing.backwards'>()
  return (
    <Card className="flex flex-col items-center gap-3 text-center">
      <QuestionTitle>{t('hangul.write', { letter, sound: latinOf(letter) })}</QuestionTitle>
      <WritingPad
        hanzi={letter}
        mode="trace"
        hasLocalCopy
        size={PAD_SIZE}
        onMistake={(_, backwards) => setWrong(backwards ? 'writing.backwards' : 'writing.wrongStroke')}
        onCorrectStroke={() => setWrong(undefined)}
        onDone={() => setDone(true)}
        onUnavailable={onContinue}
      />
      <p role="status" className={`min-h-6 ${done ? 'font-semibold text-success' : 'text-danger'}`}>
        {done ? t('hangul.written') : wrong && t(wrong)}
      </p>
      {done && <WrittenSound />}
      <ActionBar>
        {/* Writing can be left: a mouse, or a tired hand */}
        <Button className="min-h-11 w-full" variant={done ? 'primary' : 'secondary'} onClick={onContinue}>
          {t(done ? 'practice.continue' : 'writing.skip')}
        </Button>
      </ActionBar>
    </Card>
  )
}

function WrittenSound() {
  useFeedbackSound('correct')
  return null
}

function Question({ question, onAnswer }: { question: HangulQuestion; onAnswer: (correct: boolean) => void }) {
  const [selected, setSelected] = useState<string>()
  const { kind, answer, options, heard } = question
  const voice = LETTERS[answer]?.example ?? answer
  useEffect(() => {
    if (heard) speak(voice)
  }, [heard, voice])
  const correct = selected === answer
  return (
    <Card className="flex flex-col gap-4">
      <QuestionHead title={t(heard ? 'hangul.hear' : kind === 'sound' ? 'hangul.sound' : 'hangul.find')}>
        {heard ? <SpeakButtons text={voice} big /> : kind === 'sound' ? <HanziText className="text-8xl leading-tight">{answer}</HanziText> : <p className="text-5xl font-semibold">{latinOf(answer)}</p>}
      </QuestionHead>
      <AnswerOptions
        options={options.map((option) => ({
          key: option,
          correct: option === answer,
          content: kind === 'sound' ? <span className="text-2xl">{latinOf(option)}</span> : <HanziText className="text-4xl">{option}</HanziText>,
          select: () => setSelected(option),
        }))}
        onContinue={() => onAnswer(correct)}
        columns="grid-cols-2"
      />
      {selected !== undefined && (
        <LessonFeedback
          correct={correct}
          answer={
            <>
              <HanziText>{answer}</HanziText> {latinOf(answer)}
              {question.parts && <span className="text-ink-muted"> = {question.parts.join(' + ')}</span>}
            </>
          }
          speakText={voice}
          onContinue={() => onAnswer(correct)}
        />
      )}
    </Card>
  )
}

function Summary({ group, score, onExit }: { group: HangulGroup; score: number; onExit: () => void }) {
  useFeedbackSound('finish')
  const navigate = useNavigate()
  const following = GROUPS[GROUPS.indexOf(group) + 1]
  return (
    <Card className="mx-auto flex w-full min-h-[65dvh] max-w-xl flex-col justify-center gap-5 text-center">
      <Confetti />
      <h1 className="text-3xl font-bold tracking-tight">{t(following ? 'hangul.done' : 'hangul.allDone')}</h1>
      <p className="text-3xl">
        <HanziText>{group.letters.join(' ')}</HanziText>
      </p>
      <p className="text-ink-muted">{t('hangul.score', { percent: Math.round(score * 100) })}</p>
      <SessionGains now={new Date()} />
      <ActionBar>
        <div className="flex flex-col gap-3">
          {following && <Button onClick={() => navigate(`/study/hangul/${following.id}`)}>{t('hangul.next')}</Button>}
          <Button variant={following ? 'secondary' : 'primary'} onClick={onExit}>
            {t('hangul.back')}
          </Button>
        </div>
      </ActionBar>
    </Card>
  )
}
