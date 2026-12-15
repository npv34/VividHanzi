import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { createFakeSupabase, type FakeCall } from '../test/fakeSupabase.ts'
import { renderAdmin } from '../test/renderAdmin.tsx'
import { text } from '../text.ts'

const note = (word: string, over: Record<string, unknown> = {}) => ({
  word,
  pinyin: word,
  title: { vi: `Mẫu ${word}` },
  pattern: `A ${word} B`,
  explanation: { vi: 'Giải thích' },
  examples: [{ zh: `我${word}你`, translation: { vi: 'Tôi' } }],
  ...over,
})
const row = (id: string, draft: unknown, over: Record<string, unknown> = {}) => ({
  id,
  kind: 'grammar',
  slug: id,
  draft,
  status: 'draft',
  review_note: null,
  source: '',
  source_confirmed: false,
  author_id: 'me',
  updated_by: null,
  created_at: '2026-12-01T00:00:00.000001+00:00',
  updated_at: '2026-12-05T10:00:00.5+00:00',
  ...over,
})
const rows = [
  row('g1', note('把')),
  row('g2', note('被'), { status: 'changes_requested' }),
  row('g3', note('了'), { author_id: 'other' }),
  row('g4', note('过'), { status: 'in_review' }),
  row('g5', note('的'), { status: 'published' }),
]
const rpcs = (calls: FakeCall[], name: string) => calls.filter((c) => c.type === 'rpc' && c.name === name)

function setup(role: 'admin' | 'teacher' = 'teacher', tableRows: unknown[] = rows, rpc: Parameters<typeof createFakeSupabase>[0] extends infer O ? NonNullable<O extends { rpc?: infer R } ? R : never> : never = {}, path = '/grammar') {
  const fake = createFakeSupabase({
    session: { userId: 'me', email: 'me@example.com' },
    role,
    tables: { content: tableRows },
    rpc: {
      staff_names: () => ({ data: [] }),
      save_content: (a) => ({ data: { ...tableRows.find((r) => (r as { id: string }).id === (a as { p_id: string }).p_id) as object, updated_at: '2026-12-06T00:00:00+00:00' } }),
      submit_content: (a) => ({ data: { ...tableRows.find((r) => (r as { id: string }).id === (a as { p_id: string }).p_id) as object, status: 'in_review' } }),
      ...rpc,
    },
  })
  renderAdmin(path, fake)
  return fake
}

const openDialog = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(await screen.findByRole('button', { name: text.bulk.selectAll }))
  await user.click(screen.getByRole('button', { name: text.bulk.submitButton(2) }))
  return screen.getByRole('dialog')
}

describe('bulk submit of grammar notes', () => {
  it('has checkboxes only on own draft or changes_requested rows', async () => {
    setup()
    await screen.findByRole('link', { name: '把 · Mẫu 把' })
    expect(screen.getByRole('checkbox', { name: text.bulk.select('把 · Mẫu 把') })).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: text.bulk.select('被 · Mẫu 被') })).toBeInTheDocument()
    expect(screen.getAllByRole('checkbox')).toHaveLength(2)
  })

  it('an admin may select the notes of others too', async () => {
    setup('admin')
    await screen.findByRole('link', { name: '把 · Mẫu 把' })
    expect(screen.getAllByRole('checkbox')).toHaveLength(3)
  })

  it('"select all drafts" selects them and Bỏ chọn clears', async () => {
    const user = userEvent.setup()
    setup()
    expect(screen.queryByRole('button', { name: text.bulk.clear })).not.toBeInTheDocument()
    await user.click(await screen.findByRole('button', { name: text.bulk.selectAll }))
    for (const box of screen.getAllByRole('checkbox')) expect(box).toBeChecked()
    expect(screen.getByRole('button', { name: text.bulk.submitButton(2) })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: text.bulk.clear }))
    expect(screen.queryByRole('button', { name: text.bulk.submitButton(2) })).not.toBeInTheDocument()
  })

  it('other kinds have no checkboxes', async () => {
    setup('teacher', rows, {}, '/content')
    await screen.findByRole('link', { name: '把 · Mẫu 把' })
    expect(screen.queryAllByRole('checkbox')).toHaveLength(0)
    expect(screen.queryByRole('button', { name: text.bulk.selectAll })).not.toBeInTheDocument()
  })

  it('needs the rights box before sending', async () => {
    const user = userEvent.setup()
    setup()
    const dialog = within(await openDialog(user))
    expect(dialog.getByLabelText(text.bulk.source)).toHaveValue(text.bulk.defaultSource)
    const send = dialog.getByRole('button', { name: text.bulk.send })
    expect(send).toBeDisabled()
    await user.click(dialog.getByRole('checkbox', { name: text.bulk.confirm }))
    expect(send).toBeEnabled()
    await user.clear(dialog.getByLabelText(text.bulk.source))
    expect(send).toBeDisabled()
  })

  it("sending clears a reviewer's note, so it is shown and has to be ticked as handled", async () => {
    const user = userEvent.setup()
    setup('teacher', [rows[0]!, { ...rows[1]!, review_note: 'Thêm ví dụ' }])
    const dialog = within(await openDialog(user))
    expect(dialog.getByText('Thêm ví dụ')).toBeInTheDocument()
    await user.click(dialog.getByRole('checkbox', { name: text.bulk.confirm }))
    expect(dialog.getByRole('button', { name: text.bulk.send })).toBeDisabled()
    await user.click(dialog.getByRole('checkbox', { name: text.review.handled }))
    expect(dialog.getByRole('button', { name: text.bulk.send })).toBeEnabled()
  })

  it('saves then submits each valid note in order with the source', async () => {
    const user = userEvent.setup()
    const fake = setup()
    const dialog = within(await openDialog(user))
    await user.click(dialog.getByRole('checkbox', { name: text.bulk.confirm }))
    await user.click(dialog.getByRole('button', { name: text.bulk.send }))
    expect(await dialog.findByText(text.bulk.summary(2, 0))).toBeInTheDocument()
    const calls = fake.calls.filter((c) => c.name === 'save_content' || c.name === 'submit_content')
    expect(calls.map((c) => [c.name, (c.args as { p_id: string }).p_id])).toEqual([
      ['save_content', 'g1'],
      ['submit_content', 'g1'],
      ['save_content', 'g2'],
      ['submit_content', 'g2'],
    ])
    expect(calls[0]!.args).toMatchObject({ p_source: text.bulk.defaultSource, p_source_confirmed: true })
    expect(within(screen.getByRole('status', { name: text.toast.successRegion })).getByText(text.bulk.summary(2, 0))).toBeInTheDocument()
  })

  it('skips an invalid note with its reason and a link, and sends the rest', async () => {
    const user = userEvent.setup()
    const bad = row('g1', note('把', { examples: [] }))
    const fake = setup('teacher', [bad, rows[1]!])
    const dialog = within(await openDialog(user))
    await user.click(dialog.getByRole('checkbox', { name: text.bulk.confirm }))
    await user.click(dialog.getByRole('button', { name: text.bulk.send }))
    expect(await dialog.findByText(text.bulk.summary(1, 1))).toBeInTheDocument()
    const link = dialog.getByRole('link', { name: '把 · Mẫu 把' })
    expect(link).toHaveAttribute('href', '/content/g1')
    expect(link.closest('li')).toHaveTextContent('Cần ít nhất một ví dụ')
    expect(rpcs(fake.calls, 'save_content')).toHaveLength(1)
  })

  it('a conflict skips that note and goes on', async () => {
    const user = userEvent.setup()
    const fake = setup('teacher', rows, {
      save_content: (a) => ((a as { p_id: string }).p_id === 'g1' ? { error: { code: 'PT409', message: 'conflict' } } : { data: rows[1] }),
    })
    const dialog = within(await openDialog(user))
    await user.click(dialog.getByRole('checkbox', { name: text.bulk.confirm }))
    await user.click(dialog.getByRole('button', { name: text.bulk.send }))
    expect(await dialog.findByText(text.bulk.summary(1, 1))).toBeInTheDocument()
    expect(dialog.getByRole('link', { name: '把 · Mẫu 把' })).toBeInTheDocument()
    await waitFor(() => expect(rpcs(fake.calls, 'submit_content')).toHaveLength(1))
  })

  it('a network failure stops the run', async () => {
    const user = userEvent.setup()
    const fake = setup('teacher', rows, { save_content: () => ({ error: { code: '', message: 'TypeError: Failed to fetch' } }) })
    const dialog = within(await openDialog(user))
    await user.click(dialog.getByRole('checkbox', { name: text.bulk.confirm }))
    await user.click(dialog.getByRole('button', { name: text.bulk.send }))
    expect(await dialog.findByText(text.bulk.summary(0, 0))).toBeInTheDocument()
    expect(rpcs(fake.calls, 'save_content')).toHaveLength(1)
  })
})
