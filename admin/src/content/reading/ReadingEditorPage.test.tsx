import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { createFakeSupabase, type FakeCall, type FakeSupabaseOptions } from '../../test/fakeSupabase.ts'
import { TEST_READING_JSON } from '../../../../src/features/readings/testReading.ts'
import { text } from '../../text.ts'
import { renderAdmin } from '../../test/renderAdmin.tsx'
import { primaryButtons } from '../../test/primaryButtons.ts'

const LOADED_AT = '2026-12-05T10:00:00.123456+00:00'
const SAVED_AT = '2026-12-05T10:05:00.654321+00:00'

const emptyDraft = {
  title: { words: [], translation: { vi: '' } },
  level: null,
  tags: [],
  paragraphs: [],
  questions: [],
  vocabulary: [],
}

type PublishedRow = { content_id: string; version: number; data: unknown; published_at: string }

const baseRow = {
  id: 'r1',
  kind: 'reading',
  slug: 'ni-qu-nar',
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

function setup(path: string, { row = baseRow, rpc = {}, functions = {}, published = [] }: { published?: PublishedRow[]; row?: Row; rpc?: FakeSupabaseOptions['rpc']; functions?: FakeSupabaseOptions['functions'] } = {}) {
  const fake = createFakeSupabase({
    session: { userId: 'me', email: 'me@example.com' },
    role: 'teacher',
    functions,
    tables: { content: [row], content_published: published, content_revisions: [] },
    rpc: {
      create_content: () => ({ data: baseRow }),
      save_content: (args) => ({
        data: { ...row, draft: (args as { p_draft: unknown }).p_draft, status: 'draft', updated_at: SAVED_AT },
      }),
      submit_content: () => ({ data: { ...row, status: 'in_review' } }),
      ...rpc,
    },
  })
  renderAdmin(path, fake)
  return { fake }
}

const rpcCalls = (calls: FakeCall[], name: string) => calls.filter((c) => c.type === 'rpc' && c.name === name)
const saveArgs = (fake: { calls: FakeCall[] }, index = 0) =>
  rpcCalls(fake.calls, 'save_content')[index]!.args as Record<string, unknown>

type Word = { text: string; pinyin?: string }
type Draft = {
  level: number | null
  tags: string[]
  title: { words: Word[] }
  paragraphs: { speaker?: { words: Word[] }; sentences: { words: Word[] }[] }[]
}

async function makeDraft(user: ReturnType<typeof userEvent.setup>) {
  await user.type(await screen.findByLabelText('Tiêu đề tiếng Trung'), '去银行')
  await user.type(screen.getByLabelText('Văn bản tiếng Trung'), '小王：你去哪儿？{Enter}我去银行。')
  await user.click(screen.getByRole('button', { name: 'Tạo bản nháp' }))
}

describe('NewReadingPage', () => {
  it('goes back to the list of its own kind', async () => {
    setup('/content/r1')
    const links = await screen.findAllByRole('link', { name: text.topicSet.back })
    for (const link of links) expect(link).toHaveAttribute('href', '/readings')
  })

  it('creates a reading draft with a slug and opens it', async () => {
    const user = userEvent.setup()
    const { fake } = setup('/content/new?kind=reading')
    await user.type(await screen.findByLabelText('Slug'), 'ni-qu-nar')
    await user.click(screen.getByRole('button', { name: 'Tạo bản nháp' }))
    await waitFor(() => expect(rpcCalls(fake.calls, 'create_content')).toHaveLength(1))
    expect(rpcCalls(fake.calls, 'create_content')[0]!.args).toMatchObject({ p_kind: 'reading', p_slug: 'ni-qu-nar' })
    expect(await screen.findByLabelText('Văn bản tiếng Trung')).toBeInTheDocument()
  })
})

describe('ReadingEditorPage', () => {
  it('puts the editor in the shared shell', async () => {
    setup('/content/r1', { row: { ...baseRow, draft: { ...emptyDraft, title: { words: [{ text: '去' }], translation: { vi: '' } } } } })
    const banner = await screen.findByRole('banner')
    expect(within(banner).getByRole('heading', { level: 1, name: '去' })).toBeInTheDocument()
    expect(within(banner).getByRole('button', { name: 'Gửi duyệt' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Kiểm tra', selected: true })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Xem trước' })).toBeInTheDocument()
    await waitFor(() => expect(document.title).toBe('去 · VividHanzi'))
  })

  it('shows errors only in the check tab', async () => {
    setup('/content/r1')
    await screen.findByLabelText('Văn bản tiếng Trung')
    expect(screen.getAllByText('Thiếu bản dịch tiếng Việt của tiêu đề')).toHaveLength(1)
  })

  it('has one primary button', async () => {
    const user = userEvent.setup()
    setup('/content/r1')
    await makeDraft(user)
    await screen.findAllByText('yín háng')
    expect(primaryButtons().map((b) => b.textContent)).toEqual(['Gửi duyệt'])
  })

  it('splits the editing area into five tabs, opening a new reading on the paragraphs', async () => {
    setup('/content/r1')
    await screen.findByLabelText('Văn bản tiếng Trung')
    expect(within(screen.getByRole('tablist', { name: 'Phần của bài đọc' })).getAllByRole('tab').map((t) => t.textContent)).toEqual([
      'Thông tin chung',
      'Đoạn văn (0)',
      'Từ vựng (0)',
      'Câu hỏi (0)',
      'Nhập JSON',
    ])
    expect(screen.getByRole('tab', { name: 'Đoạn văn (0)', selected: true })).toBeInTheDocument()
  })

  it('opens a reading that has paragraphs on the general information', async () => {
    const sentence = { words: [{ text: '好', pinyin: 'hǎo' }], translation: { vi: 'Tốt.' } }
    setup('/content/r1', { row: { ...baseRow, draft: { ...emptyDraft, paragraphs: [{ sentences: [sentence] }] } } })
    expect(await screen.findByRole('tab', { name: 'Thông tin chung', selected: true })).toBeInTheDocument()
  })

  it('keeps half-typed Chinese text when switching tabs', async () => {
    const user = userEvent.setup()
    setup('/content/r1')
    await user.type(await screen.findByLabelText('Văn bản tiếng Trung'), '我去')
    await user.click(screen.getByRole('tab', { name: 'Câu hỏi (0)' }))
    await user.click(screen.getByRole('tab', { name: 'Đoạn văn (0)' }))
    expect(screen.getByLabelText('Văn bản tiếng Trung')).toHaveValue('我去')
  })

  it('shows counts on the tabs', async () => {
    const sentence = { words: [{ text: '好', pinyin: 'hǎo' }], translation: { vi: 'Tốt.' } }
    setup('/content/r1', {
      row: {
        ...baseRow,
        draft: { ...emptyDraft, paragraphs: [{ sentences: [sentence] }, { sentences: [sentence] }], vocabulary: [{ text: '好', pinyin: 'hǎo' }] },
      },
    })
    expect(await screen.findByRole('tab', { name: 'Đoạn văn (2)' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Từ vựng (1)' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Câu hỏi (0)' })).toBeInTheDocument()
  })

  it('does not open a malformed draft as an empty reading', async () => {
    setup('/content/r1', { row: { ...baseRow, draft: { title: 5 } } })
    expect(await screen.findByText(/^Bản nháp không đọc được/)).toBeInTheDocument()
    expect(screen.queryByLabelText('Văn bản tiếng Trung')).not.toBeInTheDocument()
  })

  it('drafts a reading from pasted text, previews it and saves it', async () => {
    const user = userEvent.setup()
    const { fake } = setup('/content/r1')
    await makeDraft(user)
    expect((await screen.findAllByText('yín háng')).length).toBeGreaterThan(1)

    await user.click(screen.getByRole('button', { name: 'Lưu nháp' }))
    await waitFor(() => expect(rpcCalls(fake.calls, 'save_content')).toHaveLength(1))
    const args = saveArgs(fake)
    expect(args.p_expected_updated_at).toBe(LOADED_AT)
    const draft = args.p_draft as Draft
    expect(draft.paragraphs[0]!.speaker!.words.map((w) => w.text).join('')).toBe('小王')
    expect(draft.paragraphs[1]!.sentences[0]!.words).toContainEqual({ text: '银行', pinyin: 'yín háng' })
  })

  it('asks before replacing the paragraphs of a reading that has some', async () => {
    const user = userEvent.setup()
    setup('/content/r1')
    await makeDraft(user)
    await screen.findAllByText('yín háng')

    const title = screen.getByLabelText('Tiêu đề tiếng Trung')
    await user.clear(title)
    await user.type(title, '去学校')
    const body = screen.getByLabelText('Văn bản tiếng Trung')
    await user.clear(body)
    await user.type(body, '我去学校。')
    await user.click(screen.getByRole('button', { name: 'Tạo bản nháp' }))
    expect(await screen.findByText('Thay toàn bộ 2 đoạn hiện có?')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Huỷ' }))
    expect(screen.queryByText('Thay toàn bộ 2 đoạn hiện có?')).not.toBeInTheDocument()
    expect(screen.getAllByText('yín háng').length).toBeGreaterThan(1)
    expect(screen.queryByText('xué xiào')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Tạo bản nháp' }))
    await user.click(await screen.findByRole('button', { name: 'Thay' }))
    await waitFor(() => expect(screen.queryByText('yín háng')).not.toBeInTheDocument())
    expect(screen.getAllByText('xué xiào').length).toBeGreaterThan(1)
  })

  it('redrafts only the title when the text is empty, keeping the paragraphs', async () => {
    const user = userEvent.setup()
    const { fake } = setup('/content/r1')
    await makeDraft(user)
    await screen.findAllByText('yín háng')

    const title = screen.getByLabelText('Tiêu đề tiếng Trung')
    await user.clear(title)
    await user.type(title, '去学校')
    await user.clear(screen.getByLabelText('Văn bản tiếng Trung'))
    await user.click(screen.getByRole('button', { name: 'Tạo bản nháp' }))
    await waitFor(() => expect(screen.getAllByText('xué xiào').length).toBeGreaterThan(0))
    expect(screen.queryByText(/^Thay toàn bộ/)).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Lưu nháp' }))
    await waitFor(() => expect(rpcCalls(fake.calls, 'save_content')).toHaveLength(1))
    const draft = saveArgs(fake).p_draft as Draft
    expect(draft.title.words.map((w) => w.text).join('')).toBe('去学校')
    expect(draft.paragraphs).toHaveLength(2)
  })

  it('disables the draft button while the title and the text are both empty', async () => {
    setup('/content/r1')
    expect(await screen.findByRole('button', { name: 'Tạo bản nháp' })).toBeDisabled()
  })

  it('blocks submitting while a sentence has no Vietnamese translation', async () => {
    const user = userEvent.setup()
    setup('/content/r1')
    await makeDraft(user)
    expect(await screen.findByText('Đoạn 1 câu 1 thiếu bản dịch tiếng Việt')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Gửi duyệt' })).toBeDisabled()
  })

  it('saves the level and normalised tags', async () => {
    const user = userEvent.setup()
    const { fake } = setup('/content/r1')
    await screen.findByLabelText('Cấp HSK')
    await user.click(screen.getByRole('tab', { name: 'Thông tin chung' }))
    await user.selectOptions(screen.getByLabelText('Cấp HSK'), 'HSK 2')
    await user.type(screen.getByLabelText('Tag (cách nhau bằng dấu phẩy)'), 'Du lịch, du lịch , ')
    await user.click(screen.getByRole('button', { name: 'Lưu nháp' }))
    await waitFor(() => expect(rpcCalls(fake.calls, 'save_content')).toHaveLength(1))
    expect(saveArgs(fake).p_draft).toMatchObject({ level: 2, tags: ['du lịch'] })
  })

  it('reports a conflict and reloads, showing the loading state and dropping unsaved changes', async () => {
    const user = userEvent.setup()
    const { fake } = setup('/content/r1', {
      row: { ...baseRow, draft: { ...emptyDraft, title: { words: [], translation: { vi: 'Đi ngân hàng' } } } },
      rpc: { save_content: () => ({ error: { code: 'PT409', message: 'conflict' } }) },
    })
    await screen.findByLabelText('Bản dịch tiêu đề (tiếng Việt)')
    await user.click(screen.getByRole('tab', { name: 'Thông tin chung' }))
    const title = screen.getByLabelText('Bản dịch tiêu đề (tiếng Việt)')
    expect(title).toHaveValue('Đi ngân hàng')
    await user.clear(title)
    await user.type(title, 'Bản sửa chưa lưu')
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
    expect(screen.queryByLabelText('Bản dịch tiêu đề (tiếng Việt)')).not.toBeInTheDocument()
    release()
    expect(await screen.findByLabelText('Bản dịch tiêu đề (tiếng Việt)')).toHaveValue('Đi ngân hàng')
  })

  describe('words, vocabulary, questions and import', () => {
    const group = (name: string) => within(screen.getByRole('group', { name }))
    const savedDraft = async (user: ReturnType<typeof userEvent.setup>, fake: { calls: FakeCall[] }) => {
      await user.click(screen.getByRole('button', { name: 'Lưu nháp' }))
      await waitFor(() => expect(rpcCalls(fake.calls, 'save_content')).toHaveLength(1))
      return saveArgs(fake).p_draft as Draft & {
        vocabulary: Word[]
        questions: { words: Word[] }[]
      }
    }

    it('splits a word into characters and merges it back', async () => {
      const user = userEvent.setup()
      const { fake } = setup('/content/r1')
      await makeDraft(user)
      await screen.findAllByText('yín háng')
      await user.click(group('Đoạn 2 câu 1').getByRole('button', { name: '银行' }))
      await user.click(group('Đoạn 2 câu 1').getByRole('button', { name: 'Tách thành từng chữ' }))
      expect(group('Đoạn 2 câu 1').queryByRole('button', { name: '银行' })).not.toBeInTheDocument()
      await user.click(group('Đoạn 2 câu 1').getByRole('button', { name: '银' }))
      await user.click(group('Đoạn 2 câu 1').getByRole('button', { name: 'Gộp với từ sau' }))
      expect(group('Đoạn 2 câu 1').getByRole('button', { name: '银行' })).toBeInTheDocument()
      // The merged word stays selected: split it once more, to see the saved characters
      await user.click(group('Đoạn 2 câu 1').getByRole('button', { name: 'Tách thành từng chữ' }))
      const draft = await savedDraft(user, fake)
      expect(draft.paragraphs[1]!.sentences[0]!.words).toEqual(
        expect.arrayContaining([
          { text: '银', pinyin: 'yín' },
          { text: '行', pinyin: 'háng' },
        ]),
      )
    })

    it('lets the teacher choose the reading of an uncertain character', async () => {
      const user = userEvent.setup()
      const { fake } = setup('/content/r1')
      await user.type(await screen.findByLabelText('Tiêu đề tiếng Trung'), '去')
      await user.type(screen.getByLabelText('Văn bản tiếng Trung'), '这个长。')
      await user.click(screen.getByRole('button', { name: 'Tạo bản nháp' }))
      expect(await screen.findByText('"长" thiếu pinyin')).toBeInTheDocument()
      // The choices belong to the selected word only
      expect(screen.queryByRole('button', { name: 'Chọn cháng' })).not.toBeInTheDocument()
      await user.click(within(screen.getByRole('group', { name: 'Đoạn 1 câu 1' })).getByRole('button', { name: '长' }))
      expect(await screen.findByRole('button', { name: 'Chọn cháng' })).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'Chọn zhǎng' }))
      await waitFor(() => expect(screen.queryByText('"长" thiếu pinyin')).not.toBeInTheDocument())
      const draft = await savedDraft(user, fake)
      expect(draft.paragraphs[0]!.sentences[0]!.words).toContainEqual({ text: '长', pinyin: 'zhǎng' })
    })

    it('removes the paragraph with its last sentence', async () => {
      const user = userEvent.setup()
      const { fake } = setup('/content/r1')
      await makeDraft(user)
      await screen.findAllByText('yín háng')
      await user.click(group('Đoạn 2 câu 1').getByRole('button', { name: 'Bỏ câu' }))
      expect(screen.queryByRole('group', { name: 'Đoạn 2 câu 1' })).not.toBeInTheDocument()
      const draft = await savedDraft(user, fake)
      expect(draft.paragraphs).toHaveLength(1)
    })

    it('moves the speaker into the first sentence', async () => {
      const user = userEvent.setup()
      const { fake } = setup('/content/r1')
      await makeDraft(user)
      await screen.findAllByText('yín háng')
      await user.click(screen.getByRole('button', { name: 'Bỏ người nói' }))
      const draft = await savedDraft(user, fake)
      expect(draft.paragraphs[0]!.speaker).toBeUndefined()
      const first = draft.paragraphs[0]!.sentences[0]!.words
      expect(first.map((w) => w.text).join('')).toMatch(/^小王：/)
      expect(first.find((w) => w.text === '：')).toEqual({ text: '：' })
    })

    it('counts Vietnamese meanings, keeps the dictionary hint out of the draft', async () => {
      const user = userEvent.setup()
      const { fake } = setup('/content/r1')
      await makeDraft(user)
      await screen.findAllByText('yín háng')
      const before = Number(/^(\d+) từ chưa có nghĩa tiếng Việt$/.exec((await screen.findByText(/từ chưa có nghĩa tiếng Việt$/)).textContent ?? '')?.[1])
      await user.click(group('Đoạn 2 câu 1').getByRole('button', { name: '银行' }))
      const english = group('Đoạn 2 câu 1').getByLabelText('Nghĩa (tiếng Anh)')
      expect((english as HTMLInputElement).placeholder).not.toBe('')
      await user.type(group('Đoạn 2 câu 1').getByLabelText('Nghĩa (tiếng Việt)'), 'ngân hàng')
      expect(await screen.findByText(`${before - 1} từ chưa có nghĩa tiếng Việt`)).toBeInTheDocument()
      const draft = await savedDraft(user, fake)
      const word = draft.paragraphs[1]!.sentences[0]!.words.find((w) => w.text === '银行') as { meaning?: Record<string, string> }
      expect(word.meaning).toEqual({ vi: 'ngân hàng' })
    })

    it('fills blank Vietnamese meanings with AI and keeps what the teacher typed', async () => {
      const user = userEvent.setup()
      const { fake } = setup('/content/r1', {
        functions: {
          'ai-fill': (args) => ({ data: { items: (args as { items: { id: string; zh: string }[] }).items.map((i) => ({ id: i.id, vi: `AI ${i.zh}` })) } }),
        },
      })
      await makeDraft(user)
      await screen.findAllByText('yín háng')
      await user.click(group('Đoạn 2 câu 1').getByRole('button', { name: '银行' }))
      await user.type(group('Đoạn 2 câu 1').getByLabelText('Nghĩa (tiếng Việt)'), 'ngân hàng')
      await user.click(screen.getByRole('button', { name: 'AI hoàn thiện nội dung' }))
      expect(await screen.findByText(/^Đã điền \d+\/\d+ ô$/)).toBeInTheDocument()
      const draft = await savedDraft(user, fake)
      const words = draft.paragraphs[1]!.sentences[0]!.words as { text: string; meaning?: { vi?: string } }[]
      expect(words.find((w) => w.text === '银行')!.meaning).toEqual({ vi: 'ngân hàng' })
      expect(words.find((w) => w.text === '我')!.meaning).toEqual({ vi: 'AI 我' })
    })

    it('adds a word to the new words once', async () => {
      const user = userEvent.setup()
      const { fake } = setup('/content/r1')
      await makeDraft(user)
      await screen.findAllByText('yín háng')
      await user.click(group('Đoạn 2 câu 1').getByRole('button', { name: '银行' }))
      await user.click(group('Đoạn 2 câu 1').getByRole('button', { name: 'Thêm vào từ mới' }))
      expect(group('Đoạn 2 câu 1').getByRole('button', { name: 'Đã có trong từ mới' })).toBeDisabled()
      const draft = await savedDraft(user, fake)
      expect(draft.vocabulary).toEqual([{ text: '银行', pinyin: 'yín háng' }])
    })

    it('makes questions from lines; a question without Vietnamese is only a warning', async () => {
      const user = userEvent.setup()
      const { fake } = setup('/content/r1')
      await makeDraft(user)
      await screen.findAllByText('yín háng')
      await user.click(screen.getByRole('tab', { name: 'Câu hỏi (0)' }))
      await user.type(screen.getByLabelText('Câu hỏi (mỗi dòng một câu)'), '你去哪儿？{Enter}他去银行吗？')
      await user.click(screen.getByRole('button', { name: 'Tạo câu hỏi' }))
      expect(await screen.findByRole('group', { name: 'Câu hỏi 2' })).toBeInTheDocument()
      expect(screen.getByText('2 câu hỏi chưa có bản dịch tiếng Việt')).toBeInTheDocument()
      expect(screen.queryByText(/^Câu hỏi \d+ thiếu/)).not.toBeInTheDocument()
      const draft = await savedDraft(user, fake)
      expect(draft.questions).toHaveLength(2)
    })

    it('imports a legacy JSON reading after a confirmation', async () => {
      const user = userEvent.setup()
      setup('/content/r1')
      await user.click(await screen.findByRole('tab', { name: 'Nhập JSON' }))
      const summary = screen.getByText('Nhập từ JSON (định dạng cũ)')
      // Visible without expanding the panel: not inside the <details>
      expect(screen.getByText(/^Văn bản từ giáo trình có bản quyền/).closest('details')).toBeNull()
      await user.click(summary)
      const box = screen.getByLabelText('JSON bài đọc')
      await user.click(box)
      await user.paste(TEST_READING_JSON)
      await user.click(screen.getByRole('button', { name: 'Nhập' }))
      expect(await screen.findByText('Thay toàn bộ nội dung bài đọc bằng bản nhập?')).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'Thay' }))
      expect(await screen.findByLabelText('Bản dịch tiêu đề (tiếng Anh)')).toHaveValue('I like "fast"')
      expect(screen.getByText('Thiếu bản dịch tiếng Việt của tiêu đề')).toBeInTheDocument()
      expect(screen.getByLabelText('Tiêu đề tiếng Trung')).toHaveValue('我喜欢“快”')
      expect(screen.getByText(/^Văn bản từ giáo trình có bản quyền/)).toBeInTheDocument()
    })

    it('shows the parser message for broken JSON', async () => {
      const user = userEvent.setup()
      setup('/content/r1')
      await user.click(await screen.findByRole('tab', { name: 'Nhập JSON' }))
      await user.click(screen.getByText('Nhập từ JSON (định dạng cũ)'))
      await user.click(screen.getByLabelText('JSON bài đọc'))
      await user.paste('{oops')
      await user.click(screen.getByRole('button', { name: 'Nhập' }))
      expect(await screen.findByRole('alert', { name: '' })).toHaveTextContent('This is not valid JSON.')
    })
  })
})

describe('delete', () => {
  it('offers deleting a never-published draft of its author and returns to the list', async () => {
    const user = userEvent.setup()
    const { fake } = setup('/content/r1', { rpc: { delete_content: () => ({ data: null }) } })
    await screen.findByLabelText('Văn bản tiếng Trung')
    expect(primaryButtons().map((b) => b.textContent)).toEqual(['Gửi duyệt'])
    await user.click(screen.getByRole('button', { name: text.course.more }))
    await user.click(within(screen.getByRole('menu')).getByRole('menuitem', { name: text.deleteContent.menuItem }))
    await user.type(screen.getByLabelText(text.deleteContent.typeSlug(baseRow.slug)), baseRow.slug)
    await user.click(screen.getByRole('button', { name: text.deleteContent.confirm }))
    await waitFor(() => expect(rpcCalls(fake.calls, 'delete_content')).toHaveLength(1))
  })

  it('has no delete item once the content was published', async () => {
    setup('/content/r1', { published: [{ content_id: 'r1', version: 1, data: {}, published_at: baseRow.updated_at }] })
    await screen.findByLabelText('Văn bản tiếng Trung')
    expect(screen.queryByRole('button', { name: text.course.more })).not.toBeInTheDocument()
  })

  it('tells another teacher only the author can edit, and locks save and submit', async () => {
    setup('/content/r1', { row: { ...baseRow, author_id: 'someone-else' } })
    await screen.findByLabelText('Văn bản tiếng Trung')
    expect(screen.getByText(text.editor.authorOnly)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: text.topicSet.save })).toBeDisabled()
    expect(screen.getByRole('button', { name: text.topicSet.submit })).toBeDisabled()
  })

  it('has no delete item for another teacher', async () => {
    setup('/content/r1', { row: { ...baseRow, author_id: 'someone-else' } })
    await screen.findByLabelText('Văn bản tiếng Trung')
    expect(screen.queryByRole('button', { name: text.course.more })).not.toBeInTheDocument()
  })
})
