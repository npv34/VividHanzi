import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { Button } from '../../components/ui/Button.tsx'
import { t } from '../../i18n/index.ts'
import type { LectureBlock } from '../content/lecture.ts'
import { pickLocalized } from '../content/localized.ts'
import { useMeaningLanguage } from '../settings/settingsContext.ts'
import { stopSpeaking } from '../speech/speech.ts'
import { AskDialog } from './AskDialog.tsx'
import { askLecture, blockText, type AskFailure, type Exchange } from './lectureAsk.ts'
import { useLectureAsk } from './lectureAskContext.ts'
import { ChatIcon } from '../../components/ui/icons.tsx'
import { useLanguagePack } from '../../languages/LanguagePackContext.ts'

const HISTORY = 2
const MAX_QUESTION = 300

/** "Ask the teacher" under a lecture block; nothing outside a lecture the learner plays. */
export function AskTeacher({ block }: { block: LectureBlock }) {
  const ask = useLectureAsk()
  if (!ask || ask.status !== 'on') return null // loading, or off: no flicker of a button that goes away
  if (ask.signedIn) return <Panel block={block} />
  if (ask.inviteOn && ask.inviteOn !== block) return null
  if (!ask.online) return <Button variant="secondary" className="min-h-11 w-full" disabled>{t('lesson.ask.offline')}</Button>
  return <SignInLink className="min-h-11 w-full" />
}

function SignInLink({ className = '' }: { className?: string }) {
  return (
    <Link to="/profile" className={`${className} inline-flex items-center justify-center rounded-xl border border-line px-4 py-2 font-medium text-accent-strong`}>
      {t('lesson.ask.signIn')}
    </Link>
  )
}

function Panel({ block }: { block: LectureBlock }) {
  const ask = useLectureAsk()!
  const language = useMeaningLanguage()
  const { code } = useLanguagePack()
  const [open, setOpen] = useState(false)
  const [question, setQuestion] = useState('')
  const [log, setLog] = useState<{ block: LectureBlock; items: Exchange[] }>({ block, items: [] })
  const [failure, setFailure] = useState<AskFailure>()
  const [pending, setPending] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const toggler = useRef<HTMLButtonElement>(null)
  const busy = useRef(false) // two taps before React re-renders must make one call
  const current = useRef(block)
  useEffect(() => {
    current.current = block
  }, [block])
  const id = useId()
  // A block of its own: another block starts with an empty panel
  const items = log.block === block ? log.items : []

  useEffect(() => {
    if (open) input.current?.focus()
  }, [open])

  // Keeps the newest message in view: the question just sent, then its answer
  const newest = useRef<HTMLLIElement>(null)
  useEffect(() => {
    if (open && (pending || items.length > 0)) newest.current?.scrollIntoView?.({ block: 'nearest' })
  }, [open, pending, items.length])

  const out = failure === 'daily_limit' || failure === 'app_limit' || ask.remaining === 0

  const show = () => {
    stopSpeaking()
    setOpen(true)
  }

  const send = async () => {
    const text = question.trim()
    if (text === '' || !ask.online || busy.current) return
    busy.current = true
    setPending(true)
    setFailure(undefined)
    stopSpeaking()
    input.current?.focus() // the clicked button is about to be disabled
    const asked = block
    try {
      const reply = await askLecture(await ask.client(), { language, ...(code === 'ko' && { studied: 'ko' as const }), lesson: ask.lesson, block: blockText(block, language), question: text, history: items.slice(-HISTORY) })
      ask.setRemaining(reply.remaining)
      if (current.current !== asked) return
      setLog((l) => ({ block: asked, items: [...(l.block === asked ? l.items : []), { question: text, answer: reply.answer }] }))
      setQuestion('')
    } catch (error) {
      const code = typeof error === 'string' ? (error as AskFailure) : 'failed'
      if (code === 'daily_limit' || code === 'app_limit') ask.setRemaining(0)
      if (code === 'disabled') ask.hide()
      if (current.current === asked) setFailure(code)
    } finally {
      busy.current = false
      setPending(false)
    }
  }

  const offline = !ask.online
  // A conversation stays readable without a network
  const unavailable = offline && items.length === 0 && question === ''
  return (
    <>
      <Button ref={toggler} variant="secondary" className="min-h-11 w-full" aria-haspopup="dialog" disabled={unavailable && !open} onClick={show}>
        {unavailable && !open ? t('lesson.ask.offline') : (
          <>
            <ChatIcon />{' '}
            {t('lesson.ask.button')}
          </>
        )}
      </Button>
      {open && (
        <AskDialog
          opener={toggler}
          subtitle={ask.remaining !== undefined && !out ? t('lesson.ask.remaining', { n: ask.remaining }) : undefined}
          onClose={() => setOpen(false)}
          footer={
            <>
              {failure === 'unauthorized' ? (
                <SignInLink className="min-h-11" />
              ) : out ? (
                <p role="status">{t(failure === 'daily_limit' ? 'lesson.ask.dailyLimit' : failure === 'app_limit' ? 'lesson.ask.appLimit' : 'lesson.ask.noneLeft')}</p>
              ) : (
                <form
                  className="flex flex-col gap-2"
                  onSubmit={(event) => {
                    event.preventDefault()
                    void send()
                  }}
                >
                  {failure === 'failed' && (
                    <p role="alert" className="text-danger">
                      {t('lesson.ask.failed')}
                    </p>
                  )}
                  {offline && <p className="text-ink-muted">{t('lesson.ask.offline')}</p>}
                  <div className="flex gap-2">
                    <label className="sr-only" htmlFor={`${id}-q`}>
                      {t('lesson.ask.label')}
                    </label>
                    {/* text-base: a smaller font makes iOS zoom the page on focus. While waiting, the question is a message above; a failure brings it back */}
                    <input
                      id={`${id}-q`}
                      ref={input}
                      value={pending ? '' : question}
                      maxLength={MAX_QUESTION}
                      readOnly={pending}
                      autoComplete="off"
                      placeholder={t('lesson.ask.placeholder')}
                      onChange={(event) => setQuestion(event.target.value)}
                      className="min-h-12 min-w-0 flex-1 rounded-xl border border-line bg-paper px-4 text-base"
                    />
                    <Button type="submit" className="min-h-12 px-5" disabled={pending || offline || question.trim() === ''}>
                      {t(failure === 'failed' ? 'lesson.ask.resend' : 'lesson.ask.send')}
                    </Button>
                  </div>
                </form>
              )}
              <p className="text-center text-xs text-ink-muted">{t('lesson.ask.disclaimer')}</p>
            </>
          }
        >
          <section className="rounded-xl border border-line bg-surface p-3 text-sm text-ink-muted">
            <h3 className="font-medium">{t('lesson.ask.about')}</h3>
            <p className="line-clamp-3">{pickLocalized(block.type === 'say' ? block.text : block.question.prompt, language)}</p>
          </section>
          <Bubble who="teacher">{t('lesson.ask.hello')}</Bubble>
          <div role="log" aria-label={t('lesson.ask.messages')}>
            <ol className="flex flex-col gap-4">
              {items.map((item, i) => (
                <li key={i} ref={!pending && i === items.length - 1 ? newest : undefined} className="flex scroll-mb-4 flex-col gap-4">
                  <Bubble who="learner">{item.question}</Bubble>
                  <Bubble who="teacher">{item.answer}</Bubble>
                </li>
              ))}
              {pending && (
                <li ref={newest} className="flex scroll-mb-4 flex-col gap-4">
                  <Bubble who="learner">{question.trim()}</Bubble>
                  <Bubble who="teacher" muted>
                    {t('lesson.ask.waiting')}
                  </Bubble>
                </li>
              )}
            </ol>
          </div>
        </AskDialog>
      )}
    </>
  )
}

function Bubble({ who, muted = false, children }: { who: 'learner' | 'teacher'; muted?: boolean; children: ReactNode }) {
  const learner = who === 'learner'
  return (
    <div className={`max-w-[85%] rounded-2xl px-4 py-2.5 ${learner ? 'self-end rounded-br-md bg-accent text-on-accent' : 'self-start rounded-bl-md border border-line bg-surface'} ${muted ? 'text-ink-muted' : ''}`}>
      <span className="sr-only">{t(learner ? 'lesson.ask.you' : 'lesson.ask.teacher')}: </span>
      <p className="whitespace-pre-line break-words">{children}</p>
    </div>
  )
}
