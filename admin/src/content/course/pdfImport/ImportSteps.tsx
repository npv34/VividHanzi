import { ProgressBar } from '../../../../../src/components/ui/ProgressBar.tsx'
import { text } from '../../../text.ts'

export type StepStatus = 'waiting' | 'running' | 'done' | 'failed'

export interface ImportStep {
  id: string
  label: string
  status: StepStatus
  /** What the step is doing, or what it gave. */
  detail?: string
  progress?: { value: number; max: number }
}

const MARK: Record<StepStatus, string> = { waiting: '○', running: '◐', done: '✓', failed: '✕' }
const TONE: Record<StepStatus, string> = {
  waiting: 'text-ink-muted',
  running: 'text-accent-strong',
  done: 'text-success',
  failed: 'text-danger',
}

/** The steps of an import, each with where it is and what it gave; the running one is announced. */
export function ImportSteps({ steps }: { steps: readonly ImportStep[] }) {
  const running = steps.find((s) => s.status === 'running')
  return (
    <>
      <ol aria-label={text.pdfImport.steps.label} className="flex flex-col gap-2 rounded-xl border border-line bg-paper p-3">
        {steps.map((step) => (
          <li key={step.id} className="flex gap-3">
            <span aria-hidden="true" className={`w-4 shrink-0 text-center font-semibold ${TONE[step.status]} ${step.status === 'running' ? 'motion-safe:animate-pulse' : ''}`}>
              {MARK[step.status]}
            </span>
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <p className={step.status === 'waiting' ? 'text-ink-muted' : 'font-medium'}>
                {step.label}
                <span className="sr-only"> · {text.pdfImport.steps.status[step.status]}</span>
              </p>
              {step.detail && <p className={`text-sm ${step.status === 'failed' ? 'text-danger' : 'text-ink-muted'}`}>{step.detail}</p>}
              {step.progress && <ProgressBar value={step.progress.value} max={step.progress.max} label={step.label} />}
            </div>
          </li>
        ))}
      </ol>
      {/* One live region: what is being done now */}
      <p role="status" className="sr-only">
        {running ? `${running.label}: ${running.detail ?? ''}` : ''}
      </p>
    </>
  )
}
