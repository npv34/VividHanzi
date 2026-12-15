import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createFakeSupabase } from '../test/fakeSupabase.ts'
import { renderAdmin } from '../test/renderAdmin.tsx'
import { text } from '../text.ts'
import * as aiApi from '../ai/aiApi.ts'
import { sendBackNote } from '../ai/contentReview.ts'
import { REVIEW_STORAGE_KEY, saveReviews } from '../ai/grammarReview.ts'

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
    await user.click(await screen.findByRole('button', { name: text.aiReview.run(4, 1) }))
    expect(await within(await rowOf('Câu một')).findByText(text.aiReview.ok)).toBeInTheDocument()
    expect(within(await rowOf('Câu hai')).getByText('Sai ví dụ')).toBeInTheDocument()
    expect(within(await rowOf('Câu ba')).getByText(text.aiReview.pending)).toBeInTheDocument()
    expect(within(await rowOf('Đồ ăn')).getByText(text.aiReview.pending)).toBeInTheDocument()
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
    expect(screen.getByRole('button', { name: text.aiReview.run(4, 1) })).toBeInTheDocument()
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
    await user.click(await screen.findByRole('button', { name: text.aiReview.run(12, 2) }))
    view.unmount()
    finish([{ id: 'n0#0', ok: true, issues: [] }])
    await vi.waitFor(() => expect(JSON.parse(localStorage.getItem(REVIEW_STORAGE_KEY) ?? '{}')).toHaveProperty('n0'))
    expect(aiApi.callContentReview).toHaveBeenCalledTimes(1)
  })

  it('shows that it is stopping after Stop', async () => {
    vi.mocked(aiApi.callContentReview).mockReturnValue(new Promise(() => {}))
    const user = userEvent.setup()
    setup('admin')
    await user.click(await screen.findByRole('button', { name: text.aiReview.run(4, 1) }))
    await user.click(screen.getByRole('button', { name: text.aiReview.stop }))
    expect(screen.getByRole('button', { name: text.aiReview.stopping })).toBeDisabled()
  })

  it('shows four labels for one row of each kind and the call cost', async () => {
    const mixed = [
      ...content,
      { ...base, kind: 'course', id: 'c1', slug: 'c1', draft: { title: { vi: 'Khoá' }, lessons: [{ title: { vi: 'Bài A' } }] }, updated_at: '2026-12-05T10:00:00+00:00' },
      { ...base, kind: 'reading', id: 'r1', slug: 'r1', draft: { title: { vi: 'Đọc' }, paragraphs: [] }, updated_at: '2026-12-05T10:00:00+00:00' },
    ].filter((r) => r.id !== 'g2' && r.id !== 'g3')
    renderAdmin('/review-queue', createFakeSupabase({ session: { userId: 'me', email: 'me@example.com' }, role: 'admin', tables: { content: mixed }, rpc: { staff_names: () => ({ data: [] }) } }))
    await screen.findByRole('table')
    expect(screen.getAllByText(text.aiReview.pending)).toHaveLength(4)
    expect(screen.getByRole('button', { name: text.aiReview.run(4, 1) })).toBeInTheDocument()
  })

  it('asks before a run of more than 30 calls, and starts a run of 30 at once', async () => {
    vi.mocked(aiApi.callContentReview).mockResolvedValue([])
    const user = userEvent.setup()
    // 10 notes per call
    const mk = (n: number) => Array.from({ length: n }, (_, i) => note(`n${i}`, `Ghi chú ${i}`))
    const view = (n: number) => renderAdmin('/review-queue', createFakeSupabase({ session: { userId: 'me', email: 'me@example.com' }, role: 'admin', tables: { content: mk(n) }, rpc: { staff_names: () => ({ data: [] }) } }))
    const big = view(310)
    await user.click(await screen.findByRole('button', { name: text.aiReview.run(310, 31) }))
    expect(screen.getByText(text.aiReview.confirmBody(31))).toBeInTheDocument()
    expect(aiApi.callContentReview).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: text.aiReview.confirmRun }))
    await vi.waitFor(() => expect(aiApi.callContentReview).toHaveBeenCalledTimes(31))
    big.unmount()
    vi.mocked(aiApi.callContentReview).mockClear()
    view(300)
    await user.click(await screen.findByRole('button', { name: text.aiReview.run(300, 30) }))
    expect(screen.queryByText(text.aiReview.confirmTitle)).not.toBeInTheDocument()
    await vi.waitFor(() => expect(aiApi.callContentReview).toHaveBeenCalledTimes(30))
  })

  it('flags a too long row at once, even over a stored ok', async () => {
    const long = { ...note('g1', 'Dài'), draft: { ...note('g1', 'Dài').draft, explanation: { vi: 'x'.repeat(7000) } } }
    saveReviews({ g1: { updatedAt: long.updated_at.replace('+00:00', '+00:00'), ok: true, issues: [] } })
    renderAdmin('/review-queue', createFakeSupabase({ session: { userId: 'me', email: 'me@example.com' }, role: 'admin', tables: { content: [long] }, rpc: { staff_names: () => ({ data: [] }) } }))
    const row = (await screen.findByRole('link', { name: '是 · Dài' })).closest('tr')!
    expect(within(row).getByText(text.aiReview.flagged)).toBeInTheDocument()
    expect(within(row).getByText(text.aiReview.tooLong('Dài'))).toBeInTheDocument()
  })

  it('keeps finished rows and shows the toast when the daily limit hits on the second call', async () => {
    vi.mocked(aiApi.callContentReview)
      .mockImplementationOnce(async (_client, units) => units.map((u) => ({ id: u.id, ok: true, issues: [] })))
      .mockRejectedValueOnce(new aiApi.AiFillError('daily_limit'))
    const many = Array.from({ length: 12 }, (_, i) => note(`n${i}`, `Ghi chú ${i}`))
    const user = userEvent.setup()
    renderAdmin('/review-queue', createFakeSupabase({ session: { userId: 'me', email: 'me@example.com' }, role: 'admin', tables: { content: many }, rpc: { staff_names: () => ({ data: [] }) } }))
    await user.click(await screen.findByRole('button', { name: text.aiReview.run(12, 2) }))
    expect(await screen.findByText(text.ai.errors.daily_limit)).toBeInTheDocument()
    expect(screen.getAllByText(text.aiReview.ok)).toHaveLength(10)
    expect(screen.getAllByText(text.aiReview.pending)).toHaveLength(2)
  })

  it('sends a flagged row back with the AI reasons, and keeps the dialog open when the row was already handled', async () => {
    vi.mocked(aiApi.callContentReview).mockResolvedValue([{ id: 'g1#0', ok: false, issues: ['Sai ví dụ'] }])
    const user = userEvent.setup()
    const fake = createFakeSupabase({ session: { userId: 'me', email: 'me@example.com' }, role: 'admin', tables: { content: [content[0]!] }, rpc: { staff_names: () => ({ data: [] }), request_changes: () => ({ error: { code: 'PT422', message: 'invalid_status' } }) } })
    renderAdmin('/review-queue', fake)
    await user.click(await screen.findByRole('button', { name: text.aiReview.run(1, 1) }))
    await user.click(await screen.findByRole('button', { name: text.bulk.close }))
    await user.click(await screen.findByRole('button', { name: text.aiReview.sendBack }))
    const box = screen.getByRole('textbox', { name: text.review.note })
    expect(box).toHaveValue(sendBackNote(['Sai ví dụ']))
    const reads = vi.spyOn(fake, 'from')
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: text.aiReview.sendBack }))
    expect(await screen.findByText(text.contentError.invalid_status!)).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: text.review.note })).toHaveValue(sendBackNote(['Sai ví dụ']))
    await vi.waitFor(() => expect(reads).toHaveBeenCalled())
  })

  it('teachers do not get the review', async () => {
    setup('teacher', '/content?status=in_review')
    await screen.findByRole('table')
    expect(screen.queryByRole('button', { name: /AI soát/ })).not.toBeInTheDocument()
  })

  it('shows what AI is reading and what it found, goes on while hidden, and can be read again after', async () => {
    const finish: ((r: { id: string; ok: boolean; issues: string[] }[]) => void)[] = []
    vi.mocked(aiApi.callContentReview).mockImplementation(() => new Promise((r) => finish.push(r)))
    const many = Array.from({ length: 12 }, (_, i) => note(`n${i}`, `Ghi chú ${i}`))
    const user = userEvent.setup()
    renderAdmin('/review-queue', createFakeSupabase({ session: { userId: 'me', email: 'me@example.com' }, role: 'admin', tables: { content: many }, rpc: { staff_names: () => ({ data: [] }) } }))
    await user.click(await screen.findByRole('button', { name: text.aiReview.run(12, 2) }))
    const dialog = () => within(screen.getByRole('dialog', { name: text.aiReview.runTitle }))
    expect(dialog().getByRole('status')).toHaveTextContent(/^AI đang đọc: .* và 7 mục khác…$/)
    expect(dialog().getAllByText(text.aiReview.partReading)).toHaveLength(10)
    expect(dialog().getAllByText(text.aiReview.partWaiting)).toHaveLength(2)

    const asked = vi.mocked(aiApi.callContentReview).mock.calls[0]![1]
    finish[0]!(asked.slice(1).map((u, i) => ({ id: u.id, ok: i > 0, issues: i > 0 ? [] : ['Sai ví dụ'] })))
    expect(await dialog().findByText('Sai ví dụ')).toBeInTheDocument()
    expect(dialog().getAllByText(text.aiReview.partMissing)).toHaveLength(1)
    expect(dialog().getAllByText(text.aiReview.partReading)).toHaveLength(2)

    await user.click(dialog().getByRole('button', { name: text.aiReview.hide }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByText(text.aiReview.progress(1, 2))).toBeInTheDocument()
    finish[1]!(vi.mocked(aiApi.callContentReview).mock.calls[1]![1].map((u) => ({ id: u.id, ok: true, issues: [] })))
    await vi.waitFor(() => expect(screen.queryByText(text.aiReview.progress(1, 2))).not.toBeInTheDocument())
    await user.click(screen.getByRole('button', { name: text.aiReview.showRun }))
    expect(dialog().getByRole('status')).toHaveTextContent(text.aiReview.runFinished)
    expect(dialog().getByText('Sai ví dụ')).toBeInTheDocument()
  })

  it('says it stopped, and leaves the rest as not reviewed', async () => {
    let finish!: (r: { id: string; ok: boolean; issues: string[] }[]) => void
    vi.mocked(aiApi.callContentReview).mockReturnValueOnce(new Promise((r) => (finish = r)))
    const many = Array.from({ length: 12 }, (_, i) => note(`n${i}`, `Ghi chú ${i}`))
    const user = userEvent.setup()
    renderAdmin('/review-queue', createFakeSupabase({ session: { userId: 'me', email: 'me@example.com' }, role: 'admin', tables: { content: many }, rpc: { staff_names: () => ({ data: [] }) } }))
    await user.click(await screen.findByRole('button', { name: text.aiReview.run(12, 2) }))
    await user.click(screen.getByRole('button', { name: text.aiReview.stop }))
    finish([])
    const dialog = within(screen.getByRole('dialog'))
    expect(await dialog.findByText(text.aiReview.runStopped)).toBeInTheDocument()
    expect(dialog.getAllByText(text.aiReview.partNotRead)).toHaveLength(2)
    expect(aiApi.callContentReview).toHaveBeenCalledTimes(1)
  })
})
