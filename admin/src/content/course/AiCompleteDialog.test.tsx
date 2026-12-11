import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { text } from '../../text.ts'
import type { ContentRow } from '../contentApi.ts'
import type { CompletionPlan } from './aiComplete.ts'
import { AiCompleteDialog } from './AiCompleteDialog.tsx'

afterEach(cleanup)

const t = text.course.complete
const plan: CompletionPlan = {
  blanks: [{ id: 'a', zh: '你好', context: '' }] as CompletionPlan['blanks'],
  pinyinItems: [],
  pinyinBatches: 0,
  grammarPoints: [{ detail: 'A', items: [] }],
  questionLessons: [],
  missingDialogue: [],
}
const note = { id: 'n1', kind: 'grammar', slug: 'ma-hoi', draft: { word: '吗', title: { vi: 'Câu hỏi 吗' } }, source: '' } as unknown as ContentRow

const renderDialog = (over: Partial<Parameters<typeof AiCompleteDialog>[0]> = {}) => {
  const onStart = vi.fn()
  render(
    <AiCompleteDialog
      courseTitle="Khoá một"
      plan={plan}
      notes={[note]}
      estimate={3}
      limit={50}
      source="Sách A"
      phase={{ state: 'confirm' }}
      onStart={onStart}
      onStop={() => {}}
      onClose={() => {}}
      {...over}
    />,
  )
  return { onStart }
}

describe('AiCompleteDialog', () => {
  it('starts only once the rights box is ticked, with both sources', async () => {
    const user = userEvent.setup()
    const { onStart } = renderDialog()
    const start = screen.getByRole('button', { name: t.start })
    expect(start).toBeDisabled()
    await user.click(screen.getByRole('checkbox', { name: t.confirm }))
    expect(start).toBeEnabled()
    await user.click(start)
    expect(onStart).toHaveBeenCalledWith('Sách A', text.bulk.defaultSource)
  })

  it('cannot start with an empty course source', async () => {
    const user = userEvent.setup()
    renderDialog({ source: '' })
    await user.click(screen.getByRole('checkbox', { name: t.confirm }))
    expect(screen.getByRole('button', { name: t.start })).toBeDisabled()
    await user.type(screen.getByRole('textbox', { name: t.courseSource }), 'Sách B')
    expect(screen.getByRole('button', { name: t.start })).toBeEnabled()
  })

  it('shows the estimate, the limit and the notes to send', () => {
    renderDialog()
    expect(screen.getByText(new RegExp(t.estimate(3).replace(/[.~]/g, '\\$&')))).toBeInTheDocument()
    expect(screen.getByText(new RegExp(t.limitNote(50)))).toBeInTheDocument()
    expect(screen.getByText(t.notesSummary(1))).toBeInTheDocument()
    expect(screen.getByText(/\(ma-hoi\)/)).toBeInTheDocument()
    expect(screen.getByText(new RegExp(t.counts.fill(1)))).toBeInTheDocument()
  })

  it('leaves the limit out when it could not be read', () => {
    renderDialog({ limit: null })
    expect(screen.queryByText(/Giới hạn/)).not.toBeInTheDocument()
  })

  it('shows the running step, the steps with nothing to do, and stops', async () => {
    const user = userEvent.setup()
    const onStop = vi.fn()
    renderDialog({ phase: { state: 'running', step: 'grammar', progress: [0, 1] }, onStop })
    expect(screen.getByText(/▶ Ghi chú ngữ pháp/)).toBeInTheDocument()
    expect(screen.getByText(/✓ Nghĩa và bản dịch/)).toBeInTheDocument()
    expect(screen.getAllByText(new RegExp(t.notNeeded))).toHaveLength(2)
    await user.click(screen.getByRole('button', { name: t.stop }))
    expect(onStop).toHaveBeenCalled()
  })

  it('reports failures, the stop reason and the lessons without dialogue', () => {
    renderDialog({
      phase: {
        state: 'done',
        report: {
          steps: [
            { id: 'fill', state: 'done', result: { done: 1, failed: [] } },
            { id: 'pinyin', state: 'skipped' },
            { id: 'grammar', state: 'stopped' },
            { id: 'questions', state: 'not_run' },
            { id: 'review', state: 'not_run' },
            { id: 'submit', state: 'not_run' },
          ],
          stoppedBy: 'daily_limit',
          missingDialogue: [{ lessonId: 'l9', title: 'Bài 13' }],
        },
      },
    })
    expect(screen.getByText(t.dailyLimit)).toBeInTheDocument()
    expect(screen.getByText(t.missingDialogue('Bài 13'))).toBeInTheDocument()
  })

  it('names the AI problem that stopped the run', () => {
    renderDialog({ phase: { state: 'done', report: { steps: [], stoppedBy: 'ai', error: text.ai.errors.no_provider, missingDialogue: [] } } })
    expect(screen.getByText(text.course.complete.aiStopped(text.ai.errors.no_provider))).toBeInTheDocument()
  })
})
