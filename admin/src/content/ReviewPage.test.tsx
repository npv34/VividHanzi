import { primaryButtons } from '../test/primaryButtons.ts'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import type { Role } from '../auth/roles.ts'
import { createFakeSupabase, type FakeCall, type FakeSupabaseOptions } from '../test/fakeSupabase.ts'
import { sendBackNote } from '../ai/contentReview.ts'
import { REVIEW_STORAGE_KEY } from '../ai/grammarReview.ts'
import { renderAdmin } from '../test/renderAdmin.tsx'
import { text } from '../text.ts'

const successToast = () => within(screen.getByRole('status', { name: text.toast.successRegion }))
const errorToast = () => within(screen.getByRole('alert', { name: text.toast.errorRegion }))

// Microseconds on purpose: they must reach the server untouched
const LOADED_AT = '2026-12-06T09:00:00.123456+00:00'
const NEWER_AT = '2026-12-06T09:01:00.654321+00:00'
const DONE_AT = '2026-12-06T09:02:00.111111+00:00'

const publishedData = {
  name: { vi: 'Gia đình' },
  description: { vi: 'Người trong nhà' },
  icon: '🏠',
  itemIds: ['word:爸爸'],
  meanings: { 'word:爸爸': { vi: 'bố' } },
}

const draftData = { ...publishedData, name: { vi: 'Gia đình và lời cảm ơn' }, itemIds: ['word:爸爸', 'word:谢谢'] }

const baseRow = {
  id: 'c1',
  kind: 'topic_set',
  slug: 'family',
  draft: draftData as unknown,
  status: 'in_review',
  review_note: null as string | null,
  source: 'Tự soạn',
  source_confirmed: true,
  author_id: 't1',
  updated_by: 't1',
  created_at: '2026-12-01T00:00:00.000001+00:00',
  updated_at: LOADED_AT,
}

type Row = typeof baseRow

const revisions = [
  { content_id: 'c1', version: 1, data: { ...publishedData, name: { vi: 'Nhà' } }, published_by: 'a1', published_at: '2026-12-02T08:00:00.5+00:00' },
  { content_id: 'c1', version: 2, data: publishedData, published_by: 'a1', published_at: '2026-12-03T08:00:00.5+00:00' },
]

function setup({
  role = 'admin',
  row = baseRow,
  published = true,
  rpc = {},
}: { role?: Role; row?: Row; published?: boolean; rpc?: FakeSupabaseOptions['rpc'] } = {}) {
  const content = [{ ...row }]
  const done = (patch: Partial<Row>) => () => ({ data: { ...content[0], ...patch, updated_at: DONE_AT } })
  const fake = createFakeSupabase({
    session: { userId: 'a1', email: 'admin@example.com' },
    role,
    tables: {
      content,
      content_published: published
        ? [{ content_id: 'c1', version: 2, data: publishedData, published_at: '2026-12-03T08:00:00.5+00:00' }]
        : [],
      content_revisions: published ? revisions : [],
    },
    rpc: {
      staff_names: () => ({ data: [{ id: 'a1', name: 'Cô Lan' }] }),
      publish_content: done({ status: 'published' }),
      request_changes: done({ status: 'changes_requested' }),
      unpublish_content: done({ status: 'archived' }),
      restore_revision: done({ status: 'draft' }),
      ...rpc,
    },
  })
  renderAdmin('/content/c1/review', fake)
  return { fake, content }
}

const rpcCalls = (calls: FakeCall[], name: string) => calls.filter((c) => c.type === 'rpc' && c.name === name)
const publishButton = () => screen.findByRole('button', { name: 'Xuất bản' })

describe('ReviewPage', () => {
  it('is for admins only', async () => {
    setup({ role: 'teacher' })
    expect(await screen.findByText('Tài khoản này không có quyền truy cập trang quản trị.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Xuất bản' })).not.toBeInTheDocument()
  })

  it('shows the published set next to the draft, and what changed', async () => {
    setup()
    const live = await screen.findByRole('region', { name: 'Đang xuất bản' })
    const draft = screen.getByRole('region', { name: 'Bản nháp' })
    expect(within(live).getByText('Gia đình')).toBeInTheDocument()
    expect(within(live).getByText('1 từ')).toBeInTheDocument()
    expect(within(draft).getByText('Gia đình và lời cảm ơn')).toBeInTheDocument()
    expect(within(draft).getByText('2 từ')).toBeInTheDocument()
    const changes = screen.getByRole('list', { name: 'Thay đổi' })
    expect(within(changes).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Tên (vi)', 'Thêm 1 từ'])
  })

  it('calls a never-published set new', async () => {
    setup({ published: false })
    const changes = await screen.findByRole('list', { name: 'Thay đổi' })
    expect(within(changes).getByText('Bộ mới')).toBeInTheDocument()
    expect(screen.getByText('Chưa xuất bản.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Gỡ xuất bản' })).not.toBeInTheDocument()
  })

  it('publishes with the updated_at string of the row on screen', async () => {
    const user = userEvent.setup()
    const { fake } = setup()
    const publish = await publishButton()
    await waitFor(() => expect(publish).toBeEnabled())
    await user.click(publish)
    await waitFor(() => expect(rpcCalls(fake.calls, 'publish_content')).toHaveLength(1))
    expect(rpcCalls(fake.calls, 'publish_content')[0]!.args).toEqual({ p_id: 'c1', p_expected_updated_at: LOADED_AT })
    expect(await successToast().findByText('Đã xuất bản.')).toBeInTheDocument()
  })

  it('reports a failed publish in an error toast', async () => {
    const user = userEvent.setup()
    setup({ rpc: { publish_content: () => ({ error: { code: 'XX000', message: 'boom' } }) } })
    const publish = await publishButton()
    await waitFor(() => expect(publish).toBeEnabled())
    await user.click(publish)
    expect(await errorToast().findByText(text.error)).toBeInTheDocument()
  })

  it('refuses to publish over a newer save, then reloads the latest draft', async () => {
    const user = userEvent.setup()
    const { fake, content } = setup({
      rpc: { publish_content: () => ({ error: { code: 'PT409', message: 'conflict' } }) },
    })
    const publish = await publishButton()
    await waitFor(() => expect(publish).toBeEnabled())
    // A teacher saves again while the admin is looking
    content[0] = { ...content[0]!, draft: { ...draftData, name: { vi: 'Bản mới nhất' } }, updated_at: NEWER_AT }
    await user.click(publish)
    expect(await screen.findByText('Bản nháp vừa thay đổi. Tải lại để xem bản mới nhất.')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Tải lại' }))
    const draft = await screen.findByRole('region', { name: 'Bản nháp' })
    expect(within(draft).getByText('Bản mới nhất')).toBeInTheDocument()
    expect(screen.queryByText('Bản nháp vừa thay đổi. Tải lại để xem bản mới nhất.')).not.toBeInTheDocument()

    await waitFor(() => expect(screen.getByRole('button', { name: 'Xuất bản' })).toBeEnabled())
    await user.click(screen.getByRole('button', { name: 'Xuất bản' }))
    await waitFor(() => expect(rpcCalls(fake.calls, 'publish_content')).toHaveLength(2))
    expect((rpcCalls(fake.calls, 'publish_content')[1]!.args as Record<string, unknown>).p_expected_updated_at).toBe(NEWER_AT)
  })

  it('blocks publishing a draft without a Vietnamese name', async () => {
    setup({ row: { ...baseRow, draft: { ...draftData, name: { vi: ' ', en: 'Family' } } } })
    const draft = await screen.findByRole('region', { name: 'Bản nháp' })
    expect(await within(draft).findByText('Thiếu tên tiếng Việt')).toBeInTheDocument()
    expect(await publishButton()).toBeDisabled()
  })

  describe('send-back note pre-fill', () => {
    const noteBox = async () => (await screen.findByLabelText('Ghi chú cho người soạn')) as HTMLTextAreaElement
    const store = (review: { updatedAt: string; ok: boolean; issues: string[] }) =>
      localStorage.setItem(REVIEW_STORAGE_KEY, JSON.stringify({ c1: review }))

    it('starts with the AI reasons when the stored review flagged this version', async () => {
      store({ updatedAt: LOADED_AT, ok: false, issues: ['Thiếu nghĩa', 'Sai chính tả'] })
      setup()
      expect((await noteBox()).value).toBe(sendBackNote(['Thiếu nghĩa', 'Sai chính tả']))
    })

    it.each([
      ['ok', { updatedAt: LOADED_AT, ok: true, issues: [] }],
      ['stale', { updatedAt: NEWER_AT, ok: false, issues: ['Cũ'] }],
      ['missing', null],
    ])('starts empty with a %s review', async (_name, review) => {
      if (review) store(review)
      setup()
      expect((await noteBox()).value).toBe('')
    })
  })

  it('asks for changes only with a note', async () => {
    const user = userEvent.setup()
    const { fake } = setup()
    const ask = await screen.findByRole('button', { name: 'Yêu cầu sửa' })
    expect(ask).toBeDisabled()
    await user.type(screen.getByLabelText('Ghi chú cho người soạn'), '   ')
    expect(ask).toBeDisabled()
    await user.type(screen.getByLabelText('Ghi chú cho người soạn'), 'Thêm nghĩa tiếng Việt cho 谢谢')
    await user.click(ask)
    await waitFor(() => expect(rpcCalls(fake.calls, 'request_changes')).toHaveLength(1))
    expect(rpcCalls(fake.calls, 'request_changes')[0]!.args).toEqual({
      p_id: 'c1',
      p_note: 'Thêm nghĩa tiếng Việt cho 谢谢',
    })
    expect(await successToast().findByText('Đã gửi yêu cầu sửa.')).toBeInTheDocument()
  })

  it('has one primary button; unpublish is quiet until confirmed', async () => {
    const user = userEvent.setup()
    setup()
    await publishButton()
    expect(primaryButtons()).toHaveLength(1)
    const unpublish = screen.getByRole('button', { name: 'Gỡ xuất bản' })
    expect(unpublish).toHaveAttribute('data-variant', 'danger-quiet')
    await user.click(unpublish)
    expect(screen.getByRole('button', { name: 'Xác nhận gỡ' })).toHaveAttribute('data-variant', 'danger')
  })

  it('unpublishes after a second click', async () => {
    const user = userEvent.setup()
    const { fake } = setup()
    await user.click(await screen.findByRole('button', { name: 'Gỡ xuất bản' }))
    expect(rpcCalls(fake.calls, 'unpublish_content')).toHaveLength(0)
    await user.click(screen.getByRole('button', { name: 'Xác nhận gỡ' }))
    await waitFor(() => expect(rpcCalls(fake.calls, 'unpublish_content')).toHaveLength(1))
    expect(rpcCalls(fake.calls, 'unpublish_content')[0]!.args).toEqual({ p_id: 'c1' })
    expect(await screen.findByText('Đã gỡ xuất bản.')).toBeInTheDocument()
  })

  it('lists the published versions and restores one into the draft', async () => {
    const user = userEvent.setup()
    const { fake } = setup()
    const history = await screen.findByRole('table', { name: 'Lịch sử' })
    const rows = within(history).getAllByRole('row').slice(1)
    expect(rows.map((r) => within(r).getAllByRole('cell')[0]!.textContent)).toEqual(['2', '1'])
    expect(within(rows[1]!).getByText('Cô Lan')).toBeInTheDocument()

    await user.click(within(rows[1]!).getByRole('button', { name: 'Khôi phục phiên bản 1' }))
    expect(rpcCalls(fake.calls, 'restore_revision')).toHaveLength(0)
    expect(screen.getByText('Bản nháp hiện tại sẽ bị thay thế.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Xác nhận khôi phục' }))
    await waitFor(() => expect(rpcCalls(fake.calls, 'restore_revision')).toHaveLength(1))
    expect(rpcCalls(fake.calls, 'restore_revision')[0]!.args).toEqual({
      p_id: 'c1',
      p_version: 1,
      p_expected_updated_at: LOADED_AT,
    })
    expect(await screen.findByText('Đã khôi phục phiên bản 1 vào bản nháp.')).toBeInTheDocument()
  })

  it('cancels a restore without calling the server', async () => {
    const user = userEvent.setup()
    const { fake } = setup()
    await user.click(await screen.findByRole('button', { name: 'Khôi phục phiên bản 1' }))
    await user.click(screen.getByRole('button', { name: 'Huỷ' }))
    expect(screen.queryByRole('button', { name: 'Xác nhận khôi phục' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Khôi phục phiên bản 1' })).toBeInTheDocument()
    expect(rpcCalls(fake.calls, 'restore_revision')).toHaveLength(0)
  })

  it('says when the content does not exist', async () => {
    renderAdmin(
      '/content/missing/review',
      createFakeSupabase({
        session: { userId: 'a1', email: 'admin@example.com' },
        role: 'admin',
        tables: { content: [], content_published: [], content_revisions: [] },
      }),
    )
    expect(await screen.findByText('Không tìm thấy nội dung.')).toBeInTheDocument()
  })
})

const grammarPublished = {
  word: '了',
  pinyin: 'le',
  alsoShownOn: [],
  title: { vi: 'Trợ từ 了' },
  pattern: 'Động từ + 了',
  explanation: { vi: 'Hành động đã hoàn thành.' },
  examples: [{ tatoebaId: 42, zh: '我吃了。', author: 'tom', translation: { vi: 'Tôi ăn rồi.', en: 'I ate.' } }],
  reference: null,
}

const grammarDraft = {
  ...grammarPublished,
  title: { vi: 'Trợ từ 了 sau động từ' },
  examples: [...grammarPublished.examples, { zh: '他来了。', translation: { vi: 'Anh ấy đến rồi.' } }],
}

function setupGrammar(draft: unknown = grammarDraft) {
  const fake = createFakeSupabase({
    session: { userId: 'a1', email: 'admin@example.com' },
    role: 'admin',
    tables: {
      content: [{ ...baseRow, id: 'g1', kind: 'grammar', slug: 'le', draft }],
      content_published: [{ content_id: 'g1', version: 1, data: grammarPublished, published_at: '2026-12-03T08:00:00.5+00:00' }],
      content_revisions: [],
    },
    rpc: {
      staff_names: () => ({ data: [] }),
      publish_content: () => ({ data: { ...baseRow, id: 'g1', kind: 'grammar', status: 'published', updated_at: DONE_AT } }),
    },
  })
  renderAdmin('/content/g1/review', fake)
  return { fake }
}

describe('ReviewPage for a grammar note', () => {
  it('previews the published note next to the draft, and what changed', async () => {
    setupGrammar()
    const live = await screen.findByRole('region', { name: 'Đang xuất bản' })
    const draft = screen.getByRole('region', { name: 'Bản nháp' })
    expect(within(live).getByText('Trợ từ 了')).toBeInTheDocument()
    expect(within(live).getByText('Động từ + 了')).toBeInTheDocument()
    expect(within(live).getByText('Tatoeba #42 · tom')).toBeInTheDocument()
    expect(within(draft).getByText('Trợ từ 了 sau động từ')).toBeInTheDocument()
    expect(within(draft).getByText('他来了。')).toBeInTheDocument()
    expect(within(draft).getByText('Tự viết')).toBeInTheDocument()
    const changes = screen.getByRole('list', { name: 'Thay đổi' })
    expect(within(changes).getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      'Tiêu đề (vi)',
      'Thêm 1 ví dụ',
    ])
  })

  it('publishes a valid note', async () => {
    const user = userEvent.setup()
    const { fake } = setupGrammar()
    const publish = await publishButton()
    await waitFor(() => expect(publish).toBeEnabled())
    await user.click(publish)
    await waitFor(() => expect(rpcCalls(fake.calls, 'publish_content')).toHaveLength(1))
    expect(rpcCalls(fake.calls, 'publish_content')[0]!.args).toEqual({ p_id: 'g1', p_expected_updated_at: LOADED_AT })
  })

  it('blocks publishing a note without a Vietnamese title', async () => {
    setupGrammar({ ...grammarDraft, title: { vi: ' ', en: 'The particle 了' } })
    const draft = await screen.findByRole('region', { name: 'Bản nháp' })
    expect(await within(draft).findByText('Thiếu tiêu đề tiếng Việt')).toBeInTheDocument()
    expect(await publishButton()).toBeDisabled()
  })
})

const sentenceOf = (text: string, pinyin: string, vi: string) => ({
  words: [{ text, pinyin, meaning: { vi: 'học' } }, { text: '。' }],
  translation: { vi },
})

const readingPublished = {
  title: sentenceOf('学习', 'xué xí', 'Học tập'),
  level: 1,
  tags: [],
  paragraphs: [{ sentences: [sentenceOf('学习', 'xué xí', 'Học đi.')] }],
  questions: [],
  vocabulary: [],
}

function setupReading(draft: unknown) {
  const fake = createFakeSupabase({
    session: { userId: 'a1', email: 'admin@example.com' },
    role: 'admin',
    tables: {
      content: [{ ...baseRow, id: 'r1', kind: 'reading', slug: 'story', draft }],
      content_published: [{ content_id: 'r1', version: 1, data: readingPublished, published_at: '2026-12-03T08:00:00.5+00:00' }],
      content_revisions: [],
    },
    rpc: { staff_names: () => ({ data: [] }) },
  })
  renderAdmin('/content/r1/review', fake)
}

describe('ReviewPage for a reading', () => {
  const draft = { ...readingPublished, paragraphs: [{ sentences: [sentenceOf('学习', 'xué xí', 'Học nào.')] }] }

  it('previews the reading with only the admin providers, and what changed', async () => {
    const user = userEvent.setup()
    setupReading(draft)
    const preview = await screen.findByRole('region', { name: 'Bản nháp' })
    expect((await within(preview).findAllByRole('button', { name: /学习/ })).length).toBeGreaterThan(0)
    await user.click(within(preview).getAllByRole('button', { name: /学习/ })[1]!)
    expect(within(preview).getAllByText('Học nào.').length).toBeGreaterThan(0)
    expect(within(preview).queryByRole('link', { name: 'Open in the dictionary' })).not.toBeInTheDocument()
    const changes = screen.getByRole('list', { name: 'Thay đổi' })
    expect(within(changes).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Sửa 1 câu'])
  })

  it('blocks publishing a reading with a sentence missing its Vietnamese', async () => {
    setupReading({ ...draft, paragraphs: [{ sentences: [sentenceOf('学习', 'xué xí', ' ')] }] })
    expect(await screen.findByText('Đoạn 1 câu 1 thiếu bản dịch tiếng Việt')).toBeInTheDocument()
    expect(await publishButton()).toBeDisabled()
  })
})
