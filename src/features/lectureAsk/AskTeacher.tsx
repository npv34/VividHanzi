import { useEffect, useId, useRef, useState } from 'react'
import { Link } from 'react-router'
import { Button } from '../../components/ui/Button.tsx'
import { t } from '../../i18n/index.ts'
import type { LectureBlock } from '../content/lecture.ts'
import { useMeaningLanguage } from '../settings/settingsContext.ts'
import { stopSpeaking } from '../speech/speech.ts'
import { askLecture, blockText, type AskFailure, type Exchange } from './lectureAsk.ts'
import { useLectureAsk } from './lectureAskContext.ts'

const HISTORY = 2
const MAX_QUESTION = 300

/** "Ask the teacher" under a lecture block; nothing outside a lecture the learner plays. */
export function AskTeacher({ block }: { block: LectureBlock }) {
  const ask = useLectureAsk()
  if (!ask || ask.status !== 'on') return null // loading, or off: no flicker of a button that goes away
  if (ask.signedIn) return <Panel block={block} />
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

  // The reply pushes the form down, below the fold once the panel is long
  const newest = useRef<HTMLLIElement>(null)
  useEffect(() => {
    if (items.length > 0) newest.current?.scrollIntoView?.({ block: 'nearest' })
  }, [items.length])

  const out = failure === 'daily_limit' || failure === 'app_limit' || ask.remaining === 0
  const noForm = open && (out || failure === 'unauthorized')
  useEffect(() => {
    // The form goes away: focus on a button, where Enter and Space do not reach the lesson's shortcuts
    if (noForm && document.activeElement === document.body) toggler.current?.focus()
  }, [noForm])

  const toggle = () => {
    if (!open) stopSpeaking()
    setOpen(!open)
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
      const reply = await askLecture(await ask.client(), { language, lesson: ask.lesson, block: blockText(block, language), question: text, history: items.slice(-HISTORY) })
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
  return (
    <section className="flex flex-col gap-3">
      <Button ref={toggler} variant="secondary" className="min-h-11 w-full" aria-expanded={open} aria-controls={id} disabled={offline && !open} onClick={toggle}>
        {offline && !open ? t('lesson.ask.offline') : (
          <>
            <span aria-hidden="true">💬 </span>
            {t('lesson.ask.button')}
          </>
        )}
      </Button>
      {open && (
        <div id={id} className="flex flex-col gap-3 rounded-xl bg-paper p-3">
          {ask.remaining !== undefined && !out && <p className="text-sm text-ink-muted">{t('lesson.ask.remaining', { n: ask.remaining })}</p>}
          <div role="status" className="flex flex-col gap-3">
            <ul className="flex flex-col gap-3">
              {items.map((item, i) => (
                <li key={i} ref={i === items.length - 1 ? newest : undefined} className="flex flex-col gap-1">
                  <p>
                    <span className="font-medium">{t('lesson.ask.you')}: </span>
                    {item.question}
                  </p>
                  <p className="whitespace-pre-line">
                    <span className="font-medium">{t('lesson.ask.teacher')}: </span>
                    {item.answer}
                  </p>
                  <p className="text-sm text-ink-muted">{t('lesson.ask.disclaimer')}</p>
                </li>
              ))}
            </ul>
            {pending && <p className="text-ink-muted">{t('lesson.ask.waiting')}</p>}
          </div>
          {failure === 'unauthorized' ? (
            <SignInLink />
          ) : out ? (
            <p role="status" className="text-ink-muted">
              {t(failure === 'daily_limit' ? 'lesson.ask.dailyLimit' : failure === 'app_limit' ? 'lesson.ask.appLimit' : 'lesson.ask.noneLeft')}
            </p>
          ) : (
            <form
              className="flex flex-col gap-2"
              onSubmit={(event) => {
                event.preventDefault()
                void send()
              }}
            >
              <label className="text-sm font-medium" htmlFor={`${id}-q`}>
                {t('lesson.ask.label')}
              </label>
              {failure === 'failed' && (
                <p role="alert" className="text-danger">
                  {t('lesson.ask.failed')}
                </p>
              )}
              {offline && <p className="text-ink-muted">{t('lesson.ask.offline')}</p>}
              <div className="flex gap-2">
                {/* text-base: a smaller font makes iOS zoom the page on focus */}
                <input
                  id={`${id}-q`}
                  ref={input}
                  value={question}
                  maxLength={MAX_QUESTION}
                  readOnly={pending}
                  onChange={(event) => setQuestion(event.target.value)}
                  className="min-h-11 min-w-0 flex-1 rounded-xl border border-line bg-surface px-3 text-base"
                />
                <Button type="submit" className="min-h-11" disabled={pending || offline || question.trim() === ''}>
                  {t(failure === 'failed' ? 'lesson.ask.resend' : 'lesson.ask.send')}
                </Button>
              </div>
            </form>
          )}
        </div>
      )}
    </section>
  )
}
