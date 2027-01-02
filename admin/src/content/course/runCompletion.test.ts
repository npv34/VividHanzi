import { describe, expect, it, vi } from 'vitest'
import { AiFillError } from '../../ai/aiApi.ts'
import { text } from '../../text.ts'
import type { CompletionPlan } from './aiComplete.ts'
import { runCompletion, type CompletionSteps, type StepId, type StepResult } from './runCompletion.ts'

const ok: StepResult = { done: 1, failed: [] }
const missing = [{ lessonId: 'l1', title: 'Bài 1' }]
const fullPlan = {
  blanks: [{}],
  pinyinItems: [],
  pinyinBatches: 1,
  grammarPoints: [{}],
  questionLessons: ['l1'],
  partLessons: [],
  lectureLessons: [],
  missingDialogue: missing,
} as unknown as CompletionPlan

function fakeSteps(over: Partial<Record<StepId, () => Promise<StepResult>>> = {}) {
  const calls: StepId[] = []
  const step = (id: StepId) => vi.fn(async () => { calls.push(id); return (over[id] ?? (async () => ok))() })
  const steps: CompletionSteps = { parts: step('parts'), lecture: step('lecture'), fill: step('fill'), pinyin: step('pinyin'), grammar: step('grammar'), questions: step('questions'), check: step('check'), review: step('review'), submit: step('submit') }
  return { steps, calls }
}
const run = (steps: CompletionSteps, plan = fullPlan, signal = new AbortController().signal, onStep = vi.fn()) =>
  runCompletion(steps, plan, { signal, onStep, missingDialogue: missing })

describe('runCompletion', () => {
  it('runs the six steps in order when no part is missing', async () => {
    const { steps, calls } = fakeSteps()
    const onStep = vi.fn()
    const r = await run(steps, fullPlan, new AbortController().signal, onStep)
    expect(calls).toEqual(['fill', 'pinyin', 'grammar', 'questions', 'check', 'review', 'submit']) // parts and lecture: nothing to do
    expect(onStep.mock.calls.map((c) => c[0])).toEqual(calls)
    expect(r.steps.map((s) => s.state)).toEqual(['skipped', 'skipped', 'done', 'done', 'done', 'done', 'done', 'done', 'done'])
    expect(r.stoppedBy).toBeNull()
  })

  it('skips steps with nothing to do', async () => {
    const { steps, calls } = fakeSteps()
    const plan = { ...fullPlan, blanks: [], pinyinBatches: 0, grammarPoints: [], questionLessons: [] } as CompletionPlan
    const r = await run(steps, plan)
    expect(calls).toEqual(['check', 'review', 'submit'])
    expect(r.steps.map((s) => s.state)).toEqual(['skipped', 'skipped', 'skipped', 'skipped', 'skipped', 'skipped', 'done', 'done', 'done'])
  })

  it('stops on daily_limit and does not call later steps', async () => {
    const { steps, calls } = fakeSteps({ grammar: async () => { throw new AiFillError('daily_limit') } })
    const r = await run(steps)
    expect(r.steps.map((s) => s.state)).toEqual(['skipped', 'skipped', 'done', 'done', 'stopped', 'not_run', 'not_run', 'not_run', 'not_run'])
    expect(r.stoppedBy).toBe('daily_limit')
    expect(calls).not.toContain('submit')
  })

  it('tells an AI that cannot run apart from a save or network error', async () => {
    const { steps } = fakeSteps({ fill: async () => { throw new AiFillError('no_provider') } })
    const r = await run(steps)
    expect(r.stoppedBy).toBe('ai')
    expect(r.error).toBe(text.ai.errors.no_provider)
  })

  it('reports other errors with their message', async () => {
    const { steps } = fakeSteps({ fill: async () => { throw new Error('boom') } })
    const r = await run(steps)
    expect(r.stoppedBy).toBe('error')
    expect(r.error).toBe('boom')
    expect(r.steps[2]?.state).toBe('stopped')
  })

  it('marks the rest not_run when aborted before questions', async () => {
    const ctl = new AbortController()
    const { steps } = fakeSteps({ grammar: async () => { ctl.abort(); return ok } })
    const r = await run(steps, fullPlan, ctl.signal)
    expect(r.steps.map((s) => s.state)).toEqual(['skipped', 'skipped', 'done', 'done', 'done', 'not_run', 'not_run', 'not_run', 'not_run'])
    expect(r.stoppedBy).toBe('stop')
  })

  it('keeps the failed list from submit and has no stop', async () => {
    const failed = [{ name: 'ba-ju', reason: 'missing_vi' }]
    const { steps } = fakeSteps({ submit: async () => ({ done: 0, failed }) })
    const r = await run(steps)
    expect(r.steps[8]?.result?.failed).toEqual(failed)
    expect(r.stoppedBy).toBeNull()
  })

  it('keeps the partial result of a step the daily limit stopped', async () => {
    const partial = { done: 2, failed: [{ name: 'B', reason: 'x' }] }
    const { steps } = fakeSteps({ grammar: async () => { throw Object.assign(new AiFillError('daily_limit'), { partial }) } })
    const r = await run(steps)
    expect(r.steps[4]).toEqual({ id: 'grammar', state: 'stopped', result: partial })
  })

  it('shows a step Stop ended early as stopped, with its result, and runs no later step', async () => {
    const result = { done: 1, failed: [], stopped: true }
    const { steps, calls } = fakeSteps({ grammar: async () => result })
    const r = await run(steps)
    expect(r.steps[4]).toEqual({ id: 'grammar', state: 'stopped', result })
    expect(r.stoppedBy).toBe('stop')
    expect(calls).not.toContain('questions')
  })

  it('includes missingDialogue', async () => {
    const { steps } = fakeSteps()
    expect((await run(steps)).missingDialogue).toEqual(missing)
  })
})

describe('runCompletion with missing parts', () => {
  it('runs parts and lecture first, then plans again so the next steps cover what they added', async () => {
    const { steps, calls } = fakeSteps()
    const first = { ...fullPlan, blanks: [], partLessons: [{ lessonId: 'l1', need: ['dialogue'] }], lectureLessons: ['l1'] } as unknown as CompletionPlan
    const after = { ...fullPlan, missingDialogue: [] } as CompletionPlan
    const replan = vi.fn(() => after)
    const r = await runCompletion(steps, first, { signal: new AbortController().signal, onStep: vi.fn(), missingDialogue: missing, replan })
    expect(calls).toEqual(['parts', 'lecture', 'fill', 'pinyin', 'grammar', 'questions', 'check', 'review', 'submit'])
    expect(r.missingDialogue).toEqual([])
  })
})
