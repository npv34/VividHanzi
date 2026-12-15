import { useEffect, useRef, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { Button } from '../../../../src/components/ui/Button.tsx'
import { ProgressBar } from '../../../../src/components/ui/ProgressBar.tsx'
import type { CourseContent } from '../../../../src/features/content/course.ts'
import { useDictionaryStore } from '../../../../src/features/dictionary/dictionaryContext.ts'
import { toFailure } from '../contentFailure.ts'
import { aiErrorMessage, AiFillError, callRevise } from '../../ai/aiApi.ts'
import { Dialog } from '../../components/Dialog.tsx'
import { useToast } from '../../components/toastContext.ts'
import { text } from '../../text.ts'
import { useAnnotate } from '../reading/pinyinEngine.ts'
import { draftSentence } from '../reading/readingDraft.ts'
import { applyChanges, planRevise, showChange, splitNote, toProposals, type Proposal } from './reviseFields.ts'

const t = text.course.revise

type Props = {
  client: SupabaseClient
  note: string
  /** The course as edited right now. */
  course: () => CourseContent
  /** Applies a change to the latest course and saves it; throws (after showing why) when the save fails. */
  saveNow: (change: (course: CourseContent) => CourseContent) => Promise<void>
  onClose: () => void
}

type Phase = { state: 'pick' } | { state: 'reading'; done: number; stopping?: boolean } | { state: 'check'; messages: string[] } | { state: 'saving' }
type Left = { title: string; point: string; why: string }

const keyOf = (p: Proposal) => `${p.lessonId}|${p.fieldId}`

/** AI proposes changes from the reviewer's note; the writer ticks the ones to apply. The note itself stays. */
export function ReviseDialog({ client, note, course, saveNow, onClose }: Props) {
  const toast = useToast()
  const store = useDictionaryStore()
  const { annotate, failed } = useAnnotate()
  const [lessons] = useState(() => course().chapters.flatMap((c) => c.lessons))
  // Two lessons with one title ("Ôn tập") are told apart by their chapter
  const [names] = useState(() => {
    const titles = lessons.map((l) => l.title.vi)
    const full = (chapter: string, title: string) => (titles.filter((x) => x === title).length > 1 ? `${chapter} · ${title}` : title)
    return new Map(course().chapters.flatMap((c) => c.lessons.map((l) => [l.id, full(c.title.vi, l.title.vi)] as const)))
  })
  const [split] = useState(() => splitNote(note, lessons))
  const [chosen, setChosen] = useState<ReadonlySet<string>>(() => new Set(split.own.keys()))
  const [phase, setPhase] = useState<Phase>({ state: 'pick' })
  const [proposals, setProposals] = useState<Proposal[]>([])
  const [left, setLeft] = useState<Left[]>([])
  const [accepted, setAccepted] = useState<ReadonlySet<string>>(new Set())
  const [applied, setApplied] = useState(false)
  const stop = useRef<AbortController | null>(null)
  // Leaving the page stops the calls nobody will see
  useEffect(() => () => stop.current?.abort(), [])
  // The button pressed goes away with its screen: keep the focus in the dialog
  const heading = useRef<HTMLParagraphElement>(null)
  useEffect(() => {
    if (phase.state !== 'pick') heading.current?.focus()
  }, [phase.state])

  const plan = planRevise({ ...course(), chapters: [{ id: '', title: { vi: '' }, lessons }] }, note, chosen)
  const touched = (id: string) => split.general.length > 0 || split.own.has(id)
  const titleOf = (id: string) => names.get(id) ?? ''
  const busy = phase.state === 'reading' || phase.state === 'saving'

  const ask = async () => {
    const controller = new AbortController()
    stop.current = controller
    setPhase({ state: 'reading', done: 0 })
    setLeft([...plan.tooLong.map((label) => ({ title: '', point: t.tooLong(label), why: '' }))])
    let stopped: string | null = null
    for (const [i, call] of plan.calls.entries()) {
      setPhase((now) => ({ state: 'reading', done: i, stopping: now.state === 'reading' && now.stopping }))
      try {
        const { lessonId, ...request } = call
        const reply = await callRevise(client, request)
        const lesson = lessons.find((l) => l.id === lessonId)!
        const { proposals: made, dropped } = toProposals(lesson, call.fields, reply.changes)
        setProposals((now) => [...now, ...made])
        const title = titleOf(lessonId)
        setLeft((now) => [...now, ...reply.left.map((l) => ({ ...l, title })), ...dropped.map((d) => ({ title, point: t.unusable(d.label, d.value), why: '' }))])
      } catch (error) {
        stopped = t.stopped(error instanceof AiFillError ? aiErrorMessage(error) : text.error)
        break
      }
      if (controller.signal.aborted && i < plan.calls.length - 1) {
        stopped = t.stoppedByUser
        break
      }
    }
    setPhase({ state: 'check', messages: stopped ? [stopped] : [] })
  }

  const apply = async () => {
    const ticked = proposals.filter((p) => accepted.has(keyOf(p)))
    if (!annotate || ticked.length === 0) return
    setPhase({ state: 'saving' })
    let result: ReturnType<typeof applyChanges> | undefined
    try {
      // New sentences are split with the dictionary
      const sentences = ticked.filter((p) => p.kind === 'zh').map((p) => p.to)
      if (sentences.length > 0) await store.loadText(sentences.join('\n'))
      await saveNow((now) => {
        result = applyChanges(now, ticked, (zh) => draftSentence(zh, store.wordIndex, annotate))
        return result.course
      })
    } catch (error) {
      const failure = toFailure(error)
      return setPhase({ state: 'check', messages: [failure.kind === 'conflict' ? t.conflict : failure.message] })
    }
    const { applied: saved, skipped, lostBlanks } = result!
    if (saved.length > 0) toast.success(t.applied(saved.length))
    if (skipped.length === 0 && lostBlanks.length === 0) return onClose()
    // Something still needs the writer: stay, with what was not applied
    const done = new Set(saved.map(keyOf))
    setProposals((now) => now.filter((p) => !done.has(keyOf(p))))
    setAccepted(new Set())
    setApplied(true)
    setPhase({
      state: 'check',
      messages: [
        ...(skipped.length > 0 ? [t.skipped(skipped.length)] : []),
        ...(lostBlanks.length > 0 ? [t.blanksLost(lostBlanks.map((p) => `${titleOf(p.lessonId)} · ${p.label}`).join('; '))] : []),
      ],
    })
  }

  const toggle = (set: ReadonlySet<string>, id: string) => {
    const next = new Set(set)
    if (!next.delete(id)) next.add(id)
    return next
  }

  return (
    <Dialog title={t.dialogTitle} open onClose={() => !busy && onClose()} wide>
      {phase.state === 'pick' ? (
        <div className="flex flex-col gap-3">
          <p className="max-h-40 overflow-y-auto rounded-xl border border-line p-3 text-sm whitespace-pre-line">{note}</p>
          <fieldset>
            <legend className="mb-2">{t.pick}</legend>
            <ul className="flex max-h-[35vh] flex-col gap-1 overflow-y-auto">
              {lessons.map((lesson) => (
                <li key={lesson.id}>
                  <label className="flex items-center gap-2">
                    <input type="checkbox" checked={chosen.has(lesson.id)} onChange={() => setChosen(toggle(chosen, lesson.id))} />
                    <span className={touched(lesson.id) ? '' : 'text-ink-muted'}>
                      {titleOf(lesson.id)}
                      {!touched(lesson.id) && ` (${t.notMentioned})`}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          </fieldset>
          {plan.notSent.length > 0 && (
            <ul role="alert" className="list-disc pl-5 text-sm text-danger">
              {plan.notSent.map((line) => (
                <li key={line}>{t.notSent(line.length > 120 ? `${line.slice(0, 120)}…` : line)}</li>
              ))}
            </ul>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={onClose}>
              {text.bulk.cancel}
            </Button>
            <Button disabled={plan.calls.length === 0} onClick={() => void ask()}>
              {t.run(plan.calls.length)}
            </Button>
          </div>
        </div>
      ) : phase.state === 'reading' ? (
        <div className="flex flex-col gap-3">
          <ProgressBar value={phase.done} max={plan.calls.length} label={t.dialogTitle} />
          <p ref={heading} tabIndex={-1} role="status" className="outline-none">
            {t.reading(plan.calls[phase.done]!.lesson, phase.done + 1, plan.calls.length)}
          </p>
          <div className="flex justify-end">
            <Button
              variant="secondary"
              disabled={phase.stopping}
              onClick={() => {
                stop.current?.abort()
                setPhase({ ...phase, stopping: true })
              }}
            >
              {phase.stopping ? t.stopping : text.course.complete.stop}
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <p ref={heading} tabIndex={-1} className="outline-none">
            {proposals.length > 0 ? t.check : applied ? '' : t.none}
          </p>
          {phase.state === 'check' &&
            phase.messages.map((message) => (
              <p key={message} role="alert" className="text-danger">
                {message}
              </p>
            ))}
          {failed && (
            <p role="alert" className="text-danger">
              {text.reading.engineError}
            </p>
          )}
          <div className="max-h-[55vh] overflow-y-auto">
            {[...new Set(proposals.map((p) => p.lessonId))].map((lessonId) => (
              <section key={lessonId} className="mb-4">
                <h3 className="mb-2 font-semibold">{titleOf(lessonId)}</h3>
                <ul className="flex flex-col gap-2">
                  {proposals
                    .filter((p) => p.lessonId === lessonId)
                    .map((p) => (
                      <li key={keyOf(p)} className="rounded-xl border border-line p-3">
                        <label className="flex items-start gap-2">
                          <input type="checkbox" className="mt-1" checked={accepted.has(keyOf(p))} disabled={busy} onChange={() => setAccepted(toggle(accepted, keyOf(p)))} />
                          <span className="flex min-w-0 flex-col gap-1">
                            <span className="font-medium">{p.label}</span>
                            <span className="text-ink-muted">
                              {t.from}: <del className="no-underline">{showChange(p).from || t.empty}</del>
                            </span>
                            <span>
                              {t.to}: <ins className="no-underline">{showChange(p).to || t.empty}</ins>
                            </span>
                            {p.warning && <span className="text-sm text-danger">⚠ {p.warning}</span>}
                            {p.why && <span className="text-sm text-ink-muted">{p.why}</span>}
                          </span>
                        </label>
                      </li>
                    ))}
                </ul>
              </section>
            ))}
            {left.length > 0 && (
              <section>
                <h3 className="mb-2 font-semibold">{t.leftTitle}</h3>
                <ul className="list-disc pl-5 text-sm">
                  {left.map((l, i) => (
                    <li key={i}>{[l.title, l.point, l.why].filter((part) => part !== '').join(' · ')}</li>
                  ))}
                </ul>
              </section>
            )}
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" disabled={busy} onClick={onClose}>
              {text.course.complete.close}
            </Button>
            {proposals.length > 0 && (
              <Button disabled={busy || !annotate || accepted.size === 0} onClick={() => void apply()}>
                {phase.state === 'saving' ? t.saving : t.apply(accepted.size)}
              </Button>
            )}
          </div>
        </div>
      )}
    </Dialog>
  )
}
