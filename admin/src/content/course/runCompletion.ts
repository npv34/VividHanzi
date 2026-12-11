import { AiFillError, aiErrorMessage } from '../../ai/aiApi.ts'
import type { CompletionPlan } from './aiComplete.ts'

export type StepId = 'fill' | 'pinyin' | 'grammar' | 'questions' | 'review' | 'submit'
export interface StepResult {
  done: number
  failed: { name: string; reason: string }[]
}
/** Each function saves what it did itself; it throws to stop the whole run. */
export interface CompletionSteps {
  fill(): Promise<StepResult>
  pinyin(): Promise<StepResult>
  grammar(): Promise<StepResult>
  questions(): Promise<StepResult>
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

export const ORDER: StepId[] = ['fill', 'pinyin', 'grammar', 'questions', 'review', 'submit']

export async function runCompletion(
  steps: CompletionSteps,
  plan: CompletionPlan,
  opts: { signal: AbortSignal; onStep: (id: StepId) => void; missingDialogue: CompletionPlan['missingDialogue'] },
): Promise<CompletionReport> {
  const nothingToDo: Record<StepId, boolean> = {
    fill: plan.blanks.length === 0,
    pinyin: plan.pinyinBatches === 0,
    grammar: plan.grammarPoints.length === 0,
    questions: plan.questionLessons.length === 0,
    review: false,
    submit: false,
  }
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
    if (nothingToDo[id]) {
      report.steps.push({ id, state: 'skipped' })
      continue
    }
    opts.onStep(id)
    try {
      report.steps.push({ id, state: 'done', result: await steps[id]() })
    } catch (e) {
      report.steps.push({ id, state: 'stopped' })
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
  return report
}
