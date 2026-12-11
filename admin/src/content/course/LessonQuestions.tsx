import { useEffect, useRef, useState } from 'react'
import { Button } from '../../../../src/components/ui/Button.tsx'
import type { LessonContent, LessonQuestion } from '../../../../src/features/content/course.ts'
import type { LocalizedText } from '../../../../src/features/content/types.ts'
import type { ReadingContent } from '../../../../src/features/content/reading.ts'
import { aiErrorMessage, callQuestions } from '../../ai/aiApi.ts'
import { useAdminAuth } from '../../auth/adminAuthContext.ts'
import { useToast } from '../../components/toastContext.ts'
import { text } from '../../text.ts'
import { questionsRequest } from './questionsRequest.ts'

const inputClasses = 'min-w-0 flex-1 rounded-xl border border-line bg-surface px-3 py-2'
const MAX_OPTIONS = 4

const withEn = (current: LocalizedText, language: 'vi' | 'en', value: string): LocalizedText => {
  const next = { ...current, [language]: value }
  if (next.en === '') delete next.en
  return next
}

type Props = {
  questions: LessonQuestion[]
  dialogue: ReadingContent | null
  onChange: (questions: LessonQuestion[]) => void
}

/** Comprehension questions of the lesson: a prompt, two to four options and the right one. */
export function LessonQuestions({ questions, dialogue, onChange }: Props) {
  const t = text.course.lesson
  const auth = useAdminAuth()
  const toast = useToast()
  const [running, setRunning] = useState(false)
  const mounted = useRef(true)
  const latest = useRef(questions)
  useEffect(() => {
    latest.current = questions
  }, [questions])
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  // Leaving stops the AI: ask first (the browser shows its own wording)
  useEffect(() => {
    if (!running) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [running])
  const request = questionsRequest({ questions, dialogue } as LessonContent)
  const canAsk = auth.status === 'ready' && request !== null
  const askAi = async () => {
    if (auth.status !== 'ready' || !request) return
    setRunning(true)
    try {
      const made = await callQuestions(auth.client, request)
      if (!mounted.current) return
      const seen = new Set(latest.current.map((q) => q.prompt.vi.trim().toLowerCase()))
      const fresh = made.filter((q) => !seen.has(q.prompt.trim().toLowerCase()))
      onChange([...latest.current, ...fresh.map((q) => ({ prompt: { vi: q.prompt }, options: q.options.map((vi) => ({ vi })), answer: q.answer }))])
      toast.success(t.aiQuestionsDone(fresh.length))
    } catch (e) {
      if (mounted.current) toast.error(aiErrorMessage(e))
    } finally {
      if (mounted.current) setRunning(false)
    }
  }
  const change = (q: number, patch: Partial<LessonQuestion>) =>
    onChange(questions.map((question, i) => (i === q ? { ...question, ...patch } : question)))
  const setOption = (q: number, o: number, next: LocalizedText) =>
    change(q, {
      options: questions[q]!.options.map((option, i) => (i === o ? next : option)),
    })

  return (
    <section aria-label={t.questions} className="flex flex-col gap-3">
      <h3 className="text-lg font-semibold">{t.questions}</h3>
      <p className="text-sm text-ink-muted">{t.questionsHint}</p>
      {questions.map((question, q) => (
        <fieldset key={q} className="flex flex-col gap-2 rounded-xl border border-line p-3">
          <legend className="px-1 font-medium">{t.question(q + 1)}</legend>
          <div className="flex flex-wrap gap-2">
            <input
              aria-label={t.promptVi(q + 1)}
              placeholder={t.promptPlaceholderVi}
              value={question.prompt.vi}
              onChange={(event) =>
                change(q, {
                  prompt: withEn(question.prompt, 'vi', event.target.value),
                })
              }
              className={inputClasses}
            />
            <input
              aria-label={t.promptEn(q + 1)}
              placeholder={t.promptPlaceholderEn}
              value={question.prompt.en ?? ''}
              onChange={(event) =>
                change(q, {
                  prompt: withEn(question.prompt, 'en', event.target.value),
                })
              }
              className={inputClasses}
            />
          </div>
          {question.options.map((option, o) => (
            <div key={o} className="flex flex-wrap items-center gap-2">
              <input
                type="radio"
                aria-label={t.answer(q + 1, o + 1)}
                title={t.answerTitle}
                checked={question.answer === o}
                onChange={() => change(q, { answer: o })}
              />
              <input
                aria-label={t.optionVi(q + 1, o + 1)}
                placeholder={t.optionPlaceholderVi(o + 1)}
                value={option.vi}
                onChange={(event) => setOption(q, o, withEn(option, 'vi', event.target.value))}
                className={inputClasses}
              />
              <input
                aria-label={t.optionEn(q + 1, o + 1)}
                placeholder={t.optionPlaceholderEn(o + 1)}
                value={option.en ?? ''}
                onChange={(event) => setOption(q, o, withEn(option, 'en', event.target.value))}
                className={inputClasses}
              />
              <Button
                variant="danger-quiet"
                aria-label={t.removeOption(q + 1, o + 1)}
                disabled={question.options.length <= 2}
                onClick={() =>
                  change(q, {
                    options: question.options.filter((_, i) => i !== o),
                    answer: o < question.answer ? question.answer - 1 : o === question.answer ? 0 : question.answer,
                  })
                }
              >
                {text.course.delete}
              </Button>
            </div>
          ))}
          <div className="flex gap-2">
            <Button
              variant="secondary"
              disabled={question.options.length >= MAX_OPTIONS}
              onClick={() => change(q, { options: [...question.options, { vi: '' }] })}
            >
              {t.addOption}
            </Button>
            <Button variant="danger-quiet" onClick={() => onChange(questions.filter((_, i) => i !== q))}>{t.removeQuestion(q + 1)}</Button>
          </div>
        </fieldset>
      ))}
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="secondary"
          onClick={() =>
            onChange([
              ...questions,
              {
                prompt: { vi: '' },
                options: [{ vi: '' }, { vi: '' }],
                answer: 0,
              },
            ])
          }
        >
          {t.addQuestion}
        </Button>
        {canAsk && (
          <Button variant="secondary" disabled={running} aria-busy={running} onClick={() => void askAi()}>
            {running ? t.aiQuestionsRunning : t.aiQuestions}
          </Button>
        )}
      </div>
    </section>
  )
}
