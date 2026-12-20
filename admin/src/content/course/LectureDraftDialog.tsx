import { useEffect, useId, useRef, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { Button } from '../../../../src/components/ui/Button.tsx'
import type { LessonContent } from '../../../../src/features/content/course.ts'
import type { LectureBlock } from '../../../../src/features/content/lecture.ts'
import { LECTURE_REQUEST_LIMITS } from '../../../../supabase/functions/ai-fill/lecture.ts'
import { aiErrorMessage, callLecture } from '../../ai/aiApi.ts'
import { Dialog } from '../../components/Dialog.tsx'
import { useToast } from '../../components/toastContext.ts'
import { text } from '../../text.ts'
import { lectureRequest, toLectureBlocks } from './lectureDraft.ts'

const t = text.course.lesson.lectureDraft

type Props = {
  client: SupabaseClient
  lesson: LessonContent
  words: string[]
  grammar: string[]
  /** The course's language (Korean lectures have no pinyin). */
  language?: 'zh' | 'ko'
  /** The lesson as it is when called; undefined once it was deleted. */
  lessonNow: () => LessonContent | undefined
  onDraft: (blocks: LectureBlock[]) => void
}

/** `waiting`: the draft arrived, but the teacher wrote a lecture meanwhile and has to choose. */
type Phase = { state: 'form'; error?: string } | { state: 'running' } | { state: 'waiting'; blocks: LectureBlock[] }

/** The button that asks AI for a lecture, with its dialog. It stays mounted with the lesson's editor, so closing the dialog keeps the run. */
export function LectureDraftDialog({ client, lesson, words, grammar, language, lessonNow, onDraft }: Props) {
  const id = useId()
  const toast = useToast()
  const [open, setOpen] = useState(false)
  const [brief, setBrief] = useState('')
  const [replace, setReplace] = useState(false)
  const [phase, setPhase] = useState<Phase>({ state: 'form' })
  const running = useRef(false)
  const mounted = useRef(true)
  const openNow = useRef(open)
  const closeButton = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    openNow.current = open
  }, [open])
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  // The button that had focus goes away when the phase changes: keep focus in the dialog
  useEffect(() => {
    if (phase.state !== 'form' || phase.error) closeButton.current?.focus()
  }, [phase])
  // Leaving loses the draft: ask first (the browser shows its own wording)
  const unfinished = phase.state !== 'form'
  useEffect(() => {
    if (!unfinished) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [unfinished])

  const apply = (blocks: LectureBlock[], title: string) => {
    onDraft(blocks)
    setPhase({ state: 'form' })
    setOpen(false)
    toast.success(t.done(blocks.length, title))
  }
  const send = async () => {
    if (running.current) return // a second click before the re-render
    running.current = true
    const agreed = lessonNow()?.lecture
    setPhase({ state: 'running' })
    try {
      const blocks = toLectureBlocks(await callLecture(client, lectureRequest({ title: lesson.title.vi, brief, words, grammar, language })))
      const current = lessonNow()
      if (!mounted.current || !current) return toast.error(t.dropped)
      if (!current.lecture || current.lecture === agreed) return apply(blocks, current.title.vi)
      setPhase({ state: 'waiting', blocks })
      if (!openNow.current) toast.success(t.waiting(current.title.vi))
    } catch (error) {
      if (!mounted.current) return
      const message = aiErrorMessage(error)
      setPhase({ state: 'form', error: message })
      if (!openNow.current) toast.error(message)
    } finally {
      running.current = false
    }
  }
  const close = (
    <Button ref={closeButton} variant="secondary" onClick={() => setOpen(false)}>
      {t.close}
    </Button>
  )

  return (
    <>
      <Button
        variant="secondary"
        aria-busy={phase.state === 'running'}
        onClick={() => {
          setReplace(false)
          setOpen(true)
        }}
      >
        {t.open[phase.state]}
      </Button>
      <Dialog title={t.title} open={open} onClose={() => setOpen(false)}>
        {phase.state === 'form' && (
          <div className="flex flex-col gap-3">
            <label htmlFor={`${id}-brief`} className="font-medium">
              {t.brief}
            </label>
            <textarea
              id={`${id}-brief`}
              aria-describedby={`${id}-hint`}
              rows={6}
              maxLength={LECTURE_REQUEST_LIMITS.brief}
              value={brief}
              onChange={(event) => setBrief(event.target.value)}
              className="w-full rounded-xl border border-line bg-surface px-3 py-2"
            />
            <p id={`${id}-hint`} className="text-sm text-ink-muted">
              {t.hint}
            </p>
            {lesson.lecture && (
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={replace} onChange={(event) => setReplace(event.target.checked)} />
                {t.replaceFirst}
              </label>
            )}
            {phase.error && (
              <p role="alert" className="text-danger">
                {phase.error}
              </p>
            )}
            <div className="flex justify-end gap-2">
              {close}
              <Button disabled={brief.trim() === '' || (lesson.lecture !== undefined && !replace)} onClick={() => void send()}>
                {t.send}
              </Button>
            </div>
          </div>
        )}
        {phase.state === 'running' && (
          <div className="flex flex-col gap-3">
            <p role="status">{t.running}</p>
            <div className="flex justify-end">{close}</div>
          </div>
        )}
        {phase.state === 'waiting' && (
          <div className="flex flex-col gap-3">
            <p>{t.replaceWritten(phase.blocks.length)}</p>
            <div className="flex flex-wrap justify-end gap-2">
              {close}
              <Button
                variant="danger-quiet"
                onClick={() => {
                  setPhase({ state: 'form' })
                  setOpen(false)
                }}
              >
                {t.discard}
              </Button>
              <Button onClick={() => apply(phase.blocks, lesson.title.vi)}>{t.replace}</Button>
            </div>
          </div>
        )}
      </Dialog>
    </>
  )
}
