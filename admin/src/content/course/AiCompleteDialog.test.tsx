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
const courseRow = { id: 'c1', kind: 'course', slug: 'k1', draft: { title: { vi: 'Khoá một' }, chapters: [] }, reviewNote: null } as unknown as ContentRow

const renderDialog = (over: Partial<Parameters<typeof AiCompleteDialog>[0]> = {}) => {
  const onStart = vi.fn()
  const element = (extra: Partial<Parameters<typeof AiCompleteDialog>[0]>) => (
    <AiCompleteDialog
      course={courseRow}
      courseTitle="Khoá một"
      plan={plan}
      notes={[note]}
      estimate={3}
      pendingReviews={2}
      limit={50}
      source="Sách A"
      phase={{ state: 'confirm' }}
      onStart={onStart}
      onStop={() => {}}
      onClose={() => {}}
      {...over}
      {...extra}
    />
  )
  const view = render(element({}))
  return { onStart, rerender: (extra: Partial<Parameters<typeof AiCompleteDialog>[0]>) => view.rerender(element(extra)) }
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

  it('counts only the notes still to review', () => {
    renderDialog({ pendingReviews: 5 })
    expect(screen.getByText(new RegExp(t.counts.review(5)))).toBeInTheDocument()
  })

  it('warns once when the estimate is over the daily limit', () => {
    renderDialog({ estimate: 51, limit: 50 })
    expect(screen.getAllByText(t.overLimit)).toHaveLength(1)
  })

  it('does not warn within the limit or when the limit is unknown', () => {
    renderDialog({ estimate: 50, limit: 50 })
    renderDialog({ estimate: 99, limit: null })
    expect(screen.queryByText(t.overLimit)).not.toBeInTheDocument()
  })

  it('moves focus to Stop while running, then to Close in the report', () => {
    const view = renderDialog()
    view.rerender({ phase: { state: 'running', step: 'fill', progress: null } })
    expect(screen.getByRole('button', { name: t.stop })).toHaveFocus()
    view.rerender({ phase: { state: 'done', report: { steps: [], stoppedBy: null, missingDialogue: [] } } })
    expect(screen.getByRole('button', { name: t.close })).toHaveFocus()
  })

  it('names the AI problem that stopped the run', () => {
    renderDialog({ phase: { state: 'done', report: { steps: [], stoppedBy: 'ai', error: text.ai.errors.no_provider, missingDialogue: [] } } })
    expect(screen.getByText(text.course.complete.aiStopped(text.ai.errors.no_provider))).toBeInTheDocument()
  })

  it("shows the reviewer's notes, the course's and the grammar notes', and waits for both boxes", async () => {
    const user = userEvent.setup()
    renderDialog({ course: { ...courseRow, reviewNote: 'Câu 1 dịch sai\nBài 2 thiếu 叫' }, notes: [{ ...note, reviewNote: 'Thêm ví dụ' }, { ...note, id: 'n2', reviewNote: null }] })
    expect(screen.getByText(/Câu 1 dịch sai/)).toHaveTextContent('Bài 2 thiếu 叫')
    expect(screen.getByText('Thêm ví dụ')).toBeInTheDocument()
    await user.click(screen.getByRole('checkbox', { name: t.confirm }))
    expect(screen.getByRole('button', { name: t.start })).toBeDisabled()
    await user.click(screen.getByRole('checkbox', { name: text.review.handled }))
    expect(screen.getByRole('button', { name: t.start })).toBeEnabled()
  })

  it('asks nothing about notes when there are none', () => {
    renderDialog()
    expect(screen.queryByRole('checkbox', { name: text.review.handled })).not.toBeInTheDocument()
  })
})
