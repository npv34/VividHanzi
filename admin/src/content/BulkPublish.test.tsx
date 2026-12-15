import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { createFakeSupabase, type FakeCall } from '../test/fakeSupabase.ts'
import { renderAdmin } from '../test/renderAdmin.tsx'
import { text } from '../text.ts'

const row = (id: string, kind: string, draft: unknown) => ({
  id,
  kind,
  slug: id,
  draft,
  status: 'in_review',
  review_note: null,
  source: 'x',
  source_confirmed: true,
  author_id: 'other',
  updated_by: null,
  created_at: '2026-12-01T00:00:00.000001+00:00',
  updated_at: `2026-12-05T10:00:00.${id.length}+00:00`,
})
const note = (word: string, title: string) => ({
  word, pinyin: 'ba', alsoShownOn: [], title: { vi: title }, pattern: `S + ${word}`, explanation: { vi: 'Giải thích' },
  examples: [{ zh: `我${word}书`, translation: { vi: 'Dịch' } }], reference: null,
})
const topicSet = (itemIds: string[]) => ({ name: { vi: 'Bài đọc' }, description: { vi: 'Mô tả' }, icon: '👪', itemIds, meanings: {} })
const tableRows = [
  row('g1', 'grammar', note('把', 'Mẫu 把')),
  row('r2', 'topic_set', topicSet(['word:爸爸'])),
  row('g3', 'grammar', note('被', 'Mẫu 被')),
]
const publishes = (calls: FakeCall[]) => calls.filter((c) => c.type === 'rpc' && c.name === 'publish_content')

function setup(publish: (a: unknown) => unknown = (a) => ({ data: { ...tableRows.find((r) => r.id === (a as { p_id: string }).p_id)!, status: 'published' } }), rows = tableRows, loadChunk?: () => Promise<never>) {
  const fake = createFakeSupabase({
    session: { userId: 'me', email: 'me@example.com' },
    role: 'admin',
    tables: { content: rows },
    rpc: { staff_names: () => ({ data: [] }), publish_content: publish as never },
  })
  renderAdmin('/review-queue', fake, { loadChunk })
  return fake
}

const open = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(await screen.findByRole('button', { name: text.bulk.selectEvery }))
  await user.click(screen.getByRole('button', { name: text.bulk.publishButton(3) }))
  return within(screen.getByRole('dialog'))
}

describe('bulk publish from the review queue', () => {
  it('has a checkbox on every row of any kind', async () => {
    setup()
    await screen.findByRole('checkbox', { name: text.bulk.select('Bài đọc') })
    expect(screen.getAllByRole('checkbox')).toHaveLength(3)
  })

  it('publishes the selected rows in order with their updated_at', async () => {
    const user = userEvent.setup()
    const fake = setup()
    const dialog = await open(user)
    expect(dialog.getByText(text.bulk.publishWarning)).toBeInTheDocument()
    await user.click(dialog.getByRole('button', { name: text.bulk.publish }))
    expect(await dialog.findByText(text.bulk.publishSummary(3, 0))).toBeInTheDocument()
    expect(publishes(fake.calls).map((c) => c.args)).toEqual(tableRows.map((r) => ({ p_id: r.id, p_expected_updated_at: r.updated_at })))
    expect(within(screen.getByRole('status', { name: text.toast.successRegion })).getByText(text.bulk.publishSummary(3, 0))).toBeInTheDocument()
  })

  it('a conflict skips that row and goes on', async () => {
    const user = userEvent.setup()
    const fake = setup((a) => ((a as { p_id: string }).p_id === 'r2' ? { error: { code: 'PT409', message: 'conflict' } } : { data: tableRows[0] }))
    const dialog = await open(user)
    await user.click(dialog.getByRole('button', { name: text.bulk.publish }))
    expect(await dialog.findByText(text.bulk.publishSummary(2, 1))).toBeInTheDocument()
    expect(dialog.getByRole('link', { name: 'Bài đọc' })).toHaveAttribute('href', '/content/r2/review')
    expect(publishes(fake.calls)).toHaveLength(3)
  })

  it('a network error stops and counts the rest as not published', async () => {
    const user = userEvent.setup()
    const fake = setup(() => ({ error: { code: '', message: 'TypeError: Failed to fetch' } }))
    const dialog = await open(user)
    await user.click(dialog.getByRole('button', { name: text.bulk.publish }))
    expect(await dialog.findByText(text.bulk.publishSummary(0, 0))).toBeInTheDocument()
    expect(dialog.getByText(text.bulk.publishStopped(3))).toBeInTheDocument()
    expect(publishes(fake.calls)).toHaveLength(1)
  })

  it('skips a row with errors, says why, and publishes the rest', async () => {
    const user = userEvent.setup()
    const broken = { ...note('完/好', 'Mẫu 完'), examples: [{ zh: '我写完了', translation: { vi: 'Dịch' } }] }
    const fake = setup(undefined, [row('g1', 'grammar', broken), tableRows[1]!, tableRows[2]!])
    const dialog = await open(user)
    await user.click(dialog.getByRole('button', { name: text.bulk.publish }))
    expect(await dialog.findByText(text.bulk.publishSummary(2, 1))).toBeInTheDocument()
    expect(dialog.getByText(/Ví dụ 1 không chứa "完\/好"/)).toBeInTheDocument()
    expect(publishes(fake.calls).map((c) => (c.args as { p_id: string }).p_id)).toEqual(['r2', 'g3'])
  })

  it('skips a topic set with a word the dictionary does not have', async () => {
    const user = userEvent.setup()
    const fake = setup(undefined, [tableRows[0]!, row('r2', 'topic_set', topicSet(['word:龘'])), tableRows[2]!])
    const dialog = await open(user)
    await user.click(dialog.getByRole('button', { name: text.bulk.publish }))
    expect(await dialog.findByText(/Không có trong từ điển: word:龘/)).toBeInTheDocument()
    expect(publishes(fake.calls)).toHaveLength(2)
  })

  it('skips a row it cannot check because the dictionary did not load', async () => {
    const user = userEvent.setup()
    const fake = setup(undefined, [tableRows[0]!, row('r2', 'topic_set', topicSet(['word:龘'])), tableRows[2]!], () => Promise.reject(new Error('offline')))
    const dialog = await open(user)
    await user.click(dialog.getByRole('button', { name: text.bulk.publish }))
    expect(await dialog.findByText(new RegExp(text.bulk.dictionaryError))).toBeInTheDocument()
    expect(publishes(fake.calls)).toHaveLength(2)
  })
})
