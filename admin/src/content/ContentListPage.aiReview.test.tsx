import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createFakeSupabase } from '../test/fakeSupabase.ts'
import { renderAdmin } from '../test/renderAdmin.tsx'
import { text } from '../text.ts'
import * as aiApi from '../ai/aiApi.ts'
import { saveReviews } from '../ai/grammarReview.ts'

vi.mock('../ai/aiApi.ts', async (original) => ({ ...(await original<typeof import('../ai/aiApi.ts')>()), callContentReview: vi.fn() }))

const base = { kind: 'grammar', review_note: null, source: '', source_confirmed: true, updated_by: null, author_id: 'me', created_at: '2026-12-01T00:00:00+00:00', status: 'in_review' }
const note = (id: string, title: string) => ({ ...base, id, slug: id, draft: { word: '是', pinyin: 'shi', alsoShownOn: [], title: { vi: title }, pattern: '', explanation: { vi: 'x' }, examples: [], reference: null }, updated_at: `2026-12-05T10:00:0${id.length}+00:00` })
const content = [note('g1', 'Câu một'), note('g2', 'Câu hai'), note('g3', 'Câu ba'), { ...base, kind: 'topic_set', id: 't1', slug: 't1', draft: { name: { vi: 'Đồ ăn' } }, updated_at: '2026-12-05T10:00:00+00:00' }]

const setup = (role: 'admin' | 'teacher', path = '/review-queue') =>
  renderAdmin(path, createFakeSupabase({ session: { userId: 'me', email: 'me@example.com' }, role, tables: { content }, rpc: { staff_names: () => ({ data: [] }) } }))
const rowOf = async (title: string) => (await screen.findByRole('link', { name: title === 'Đồ ăn' ? title : `是 · ${title}` })).closest('tr')!

beforeEach(() => {
  localStorage.clear()
  vi.mocked(aiApi.callContentReview).mockReset()
})

describe('AI review in the review queue', () => {
  it('labels each grammar note, leaves a skipped one pending, and selects the fine ones', async () => {
    vi.mocked(aiApi.callContentReview).mockResolvedValue([
      { id: 'g1#0', ok: true, issues: [] },
      { id: 'g2#0', ok: false, issues: ['Sai ví dụ'] },
    ])
    const user = userEvent.setup()
    setup('admin')
    await user.click(await screen.findByRole('button', { name: text.aiReview.run(3) }))
    expect(await within(await rowOf('Câu một')).findByText(text.aiReview.ok)).toBeInTheDocument()
    expect(within(await rowOf('Câu hai')).getByText('Sai ví dụ')).toBeInTheDocument()
    expect(within(await rowOf('Câu ba')).getByText(text.aiReview.pending)).toBeInTheDocument()
    expect(within(await rowOf('Đồ ăn')).queryByText(text.aiReview.pending)).not.toBeInTheDocument()
    expect(vi.mocked(aiApi.callContentReview).mock.calls[0]![1].map((n) => n.id).sort()).toEqual(['g1#0', 'g2#0', 'g3#0'])

    await user.click(screen.getByRole('button', { name: text.aiReview.selectOk(1) }))
    expect(within(await rowOf('Câu một')).getByRole('checkbox')).toBeChecked()
    expect(within(await rowOf('Câu hai')).getByRole('checkbox')).not.toBeChecked()
    expect(screen.getByRole('button', { name: text.bulk.publishButton(1) })).toBeInTheDocument()
  })

  it('a stored result for an older version of the note shows as not reviewed', async () => {
    saveReviews({ g1: { updatedAt: 'old', ok: true, issues: [] } })
    setup('admin')
    expect(within(await rowOf('Câu một')).getByText(text.aiReview.pending)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: text.aiReview.run(3) })).toBeInTheDocument()
  })

  it('is not offered on other content lists', async () => {
    setup('admin', '/content')
    await screen.findByRole('table')
    expect(screen.queryByRole('button', { name: /AI soát/ })).not.toBeInTheDocument()
    expect(screen.queryByText(text.aiReview.pending)).not.toBeInTheDocument()
  })

  it('keeps paid results and sends nothing more when the page is left mid-run', async () => {
    let finish!: (r: { id: string; ok: boolean; issues: string[] }[]) => void
    vi.mocked(aiApi.callContentReview).mockReturnValueOnce(new Promise((r) => (finish = r)))
    const many = Array.from({ length: 12 }, (_, i) => note(`n${i}`, `Ghi chú ${i}`))
    const user = userEvent.setup()
    const view = renderAdmin('/review-queue', createFakeSupabase({ session: { userId: 'me', email: 'me@example.com' }, role: 'admin', tables: { content: many }, rpc: { staff_names: () => ({ data: [] }) } }))
    await user.click(await screen.findByRole('button', { name: text.aiReview.run(12) }))
    view.unmount()
    finish([{ id: 'n0#0', ok: true, issues: [] }])
    await vi.waitFor(() => expect(JSON.parse(localStorage.getItem('vividhanzi.admin.grammarReview') ?? '{}')).toHaveProperty('n0'))
    expect(aiApi.callContentReview).toHaveBeenCalledTimes(1)
  })

  it('shows that it is stopping after Stop', async () => {
    vi.mocked(aiApi.callContentReview).mockReturnValue(new Promise(() => {}))
    const user = userEvent.setup()
    setup('admin')
    await user.click(await screen.findByRole('button', { name: text.aiReview.run(3) }))
    await user.click(screen.getByRole('button', { name: text.aiReview.stop }))
    expect(screen.getByRole('button', { name: text.aiReview.stopping })).toBeDisabled()
  })

  it('teachers do not get the review', async () => {
    setup('teacher', '/content?status=in_review')
    await screen.findByRole('table')
    expect(screen.queryByRole('button', { name: /AI soát/ })).not.toBeInTheDocument()
  })
})
