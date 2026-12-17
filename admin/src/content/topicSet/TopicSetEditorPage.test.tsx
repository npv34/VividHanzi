import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import type { Role } from '../../auth/roles.ts'
import type { DictionaryChunk } from '../../../../src/features/dictionary/fullDictionary.ts'
import { createFakeSupabase, type FakeCall, type FakeSupabaseOptions } from '../../test/fakeSupabase.ts'
import { text } from '../../text.ts'
import { primaryButtons } from '../../test/primaryButtons.ts'
import { renderAdmin } from '../../test/renderAdmin.tsx'

const LOADED_AT = '2026-12-05T10:00:00.123456+00:00'
const SAVED_AT = '2026-12-05T10:05:00.654321+00:00'
const SUBMITTED_AT = '2026-12-05T10:05:01.111111+00:00'

type PublishedRow = { content_id: string; version: number; data: unknown; published_at: string }

const baseRow = {
  id: 'c1',
  kind: 'topic_set',
  slug: 'food',
  draft: { name: { vi: '' }, description: { vi: '' }, icon: '', itemIds: [], meanings: {} },
  status: 'draft',
  review_note: null,
  source: '',
  source_confirmed: false,
  author_id: 'me',
  updated_by: 'me',
  created_at: '2026-12-01T00:00:00.000001+00:00',
  updated_at: LOADED_AT,
}

type Row = Omit<typeof baseRow, 'review_note'> & { review_note: string | null }

function setup(
  path: string,
  {
    row = baseRow as Row,
    rpc = {},
    functions = {},
    role = 'teacher',
    published = [],
    loadChunk,
  }: { published?: PublishedRow[]; row?: Row; rpc?: FakeSupabaseOptions['rpc']; functions?: FakeSupabaseOptions['functions']; role?: Role; loadChunk?: () => Promise<DictionaryChunk> } = {},
) {
  const content = [row]
  const fake = createFakeSupabase({
    session: { userId: 'me', email: 'me@example.com' },
    role,
    functions,
    tables: { content, content_published: published, content_revisions: [] },
    rpc: {
      create_content: () => ({ data: baseRow }),
      save_content: (args) => ({
        data: { ...row, draft: (args as { p_draft: unknown }).p_draft, status: 'draft', updated_at: SAVED_AT },
      }),
      submit_content: () => ({ data: { ...row, status: 'in_review', updated_at: SUBMITTED_AT } }),
      ...rpc,
    },
  })
  renderAdmin(path, fake, { loadChunk })
  return { fake, content }
}

const rpcCalls = (calls: FakeCall[], name: string) => calls.filter((c) => c.type === 'rpc' && c.name === name)

async function addWord(user: ReturnType<typeof userEvent.setup>, hanzi: string) {
  const search = await screen.findByRole('searchbox', { name: 'Tìm từ' })
  await user.clear(search)
  await user.type(search, hanzi)
  const results = await screen.findByRole('list', { name: 'Kết quả tìm kiếm' })
  await user.click(await within(results).findByRole('button', { name: new RegExp(`^Thêm ${hanzi} `) }))
}

const itemList = () => screen.getByRole('list', { name: 'Danh sách từ' })
const itemOrder = () =>
  within(itemList())
    .getAllByRole('listitem')
    .map((li) => li.getAttribute('data-item-id'))

describe('NewTopicSetPage', () => {
  it('goes back to the list of its own kind', async () => {
    setup('/content/c1')
    const links = await screen.findAllByRole('link', { name: text.topicSet.back })
    for (const link of links) expect(link).toHaveAttribute('href', '/topic-sets')
  })

  it('creates a draft with a valid slug and opens it', async () => {
    const user = userEvent.setup()
    const { fake } = setup('/content/new?kind=topic_set')
    await user.type(await screen.findByLabelText('Slug'), 'food')
    await user.click(screen.getByRole('button', { name: 'Tạo bản nháp' }))
    await waitFor(() => expect(rpcCalls(fake.calls, 'create_content')).toHaveLength(1))
    expect(rpcCalls(fake.calls, 'create_content')[0]!.args).toMatchObject({ p_kind: 'topic_set', p_slug: 'food' })
    expect(await screen.findByLabelText('Tên (tiếng Việt)')).toBeInTheDocument()
  })

  it('rejects an invalid slug', async () => {
    const user = userEvent.setup()
    setup('/content/new?kind=topic_set')
    await user.type(await screen.findByLabelText('Slug'), 'Food')
    expect(screen.getByText('Slug chỉ gồm chữ thường, số và dấu gạch ngang')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Tạo bản nháp' })).toBeDisabled()
  })

  it('reports a duplicate slug, not a conflict', async () => {
    const user = userEvent.setup()
    setup('/content/new?kind=topic_set', {
      rpc: { create_content: () => ({ error: { code: '23505', message: 'duplicate key value' } }) },
    })
    await user.type(await screen.findByLabelText('Slug'), 'food')
    await user.click(screen.getByRole('button', { name: 'Tạo bản nháp' }))
    expect(await screen.findByText('Slug đã tồn tại')).toBeInTheDocument()
    expect(screen.queryByText(/người khác sửa/)).not.toBeInTheDocument()
  })
})

describe('TopicSetEditorPage', () => {
  it('puts the editor in the shared shell', async () => {
    setup('/content/c1', { row: { ...baseRow, draft: { ...baseRow.draft, name: { vi: 'Chào hỏi' } } } })
    const banner = await screen.findByRole('banner')
    expect(within(banner).getByRole('heading', { level: 1, name: 'Chào hỏi' })).toBeInTheDocument()
    expect(within(banner).getByRole('button', { name: 'Gửi duyệt' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Kiểm tra', selected: true })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Xem trước' })).toBeInTheDocument()
    await waitFor(() => expect(document.title).toBe('Chào hỏi · VividHanzi'))
  })

  it('shows errors only in the check tab', async () => {
    setup('/content/c1')
    await screen.findByLabelText('Tên (tiếng Việt)')
    expect(screen.getAllByText('Thiếu tên tiếng Việt')).toHaveLength(1)
  })

  it('shows a loading note, not missing-word errors, while the entries load', async () => {
    setup('/content/c1', { row: { ...baseRow, draft: { ...baseRow.draft, itemIds: ['word:龘'] as never[] } }, loadChunk: () => new Promise(() => {}) })
    expect(await screen.findByText(text.topicSet.loadingEntries)).toBeInTheDocument()
    expect(screen.queryByText(/Không có trong từ điển/)).not.toBeInTheDocument()
  })

  it('has one primary button', async () => {
    setup('/content/c1')
    await screen.findByLabelText('Tên (tiếng Việt)')
    expect(primaryButtons().map((b) => b.textContent)).toEqual(['Gửi duyệt'])
  })

  it('adds words, reorders them and saves with the loaded updated_at string', async () => {
    const user = userEvent.setup()
    const { fake } = setup('/content/c1')
    await addWord(user, '爸爸')
    await addWord(user, '谢谢')
    expect(itemOrder()).toEqual(['word:爸爸', 'word:谢谢'])

    await user.click(within(itemList()).getByRole('button', { name: 'Xuống 爸爸' }))
    expect(itemOrder()).toEqual(['word:谢谢', 'word:爸爸'])
    await user.click(within(itemList()).getByRole('button', { name: 'Lên 爸爸' }))
    await user.click(within(itemList()).getByRole('button', { name: 'Xuống 爸爸' }))
    expect(itemOrder()).toEqual(['word:谢谢', 'word:爸爸'])

    await user.type(within(itemList()).getByLabelText('Nghĩa tiếng Việt: 谢谢'), 'cảm ơn')
    await user.click(screen.getByRole('button', { name: 'Lưu nháp' }))
    await waitFor(() => expect(rpcCalls(fake.calls, 'save_content')).toHaveLength(1))
    const args = rpcCalls(fake.calls, 'save_content')[0]!.args as Record<string, unknown>
    expect(args.p_expected_updated_at).toBe(LOADED_AT)
    expect(args.p_id).toBe('c1')
    expect(args.p_draft).toMatchObject({
      itemIds: ['word:谢谢', 'word:爸爸'],
      meanings: { 'word:谢谢': { vi: 'cảm ơn' } },
    })

    // The next save uses the updated_at of the saved row, untouched
    await user.click(screen.getByRole('button', { name: 'Lưu nháp' }))
    await waitFor(() => expect(rpcCalls(fake.calls, 'save_content')).toHaveLength(2))
    expect((rpcCalls(fake.calls, 'save_content')[1]!.args as Record<string, unknown>).p_expected_updated_at).toBe(SAVED_AT)
  })

  it('fills a blank meaning with AI, the English ones from the dictionary, and keeps a typed one', async () => {
    const user = userEvent.setup()
    const { fake } = setup('/content/c1', {
      functions: {
        'ai-fill': (args) => ({ data: { items: (args as { items: { id: string }[] }).items.map((i) => ({ id: i.id, vi: 'AI dịch' })) } }),
      },
    })
    await addWord(user, '爸爸')
    await addWord(user, '谢谢')
    await user.type(within(itemList()).getByLabelText('Nghĩa tiếng Việt: 谢谢'), 'cảm ơn')
    await user.click(screen.getByRole('button', { name: 'AI hoàn thiện nội dung' }))
    // One Vietnamese meaning from the AI, both English ones from the dictionary
    expect(await screen.findByText('Đã điền 3/3 ô')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Lưu nháp' }))
    await waitFor(() => expect(rpcCalls(fake.calls, 'save_content')).toHaveLength(1))
    expect((rpcCalls(fake.calls, 'save_content')[0]!.args as { p_draft: unknown }).p_draft).toMatchObject({
      meanings: { 'word:爸爸': { vi: 'AI dịch', en: expect.any(String) }, 'word:谢谢': { vi: 'cảm ơn', en: expect.any(String) } },
    })
  })

  it('offers the word, not its single character, when both exist (我)', async () => {
    const user = userEvent.setup()
    setup('/content/c1')
    const search = await screen.findByRole('searchbox', { name: 'Tìm từ' })
    await user.type(search, '我')
    const results = await screen.findByRole('list', { name: 'Kết quả tìm kiếm' })
    const adds = await within(results).findAllByRole('button', { name: /^Thêm 我 / })
    expect(adds).toHaveLength(1)
    await user.click(adds[0]!)
    expect(itemOrder()).toEqual(['word:我'])
  })

  it('removes a word', async () => {
    const user = userEvent.setup()
    setup('/content/c1')
    await addWord(user, '爸爸')
    expect(within(itemList()).getByRole('button', { name: 'Bỏ 爸爸' })).toHaveAttribute('data-variant', 'danger-quiet')
    await user.click(within(itemList()).getByRole('button', { name: 'Bỏ 爸爸' }))
    expect(screen.queryByRole('list', { name: 'Danh sách từ' })).not.toBeInTheDocument()
  })

  it('blocks submitting until the content is valid and the source confirmed, then saves and submits', async () => {
    const user = userEvent.setup()
    const { fake } = setup('/content/c1')
    await addWord(user, '爸爸')
    expect(screen.getByText('Thiếu tên tiếng Việt')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Gửi duyệt' })).toBeDisabled()

    await user.type(screen.getByLabelText('Tên (tiếng Việt)'), 'Chào hỏi')
    await user.type(screen.getByLabelText('Mô tả (tiếng Việt)'), 'Lời chào')
    await user.type(screen.getByLabelText('Biểu tượng'), '👋')
    expect(screen.queryByText('Thiếu tên tiếng Việt')).not.toBeInTheDocument()
    await user.type(screen.getByLabelText('Nguồn'), 'Tự soạn')
    expect(screen.getByRole('button', { name: 'Gửi duyệt' })).toBeDisabled()
    await user.click(screen.getByRole('checkbox', { name: 'Tôi có quyền đăng nội dung này' }))
    expect(screen.getByRole('button', { name: 'Gửi duyệt' })).toBeEnabled()

    // Preview card
    await user.click(screen.getByRole('tab', { name: 'Xem trước' }))
    const preview = screen.getByRole('region', { name: 'Xem trước' })
    expect(within(preview).getByText('Chào hỏi')).toBeInTheDocument()
    expect(within(preview).getByText('1 từ')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Gửi duyệt' }))
    await waitFor(() => expect(rpcCalls(fake.calls, 'submit_content')).toHaveLength(1))
    const names = fake.calls.filter((c) => c.type === 'rpc').map((c) => c.name)
    expect(names.indexOf('save_content')).toBeLessThan(names.indexOf('submit_content'))
    const save = rpcCalls(fake.calls, 'save_content')[0]!.args as Record<string, unknown>
    expect(save).toMatchObject({ p_source: 'Tự soạn', p_source_confirmed: true })
    expect(save.p_draft).toMatchObject({ name: { vi: 'Chào hỏi' }, icon: '👋' })
    expect(rpcCalls(fake.calls, 'submit_content')[0]!.args).toEqual({ p_id: 'c1', p_expected_updated_at: SAVED_AT })
    expect(await screen.findByText('Chờ duyệt')).toBeInTheDocument()
  })

  it('reports a conflict and reloads, dropping unsaved changes', async () => {
    const user = userEvent.setup()
    const { fake } = setup('/content/c1', {
      row: { ...baseRow, draft: { ...baseRow.draft, name: { vi: 'Đồ ăn' } } },
      rpc: { save_content: () => ({ error: { code: 'PT409', message: 'conflict' } }) },
    })
    const name = await screen.findByLabelText('Tên (tiếng Việt)')
    expect(name).toHaveValue('Đồ ăn')
    await user.clear(name)
    await user.type(name, 'Món ăn')
    await user.click(screen.getByRole('button', { name: 'Lưu nháp' }))
    expect(await screen.findByText('Nội dung vừa được người khác sửa. Tải lại để tiếp tục.')).toBeInTheDocument()
    expect(rpcCalls(fake.calls, 'save_content')).toHaveLength(1)

    await user.click(screen.getByRole('button', { name: 'Tải lại' }))
    await waitFor(() => expect(screen.getByLabelText('Tên (tiếng Việt)')).toHaveValue('Đồ ăn'))
    expect(screen.queryByText('Nội dung vừa được người khác sửa. Tải lại để tiếp tục.')).not.toBeInTheDocument()
  })

  it('shows loading, not the unsaved changes, while reloading', async () => {
    const user = userEvent.setup()
    const { fake } = setup('/content/c1', {
      row: { ...baseRow, draft: { ...baseRow.draft, name: { vi: 'Đồ ăn' } } },
      rpc: { save_content: () => ({ error: { code: 'PT409', message: 'conflict' } }) },
    })
    const name = await screen.findByLabelText('Tên (tiếng Việt)')
    await user.clear(name)
    await user.type(name, 'Món ăn')
    await user.click(screen.getByRole('button', { name: 'Lưu nháp' }))
    await screen.findByText('Nội dung vừa được người khác sửa. Tải lại để tiếp tục.')

    // Hold the reload's read of the row until released
    let release = () => {}
    const gate = new Promise<void>((resolve) => (release = resolve))
    const from = fake.from.bind(fake)
    fake.from = ((table: string) => {
      const query = from(table)
      if (table !== 'content') return query
      return {
        select: () => ({
          eq: (column: string, value: unknown) => {
            const filtered = query.select('*').eq(column, value)
            return { maybeSingle: async () => (await gate, filtered.maybeSingle()) }
          },
        }),
      }
    }) as typeof fake.from

    await user.click(screen.getByRole('button', { name: 'Tải lại' }))
    expect(screen.getByRole('status', { name: '' })).toHaveTextContent('Đang tải…')
    expect(screen.queryByLabelText('Tên (tiếng Việt)')).not.toBeInTheDocument()
    release()
    expect(await screen.findByLabelText('Tên (tiếng Việt)')).toHaveValue('Đồ ăn')
  })

  it('keeps focus on the button that moved a word', async () => {
    const user = userEvent.setup()
    setup('/content/c1')
    await addWord(user, '爸爸')
    await addWord(user, '谢谢')
    await addWord(user, '妈妈')

    await user.click(within(itemList()).getByRole('button', { name: 'Xuống 爸爸' }))
    expect(itemOrder()).toEqual(['word:谢谢', 'word:爸爸', 'word:妈妈'])
    expect(within(itemList()).getByRole('button', { name: 'Xuống 爸爸' })).toHaveFocus()

    await user.click(within(itemList()).getByRole('button', { name: 'Lên 妈妈' }))
    expect(itemOrder()).toEqual(['word:谢谢', 'word:妈妈', 'word:爸爸'])
    expect(within(itemList()).getByRole('button', { name: 'Lên 妈妈' })).toHaveFocus()
  })

  it('shows the message of an invalid error', async () => {
    const user = userEvent.setup()
    setup('/content/c1', { rpc: { save_content: () => ({ error: { code: 'PT422', message: 'invalid_status' } }) } })
    await user.click(await screen.findByRole('button', { name: 'Lưu nháp' }))
    expect(
      await screen.findByText('Trạng thái hiện tại không cho phép thao tác này. Tải lại để xem trạng thái mới nhất.'),
    ).toBeInTheDocument()
  })

  it('shows the status and the reviewer note', async () => {
    setup('/content/c1', { row: { ...baseRow, status: 'changes_requested', review_note: 'Thêm nghĩa tiếng Việt' } })
    expect(await screen.findByText('Ghi chú của người duyệt: Thêm nghĩa tiếng Việt')).toBeInTheDocument()
    expect(screen.getByText('Cần sửa')).toBeInTheDocument()
  })

  it('links admins, and only admins, to the review page', async () => {
    setup('/content/c1', { role: 'admin' })
    expect(await screen.findByRole('link', { name: 'Duyệt' })).toHaveAttribute('href', '/content/c1/review')
  })

  it('has no review link for teachers', async () => {
    setup('/content/c1')
    await screen.findByLabelText('Tên (tiếng Việt)')
    expect(screen.queryByRole('link', { name: 'Duyệt' })).not.toBeInTheDocument()
  })

  it('says when the content does not exist', async () => {
    setup('/content/missing')
    expect(await screen.findByText('Không tìm thấy nội dung.')).toBeInTheDocument()
  })
})

describe('delete', () => {
  it('offers deleting a never-published draft of its author and returns to the list', async () => {
    const user = userEvent.setup()
    const { fake } = setup('/content/c1', { rpc: { delete_content: () => ({ data: null }) } })
    await screen.findByLabelText('Tên (tiếng Việt)')
    expect(primaryButtons().map((b) => b.textContent)).toEqual(['Gửi duyệt'])
    await user.click(screen.getByRole('button', { name: text.course.more }))
    await user.click(within(screen.getByRole('menu')).getByRole('menuitem', { name: text.deleteContent.menuItem }))
    await user.type(screen.getByLabelText(text.deleteContent.typeSlug(baseRow.slug)), baseRow.slug)
    await user.click(screen.getByRole('button', { name: text.deleteContent.confirm }))
    await waitFor(() => expect(rpcCalls(fake.calls, 'delete_content')).toHaveLength(1))
  })

  it('has no delete item once the content was published', async () => {
    setup('/content/c1', { published: [{ content_id: 'c1', version: 1, data: {}, published_at: baseRow.updated_at }] })
    await screen.findByLabelText('Tên (tiếng Việt)')
    expect(screen.queryByRole('button', { name: text.course.more })).not.toBeInTheDocument()
  })

  it('tells another teacher only the author can edit, and locks save and submit', async () => {
    setup('/content/c1', { row: { ...baseRow, author_id: 'someone-else' } })
    await screen.findByLabelText('Tên (tiếng Việt)')
    expect(screen.getByText(text.editor.authorOnly)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: text.topicSet.save })).toBeDisabled()
    expect(screen.getByRole('button', { name: text.topicSet.submit })).toBeDisabled()
  })

  it('has no delete item for another teacher', async () => {
    setup('/content/c1', { row: { ...baseRow, author_id: 'someone-else' } })
    await screen.findByLabelText('Tên (tiếng Việt)')
    expect(screen.queryByRole('button', { name: text.course.more })).not.toBeInTheDocument()
  })

  it("keeps showing the reviewer's note after a draft is saved", async () => {
    setup('/content/c1', { row: { ...baseRow, status: 'draft', review_note: 'Thêm nghĩa tiếng Việt' } })
    expect(await screen.findByText(text.topicSet.reviewNote('Thêm nghĩa tiếng Việt'))).toBeInTheDocument()
  })
})
