import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Button } from '../../components/ui/Button.tsx'
import { Card } from '../../components/ui/Card.tsx'
import { Confetti } from '../../components/ui/Confetti.tsx'
import { HanziText } from '../../components/ui/HanziText.tsx'
import { Mascot, MascotSays } from '../../components/ui/Mascot.tsx'
import { t } from '../../i18n/index.ts'
import { shuffle } from '../../lib/random.ts'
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
import { HangulCompose } from './HangulCompose.tsx'
import { HangulMatch } from './HangulMatch.tsx'
import { latinOf, LETTERS, lettersOf, type HangulQuestion, type HangulStep } from './hangul.ts'
import { isFinal, letterText } from './groups.ts'
import { LetterCard } from './LetterCard.tsx'

const PAD_SIZE = 260

type Queued = HangulStep & { again?: true }
type Asked = Exclude<HangulStep, { kind: 'letter' | 'write' }>

const isAsked = (step: HangulStep): step is Asked => step.kind !== 'letter' && step.kind !== 'write'
/** The same question with its choices in another order. */
function askAgain(step: Exclude<Asked, { kind: 'match' }>): Queued {
  if (step.kind === 'question') return { ...step, question: { ...step.question, options: shuffle(step.question.options, Math.random) }, again: true }
  return { ...step, tiles: shuffle(step.tiles, Math.random), again: true }
}

type HangulSessionProps = {
  /** Called once, when the session opens. */
  build: () => HangulStep[]
  /** Every question right in the end; `score` is the share right the first time. */
  onFinished?: (score: number) => void
  title: string
  /** Under the title, e.g. the letters just learned. */
  letters?: readonly string[]
  /** The buttons at the end. */
  actions: ReactNode
  onExit: () => void
}

/** Letters to see, hear and write, and questions on them; a question missed comes back until it is right. */
export function HangulSession({ build, onFinished, title, letters, actions, onExit }: HangulSessionProps) {
  const [queue, setQueue] = useState<readonly Queued[]>(build)
  const [index, setIndex] = useState(0)
  const [right, setRight] = useState(0)
  const { recordStudy, recordLetters } = useProgress()
  useEffect(() => stopSpeaking, [])

  const own = queue.filter((step) => !step.again).length
  const asked = queue.filter((step) => isAsked(step) && !step.again).length
  const step = queue[index]
  const finished = step === undefined
  const score = asked === 0 ? 1 : right / asked
  const saved = useRef(false)
  useEffect(() => {
    if (!finished || saved.current) return
    saved.current = true
    onFinished?.(score)
  }, [finished, onFinished, score])

  const next = () => setIndex(index + 1)
  /** `missed`: the letters that were wrong; without it, all of the question's. */
  const answer = (one: Queued & Asked, correct: boolean, missed: readonly string[] = lettersOf(one)) => {
    // The first answer counts, for the day and for the letters, as in the lessons
    if (!one.again) {
      recordStudy(correct, 'ko')
      recordLetters(Object.fromEntries(lettersOf(one).map((letter) => [letter, correct || !missed.includes(letter)])))
      if (correct) setRight(right + 1)
    }
    // Pairs all end up matched: nothing is left to put right
    if (!correct && one.kind !== 'match') setQueue([...queue, askAgain(one)])
    next()
  }

  // The questions asked again are counted apart, so the lesson never seems to grow
  const again = index >= own
  const progressText = finished ? t('lesson.progress', { current: own, total: own }) : again ? t('session.retryProgress', { current: index - own + 1, total: queue.length - own }) : t('lesson.progress', { current: index + 1, total: own })
  const body = () => {
    if (finished) return <Summary title={title} letters={letters} score={score} actions={actions} />
    // key: each step starts from scratch
    switch (step.kind) {
      case 'letter':
        return <Letter key={index} letter={step.letter} onContinue={next} />
      case 'write':
        return <Write key={index} letter={step.letter} onContinue={next} />
      case 'question':
        return <Question key={index} question={step.question} onAnswer={(correct) => answer(step, correct)} />
      case 'compose':
        return <HangulCompose key={index} step={step} onAnswer={(correct) => answer(step, correct)} />
      case 'match':
        return <HangulMatch key={index} step={step} onAnswer={(missed) => answer(step, missed.length === 0, missed)} />
    }
  }
  return (
    <SessionFrame progressText={progressText} value={finished ? own : Math.min(index, own)} max={own} onExit={onExit}>
      {body}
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
  // A final is written where it stands: under its syllable
  const written = isFinal(letter) ? LETTERS[letter]!.example : letterText(letter)
  return (
    <Card className="flex flex-col items-center gap-3 text-center">
      <QuestionTitle>{t('hangul.write', { letter: written, sound: latinOf(written) })}</QuestionTitle>
      <WritingPad
        hanzi={written}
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
        {heard ? <MascotSays><SpeakButtons text={voice} big /></MascotSays> : kind === 'sound' ? <HanziText className="text-8xl leading-tight">{answer}</HanziText> : <p className="text-5xl font-semibold">{latinOf(answer)}</p>}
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
              {question.parts && <span className="text-ink-muted"> = {question.parts.map(letterText).join(' + ')}</span>}
            </>
          }
          speakText={voice}
          onContinue={() => onAnswer(correct)}
        />
      )}
    </Card>
  )
}

function Summary({ title, letters, score, actions }: { title: string; letters: readonly string[] | undefined; score: number; actions: ReactNode }) {
  useFeedbackSound('finish')
  return (
    <Card className="mx-auto flex min-h-[65dvh] w-full max-w-xl flex-col justify-center gap-5 text-center">
      <Confetti />
      <Mascot pose="party" className="mx-auto w-24" />
      <h1 className="text-3xl font-bold tracking-tight">{title}</h1>
      {letters && (
        <p className="text-3xl">
          <HanziText>{letters.map(letterText).join(' ')}</HanziText>
        </p>
      )}
      <p className="text-ink-muted">{t('hangul.score', { percent: Math.round(score * 100) })}</p>
      <SessionGains now={new Date()} />
      <ActionBar>
        <div className="flex flex-col gap-3">{actions}</div>
      </ActionBar>
    </Card>
  )
}
