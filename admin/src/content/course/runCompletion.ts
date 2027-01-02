import { AiFillError, aiErrorMessage } from '../../ai/aiApi.ts'
import type { CompletionPlan } from './aiComplete.ts'

export type StepId = 'parts' | 'lecture' | 'fill' | 'pinyin' | 'grammar' | 'questions' | 'check' | 'review' | 'submit'
export interface StepResult {
  done: number
  failed: { name: string; reason: string }[]
  /** Stop ended the step before it went through everything. */
  stopped?: boolean
  /** Places to look at, found by `check`. */
  found?: number
}
/** Each function saves what it did itself; it throws to stop the whole run. */
export interface CompletionSteps {
  parts(): Promise<StepResult>
  lecture(): Promise<StepResult>
  fill(): Promise<StepResult>
  pinyin(): Promise<StepResult>
  grammar(): Promise<StepResult>
  questions(): Promise<StepResult>
  /** AI reads the course for mistakes; the teacher mends them. */
  check(): Promise<StepResult>
  review(): Promise<StepResult>
  submit(): Promise<StepResult>
}
export interface CompletionReport {
  steps: { id: StepId; state: 'done' | 'skipped' | 'stopped' | 'not_run'; result?: StepResult }[]
  /** 'ai': the AI cannot run (no provider, no key), `error` says why; 'error': a save or the network failed. */
  stoppedBy: 'daily_limit' | 'stop' | 'ai' | 'error' | null
  error?: string
  missingDialogue: { lessonId: string; title: string }[]
}

export const ORDER: StepId[] = ['parts', 'lecture', 'fill', 'pinyin', 'grammar', 'questions', 'check', 'review', 'submit']

export async function runCompletion(
  steps: CompletionSteps,
  plan: CompletionPlan,
  opts: {
    signal: AbortSignal
    onStep: (id: StepId) => void
    missingDialogue: CompletionPlan['missingDialogue']
    /** The plan for the course as it is now: after `parts` and `lecture`, the later steps also cover what they added. */
    replan?: () => CompletionPlan
  },
): Promise<CompletionReport> {
  const nothingToDo = (id: StepId): boolean =>
    ({
      parts: plan.partLessons.length === 0,
      lecture: plan.lectureLessons.length === 0,
      fill: plan.blanks.length === 0,
      pinyin: plan.pinyinBatches === 0,
      grammar: plan.grammarPoints.length === 0,
      questions: plan.questionLessons.length === 0,
      check: false,
      review: false,
      submit: false,
    })[id]
  const report: CompletionReport = { steps: [], stoppedBy: null, missingDialogue: opts.missingDialogue }
  for (const id of ORDER) {
    if (report.stoppedBy) {
      report.steps.push({ id, state: 'not_run' })
      continue
    }
    if (opts.signal.aborted) {
      report.stoppedBy = 'stop'
      report.steps.push({ id, state: 'not_run' })
      continue
    }
    if (id === 'fill' && opts.replan && (plan.partLessons.length > 0 || plan.lectureLessons.length > 0)) plan = opts.replan()
    if (nothingToDo(id)) {
      report.steps.push({ id, state: 'skipped' })
      continue
    }
    opts.onStep(id)
    try {
      const result = await steps[id]()
      report.steps.push({ id, state: result.stopped ? 'stopped' : 'done', result })
      if (result.stopped) report.stoppedBy = 'stop'
    } catch (e) {
      // A step that throws attaches what it did so far to the error
      report.steps.push({ id, state: 'stopped', result: (e as { partial?: StepResult } | null)?.partial })
      if (e instanceof AiFillError && e.code === 'daily_limit') report.stoppedBy = 'daily_limit'
      else if (e instanceof AiFillError) {
        report.stoppedBy = 'ai'
        report.error = aiErrorMessage(e)
      } else {
        report.stoppedBy = 'error'
        report.error = e instanceof Error ? e.message : String(e)
      }
    }
  }
  // Lessons given a dialogue in this run no longer lack one
  if (opts.replan && report.steps.some((s) => s.id === 'parts' && s.state !== 'skipped')) report.missingDialogue = opts.replan().missingDialogue
  return report
}
