import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { Role } from '../../auth/roles.ts'
import { createFakeSupabase, type FakeCall, type FakeSupabaseOptions } from '../../test/fakeSupabase.ts'
import { text } from '../../text.ts'
import { primaryButtons } from '../../test/primaryButtons.ts'
import { renderAdmin } from '../../test/renderAdmin.tsx'

const LOADED_AT = '2026-12-05T10:00:00.123456+00:00'
const SAVED_AT = '2026-12-05T10:05:00.654321+00:00'
const SUBMITTED_AT = '2026-12-05T10:05:01.111111+00:00'

const emptyDraft = {
  word: '',
  pinyin: '',
  alsoShownOn: [],
  title: { vi: '' },
  pattern: '',
  explanation: { vi: '' },
  examples: [],
  reference: null,
}

type PublishedRow = { content_id: string; version: number; data: unknown; published_at: string }

const baseRow = {
  id: 'g1',
  kind: 'grammar',
  slug: 'ba-disposal',
  draft: emptyDraft as Record<string, unknown>,
  status: 'draft',
  review_note: null as string | null,
  source: '',
  source_confirmed: false,
  author_id: 'me',
  updated_by: 'me',
  created_at: '2026-12-01T00:00:00.000001+00:00',
  updated_at: LOADED_AT,
}

type Row = typeof baseRow

const exampleSet = {
  source: 'Tatoeba',
  license: 'CC BY 2.0 FR',
  exportDate: '2026-09-26',
  sentences: [
    { tatoebaId: 101, zh: '我的书。', author: 'tom', en: 'My book.', translationTatoebaId: 102, words: [] },
    { tatoebaId: 103, zh: '你好。', author: 'ann', en: 'Hello.', translationTatoebaId: 104, words: [] },
  ],
}
const emptySet = { ...exampleSet, sentences: [] }

const fetchFn = vi.fn(async (input: RequestInfo | URL) =>
  Response.json(String(input).endsWith('examples/hsk1.json') ? exampleSet : emptySet),
) as unknown as typeof fetch

function setup(
  path: string,
  {
    row = baseRow,
    rpc = {},
    role = 'teacher',
    fetch = fetchFn,
    published = [],
  }: { published?: PublishedRow[]; row?: Row; rpc?: FakeSupabaseOptions['rpc']; role?: Role; fetch?: typeof fetchFn } = {},
) {
  const fake = createFakeSupabase({
    session: { userId: 'me', email: 'me@example.com' },
    role,
    tables: { content: [row], content_published: published, content_revisions: [] },
    rpc: {
      create_content: () => ({ data: baseRow }),
      save_content: (args) => ({
        data: { ...row, draft: (args as { p_draft: unknown }).p_draft, status: 'draft', updated_at: SAVED_AT },
      }),
      submit_content: () => ({ data: { ...row, status: 'in_review', updated_at: SUBMITTED_AT } }),
      ...rpc,
    },
  })
  renderAdmin(path, fake, { fetchFn: fetch })
  return { fake }
}

const rpcCalls = (calls: FakeCall[], name: string) => calls.filter((c) => c.type === 'rpc' && c.name === name)
const saveArgs = (fake: { calls: FakeCall[] }, index = 0) =>
  rpcCalls(fake.calls, 'save_content')[index]!.args as Record<string, unknown>

const exampleList = () => screen.getByRole('list', { name: 'Ví dụ' })
const exampleItems = () => within(exampleList()).getAllByRole('listitem')

/** Every field but the examples, filled so that only the examples decide what blocks submitting. */
async function fillNote(user: ReturnType<typeof userEvent.setup>) {
  await user.type(await screen.findByLabelText('Từ'), '的')
  await user.type(screen.getByLabelText('Pinyin (không dấu, vd. "de", "sui ran")'), 'de')
  await user.type(screen.getByLabelText('Tiêu đề (tiếng Việt)'), 'Trợ từ 的')
  await user.type(screen.getByLabelText('Mẫu câu (các phần cách nhau bằng " + ")'), 'A + 的 + B')
  await user.type(screen.getByLabelText('Giải thích (tiếng Việt)'), 'Chỉ sở hữu')
  await user.type(screen.getByLabelText('Nguồn'), 'Tự soạn')
  await user.click(screen.getByRole('checkbox', { name: 'Tôi có quyền đăng nội dung này' }))
}

async function addTatoeba(user: ReturnType<typeof userEvent.setup>, zh: string) {
  const box = screen.getByRole('region', { name: 'Thêm ví dụ Tatoeba' })
  await user.click(await within(box).findByRole('button', { name: `Thêm ${zh}` }))
}

describe('NewGrammarPage', () => {
  it('goes back to the list of its own kind', async () => {
    setup('/content/g1')
    const links = await screen.findAllByRole('link', { name: text.topicSet.back })
    for (const link of links) expect(link).toHaveAttribute('href', '/grammar')
  })

  it('creates a grammar draft with a slug and opens it', async () => {
    const user = userEvent.setup()
    const { fake } = setup('/content/new?kind=grammar')
    await user.type(await screen.findByLabelText('Slug'), 'ba-disposal')
    await user.click(screen.getByRole('button', { name: 'Tạo bản nháp' }))
    await waitFor(() => expect(rpcCalls(fake.calls, 'create_content')).toHaveLength(1))
    expect(rpcCalls(fake.calls, 'create_content')[0]!.args).toMatchObject({ p_kind: 'grammar', p_slug: 'ba-disposal' })
    expect(await screen.findByLabelText('Từ')).toBeInTheDocument()
  })

  it('titles the draft after the grammar point a course link names', async () => {
    const user = userEvent.setup()
    const { fake } = setup(`/content/new?kind=grammar&title=${encodeURIComponent('Câu hỏi 吗')}`)
    await user.type(await screen.findByLabelText('Slug'), 'ma-question')
    await user.click(screen.getByRole('button', { name: 'Tạo bản nháp' }))
    await waitFor(() => expect(rpcCalls(fake.calls, 'create_content')).toHaveLength(1))
    expect(rpcCalls(fake.calls, 'create_content')[0]!.args).toMatchObject({ p_draft: { title: { vi: 'Câu hỏi 吗' } } })
  })

  it('reports a duplicate slug', async () => {
    const user = userEvent.setup()
    setup('/content/new?kind=grammar', {
      rpc: { create_content: () => ({ error: { code: '23505', message: 'duplicate key value' } }) },
    })
    await user.type(await screen.findByLabelText('Slug'), 'ba-disposal')
    await user.click(screen.getByRole('button', { name: 'Tạo bản nháp' }))
    expect(await screen.findByText('Slug đã tồn tại')).toBeInTheDocument()
  })
})

describe('GrammarEditorPage', () => {
  it('puts the editor in the shared shell', async () => {
    setup('/content/g1', { row: { ...baseRow, draft: { ...emptyDraft, title: { vi: 'Câu chữ 把' } } } })
    const banner = await screen.findByRole('banner')
    expect(within(banner).getByRole('heading', { level: 1, name: 'Câu chữ 把' })).toBeInTheDocument()
    expect(within(banner).getByRole('button', { name: 'Gửi duyệt' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Kiểm tra', selected: true })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Xem trước' })).toBeInTheDocument()
    await waitFor(() => expect(document.title).toBe('Câu chữ 把 · VividHanzi'))
  })

  it('shows errors only in the check tab', async () => {
    setup('/content/g1')
    await screen.findByLabelText('Từ')
    expect(screen.getAllByText('Thiếu từ')).toHaveLength(1)
  })

  it('has one primary button', async () => {
    const example = { zh: '我把书。', translation: { vi: 'Tôi.' } }
    setup('/content/g1', { row: { ...baseRow, draft: { ...emptyDraft, examples: [example] } } })
    await screen.findByLabelText('Từ')
    expect(primaryButtons().map((b) => b.textContent)).toEqual(['Gửi duyệt'])
  })

  it('does not open a malformed draft as an empty note', async () => {
    setup('/content/g1', { row: { ...baseRow, draft: { word: 5 } } })
    expect(await screen.findByText('Bản nháp không đọc được. Liên hệ quản trị để kiểm tra dữ liệu.')).toBeInTheDocument()
    expect(screen.queryByLabelText('Từ')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Lưu nháp' })).not.toBeInTheDocument()
  })

  it('lists the Tatoeba sentences of the levels that loaded and retries the others', async () => {
    const user = userEvent.setup()
    let hsk2Fails = true
    const fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.endsWith('examples/hsk2.json') && hsk2Fails) return new Response('no', { status: 503 })
      return Response.json(url.endsWith('examples/hsk1.json') ? exampleSet : emptySet)
    }) as unknown as typeof fetchFn
    setup('/content/g1', { fetch })
    await user.type(await screen.findByLabelText('Từ'), '的')
    const box = screen.getByRole('region', { name: 'Thêm ví dụ Tatoeba' })
    expect(await within(box).findByText('我的书。')).toBeInTheDocument()
    expect(within(box).getByRole('alert')).toHaveTextContent('Chưa tải được câu ví dụ HSK 2.')

    hsk2Fails = false
    await user.click(within(box).getByRole('button', { name: 'Thử lại' }))
    expect(await within(box).findByText('我的书。')).toBeInTheDocument()
    expect(within(box).queryByRole('alert')).not.toBeInTheDocument()
  })

  it('offers a retry when no Tatoeba sentences load', async () => {
    const user = userEvent.setup()
    let fails = true
    const fetch = vi.fn(async (input: RequestInfo | URL) =>
      fails ? new Response('no', { status: 503 }) : Response.json(String(input).endsWith('examples/hsk1.json') ? exampleSet : emptySet),
    ) as unknown as typeof fetchFn
    setup('/content/g1', { fetch })
    await user.type(await screen.findByLabelText('Từ'), '的')
    const box = screen.getByRole('region', { name: 'Thêm ví dụ Tatoeba' })
    expect(await within(box).findByRole('alert')).toHaveTextContent('Không tải được câu ví dụ Tatoeba.')

    fails = false
    await user.click(within(box).getByRole('button', { name: 'Thử lại' }))
    expect(await within(box).findByText('我的书。')).toBeInTheDocument()
    expect(within(box).queryByRole('alert')).not.toBeInTheDocument()
  })

  it('lists Tatoeba sentences with the word and adds one with its attribution', async () => {
    const user = userEvent.setup()
    const { fake } = setup('/content/g1')
    await user.type(await screen.findByLabelText('Từ'), '的')
    const box = screen.getByRole('region', { name: 'Thêm ví dụ Tatoeba' })
    expect(await within(box).findByText('我的书。')).toBeInTheDocument()
    expect(within(box).queryByText('你好。')).not.toBeInTheDocument()

    await addTatoeba(user, '我的书。')
    expect(within(box).getByText('Đã có')).toBeInTheDocument()
    const [item] = exampleItems()
    expect(within(item!).getByText('Tatoeba #101 · tom')).toBeInTheDocument()
    expect(within(item!).getByText('My book.')).toBeInTheDocument()
    await user.type(within(item!).getByLabelText('Bản dịch tiếng Việt'), 'Sách của tôi.')

    await user.click(screen.getByRole('button', { name: 'Lưu nháp' }))
    await waitFor(() => expect(rpcCalls(fake.calls, 'save_content')).toHaveLength(1))
    const args = saveArgs(fake)
    expect(args.p_expected_updated_at).toBe(LOADED_AT)
    expect(args.p_draft).toMatchObject({
      word: '的',
      reference: null,
      examples: [{ tatoebaId: 101, zh: '我的书。', author: 'tom', translation: { vi: 'Sách của tôi.', en: 'My book.' } }],
    })

    // The next save uses the updated_at of the saved row, untouched
    await user.click(screen.getByRole('button', { name: 'Lưu nháp' }))
    await waitFor(() => expect(rpcCalls(fake.calls, 'save_content')).toHaveLength(2))
    expect(saveArgs(fake, 1).p_expected_updated_at).toBe(SAVED_AT)
  })

  it('blocks submitting while a written example has no Vietnamese translation', async () => {
    const user = userEvent.setup()
    setup('/content/g1')
    await fillNote(user)
    await user.click(screen.getByRole('button', { name: 'Thêm ví dụ tự viết' }))
    const [item] = exampleItems()
    await user.type(within(item!).getByLabelText('Câu tiếng Trung'), '他的猫。')
    expect(screen.getByText('Ví dụ 1 thiếu bản dịch tiếng Việt')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Gửi duyệt' })).toBeDisabled()

    await user.type(within(item!).getByLabelText('Bản dịch tiếng Việt'), 'Con mèo của anh ấy.')
    expect(screen.queryByText('Ví dụ 1 thiếu bản dịch tiếng Việt')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Gửi duyệt' })).toBeEnabled()
  })

  it('only warns about a Tatoeba example without a Vietnamese translation, and submits it', async () => {
    const user = userEvent.setup()
    const { fake } = setup('/content/g1')
    await fillNote(user)
    await addTatoeba(user, '我的书。')
    expect(screen.getByText('1 ví dụ Tatoeba chưa có bản dịch tiếng Việt')).toBeInTheDocument()
    expect(screen.queryByText('Lỗi')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Gửi duyệt' })).toBeEnabled()

    await user.click(screen.getByRole('button', { name: 'Gửi duyệt' }))
    await waitFor(() => expect(rpcCalls(fake.calls, 'submit_content')).toHaveLength(1))
    const draft = saveArgs(fake).p_draft as { examples: unknown[] }
    expect(draft.examples).toEqual([{ tatoebaId: 101, zh: '我的书。', author: 'tom', translation: { vi: '', en: 'My book.' } }])
    expect(rpcCalls(fake.calls, 'submit_content')[0]!.args).toEqual({ p_id: 'g1', p_expected_updated_at: SAVED_AT })
    expect(await screen.findByText('Chờ duyệt')).toBeInTheDocument()
  })

  it('blocks submitting without the source or its confirmation', async () => {
    const user = userEvent.setup()
    setup('/content/g1')
    await fillNote(user)
    await addTatoeba(user, '我的书。')
    expect(screen.getByRole('button', { name: 'Gửi duyệt' })).toBeEnabled()
    await user.click(screen.getByRole('checkbox', { name: 'Tôi có quyền đăng nội dung này' }))
    expect(screen.getByRole('button', { name: 'Gửi duyệt' })).toBeDisabled()
    await user.click(screen.getByRole('checkbox', { name: 'Tôi có quyền đăng nội dung này' }))
    await user.clear(screen.getByLabelText('Nguồn'))
    expect(screen.getByRole('button', { name: 'Gửi duyệt' })).toBeDisabled()
  })

  it('needs both the reference title and URL', async () => {
    const user = userEvent.setup()
    const { fake } = setup('/content/g1')
    await fillNote(user)
    await addTatoeba(user, '我的书。')
    await user.type(screen.getByLabelText('Liên kết tham khảo — tiêu đề'), 'Chinese Grammar Wiki')
    expect(screen.getByText('Liên kết tham khảo cần cả tiêu đề và URL')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Gửi duyệt' })).toBeDisabled()

    await user.type(screen.getByLabelText('Liên kết tham khảo — URL'), 'example.com/de')
    expect(screen.queryByText('Liên kết tham khảo cần cả tiêu đề và URL')).not.toBeInTheDocument()
    expect(screen.getByText('URL tham khảo phải bắt đầu bằng http:// hoặc https://')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Gửi duyệt' })).toBeDisabled()

    await user.clear(screen.getByLabelText('Liên kết tham khảo — URL'))
    await user.type(screen.getByLabelText('Liên kết tham khảo — URL'), 'https://example.com/de')
    expect(screen.queryByText('URL tham khảo phải bắt đầu bằng http:// hoặc https://')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Gửi duyệt' })).toBeEnabled()

    await user.click(screen.getByRole('button', { name: 'Lưu nháp' }))
    await waitFor(() => expect(rpcCalls(fake.calls, 'save_content')).toHaveLength(1))
    expect(saveArgs(fake).p_draft).toMatchObject({
      reference: { title: 'Chinese Grammar Wiki', url: 'https://example.com/de' },
    })
  })

  it('saves the related words as a list', async () => {
    const user = userEvent.setup()
    const { fake } = setup('/content/g1')
    await user.type(await screen.findByLabelText('Từ liên quan (cách nhau bằng dấu phẩy)'), '的话, 是…的,')
    await user.click(screen.getByRole('button', { name: 'Lưu nháp' }))
    await waitFor(() => expect(rpcCalls(fake.calls, 'save_content')).toHaveLength(1))
    expect(saveArgs(fake).p_draft).toMatchObject({ alsoShownOn: ['的话', '是…的'] })
  })

  it('moves and removes examples, keeping what was typed in each', async () => {
    const user = userEvent.setup()
    const { fake } = setup('/content/g1')
    await user.type(await screen.findByLabelText('Từ'), '的')
    await addTatoeba(user, '我的书。')
    await user.click(screen.getByRole('button', { name: 'Thêm ví dụ tự viết' }))
    await user.type(within(exampleItems()[1]!).getByLabelText('Câu tiếng Trung'), '他的猫。')
    await user.type(within(exampleItems()[1]!).getByLabelText('Bản dịch tiếng Anh'), 'His cat.')

    await user.click(within(exampleList()).getByRole('button', { name: 'Lên Ví dụ 2' }))
    expect(within(exampleItems()[0]!).getByLabelText('Câu tiếng Trung')).toHaveValue('他的猫。')
    expect(within(exampleItems()[1]!).getByText('Tatoeba #101 · tom')).toBeInTheDocument()
    await user.click(within(exampleList()).getByRole('button', { name: 'Bỏ Ví dụ 2' }))
    expect(exampleItems()).toHaveLength(1)
    expect(within(exampleItems()[0]!).getByLabelText('Bản dịch tiếng Anh')).toHaveValue('His cat.')

    await user.click(screen.getByRole('button', { name: 'Lưu nháp' }))
    await waitFor(() => expect(rpcCalls(fake.calls, 'save_content')).toHaveLength(1))
    expect((saveArgs(fake).p_draft as { examples: unknown[] }).examples).toEqual([
      { zh: '他的猫。', translation: { vi: '', en: 'His cat.' } },
    ])
  })

  it('reports a conflict and reloads, dropping unsaved changes', async () => {
    const user = userEvent.setup()
    const { fake } = setup('/content/g1', {
      row: { ...baseRow, draft: { ...emptyDraft, word: '把' } },
      rpc: { save_content: () => ({ error: { code: 'PT409', message: 'conflict' } }) },
    })
    const word = await screen.findByLabelText('Từ')
    expect(word).toHaveValue('把')
    await user.clear(word)
    await user.type(word, '被')
    await user.click(screen.getByRole('button', { name: 'Lưu nháp' }))
    expect(await screen.findByText('Nội dung vừa được người khác sửa. Tải lại để tiếp tục.')).toBeInTheDocument()
    expect(saveArgs(fake).p_expected_updated_at).toBe(LOADED_AT)

    await user.click(screen.getByRole('button', { name: 'Tải lại' }))
    await waitFor(() => expect(screen.getByLabelText('Từ')).toHaveValue('把'))
    expect(screen.queryByText('Nội dung vừa được người khác sửa. Tải lại để tiếp tục.')).not.toBeInTheDocument()
  })

  it('shows the status and the reviewer note', async () => {
    setup('/content/g1', { row: { ...baseRow, status: 'changes_requested', review_note: 'Thêm ví dụ' } })
    expect(await screen.findByText('Ghi chú của người duyệt: Thêm ví dụ')).toBeInTheDocument()
    expect(screen.getByText('Cần sửa')).toBeInTheDocument()
  })

  it('links admins, and only admins, to the review page', async () => {
    setup('/content/g1', { role: 'admin' })
    expect(await screen.findByRole('link', { name: 'Duyệt' })).toHaveAttribute('href', '/content/g1/review')
  })

  it('has no review link for teachers', async () => {
    setup('/content/g1')
    await screen.findByLabelText('Từ')
    expect(screen.queryByRole('link', { name: 'Duyệt' })).not.toBeInTheDocument()
  })

  it('shows the preview of the draft', async () => {
    const user = userEvent.setup()
    setup('/content/g1')
    await user.type(await screen.findByLabelText('Tiêu đề (tiếng Việt)'), 'Trợ từ 的')
    await user.click(screen.getByRole('tab', { name: 'Xem trước' }))
    const preview = screen.getByRole('region', { name: 'Xem trước' })
    expect(within(preview).getByText('Trợ từ 的')).toBeInTheDocument()
  })

  it('keeps a half-filled reference link through a save and a reload', async () => {
    const user = userEvent.setup()
    const { fake } = setup('/content/g1')
    await user.type(await screen.findByLabelText('Liên kết tham khảo — tiêu đề'), 'Chinese Grammar Wiki')
    await user.click(screen.getByRole('button', { name: 'Lưu nháp' }))
    await waitFor(() => expect(rpcCalls(fake.calls, 'save_content')).toHaveLength(1))
    expect((saveArgs(fake).p_draft as { reference: unknown }).reference).toEqual({ title: 'Chinese Grammar Wiki', url: '' })
  })

  it('opens a saved half-filled reference link with its text and the error', async () => {
    setup('/content/g1', { row: { ...baseRow, draft: { ...emptyDraft, reference: { title: 'Chinese Grammar Wiki', url: '' } } } })
    expect(await screen.findByLabelText('Liên kết tham khảo — tiêu đề')).toHaveValue('Chinese Grammar Wiki')
    expect(screen.getByLabelText('Liên kết tham khảo — URL')).toHaveValue('')
    expect(screen.getByText('Liên kết tham khảo cần cả tiêu đề và URL')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Gửi duyệt' })).toBeDisabled()
  })
})


describe('GrammarEditorPage AI fill', () => {
  it('fills the blank Vietnamese title and explanation from the AI and saves them', async () => {
    const user = userEvent.setup()
    const { fake } = setup('/content/g1', {
      row: {
        ...baseRow,
        draft: { ...emptyDraft, word: '把', title: { vi: '', en: 'The 把 construction' }, explanation: { vi: '', en: 'Moves the object before the verb.' } },
      },
    })
    const sent: { id: string; en?: string }[] = []
    fake.functions.invoke = (async (name: string, o: { body: { kind: string; items: { id: string; en?: string }[] } }) => {
      expect(name).toBe('ai-fill')
      expect(o.body.kind).toBe('grammar')
      sent.push(...o.body.items)
      return { data: { items: o.body.items.map((i) => ({ id: i.id, vi: i.id === 'title' ? 'Cấu trúc 把' : 'Đưa tân ngữ lên trước động từ.' })) }, error: null }
    }) as typeof fake.functions.invoke

    await user.click(await screen.findByRole('button', { name: 'AI hoàn thiện nội dung' }))
    expect(await screen.findByText('Đã điền 2/2 ô')).toBeInTheDocument()
    expect(sent).toEqual([
      { id: 'title', zh: '把', en: 'The 把 construction' },
      { id: 'explanation', zh: '把', en: 'Moves the object before the verb.' },
    ])
    expect(screen.getByLabelText('Tiêu đề (tiếng Việt)')).toHaveValue('Cấu trúc 把')

    await user.click(screen.getByRole('button', { name: 'Lưu nháp' }))
    await waitFor(() => expect(rpcCalls(fake.calls, 'save_content')).toHaveLength(1))
    expect(saveArgs(fake).p_draft).toMatchObject({
      title: { vi: 'Cấu trúc 把', en: 'The 把 construction' },
      explanation: { vi: 'Đưa tân ngữ lên trước động từ.' },
    })
  })
})

describe('delete', () => {
  it('offers deleting a never-published draft of its author and returns to the list', async () => {
    const user = userEvent.setup()
    const { fake } = setup('/content/g1', { rpc: { delete_content: () => ({ data: null }) } })
    await screen.findByLabelText('Từ')
    expect(primaryButtons().map((b) => b.textContent)).toEqual(['Gửi duyệt'])
    await user.click(screen.getByRole('button', { name: text.course.more }))
    await user.click(within(screen.getByRole('menu')).getByRole('menuitem', { name: text.deleteContent.menuItem }))
    await user.type(screen.getByLabelText(text.deleteContent.typeSlug(baseRow.slug)), baseRow.slug)
    await user.click(screen.getByRole('button', { name: text.deleteContent.confirm }))
    await waitFor(() => expect(rpcCalls(fake.calls, 'delete_content')).toHaveLength(1))
  })

  it('has no delete item once the content was published', async () => {
    setup('/content/g1', { published: [{ content_id: 'g1', version: 1, data: {}, published_at: baseRow.updated_at }] })
    await screen.findByLabelText('Từ')
    expect(screen.queryByRole('button', { name: text.course.more })).not.toBeInTheDocument()
  })

  it('tells another teacher only the author can edit, and locks save and submit', async () => {
    setup('/content/g1', { row: { ...baseRow, author_id: 'someone-else' } })
    await screen.findByLabelText('Từ')
    expect(screen.getByText(text.editor.authorOnly)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: text.topicSet.save })).toBeDisabled()
    expect(screen.getByRole('button', { name: text.topicSet.submit })).toBeDisabled()
  })

  it('has no delete item for another teacher', async () => {
    setup('/content/g1', { row: { ...baseRow, author_id: 'someone-else' } })
    await screen.findByLabelText('Từ')
    expect(screen.queryByRole('button', { name: text.course.more })).not.toBeInTheDocument()
  })

  it("keeps showing the reviewer's note after a draft is saved", async () => {
    setup('/content/g1', { row: { ...baseRow, status: 'draft', review_note: 'Thêm ví dụ' } })
    expect(await screen.findByText(text.topicSet.reviewNote('Thêm ví dụ'))).toBeInTheDocument()
  })
})
