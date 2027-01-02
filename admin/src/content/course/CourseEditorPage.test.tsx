import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { primaryButtons } from '../../test/primaryButtons.ts'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { CourseContent } from '../../../../src/features/content/course.ts'
import type { PdfImportDialog as RealDialog } from './pdfImport/PdfImportDialog.tsx'
import { createFakeSupabase, type FakeCall, type FakeSupabaseOptions } from '../../test/fakeSupabase.ts'
import { text } from '../../text.ts'
import * as contentApi from '../contentApi.ts'
import { renderAdmin } from '../../test/renderAdmin.tsx'
import { grammarPoints } from '../../../../src/data/grammar.ts'

// A stand-in dialog: the tests call onLessonBuilt directly
vi.mock('./pdfImport/PdfImportDialog.tsx', () => ({
  PdfImportDialog: (props: Parameters<typeof RealDialog>[0]) => (
    <div role="dialog" aria-label="Nhập từ PDF">
      <button
        onClick={() => {
          const add = (id: string) => (c: CourseContent) => ({ ...c, chapters: [...c.chapters, { id, title: { vi: id }, lessons: [] }] })
          void props.onLessonBuilt(add('n1')).then(() => props.onLessonBuilt(add('n2'))).catch(() => {})
        }}
      >
        build two
      </button>
      <button onClick={() => props.onSourceSuggestion('Sách A')}>suggest</button>
      <button onClick={() => props.onBuildingChange?.(true)}>start building</button>
      <button onClick={() => props.onBuildingChange?.(false)}>stop building</button>
      <button
        onClick={() => {
          // The builder commits its record after onLessonBuilt returns, then reports that it stopped
          localStorage.setItem(
            'vividhanzi-admin:pdf-import:c1:f.pdf:1:1',
            JSON.stringify({
              fingerprint: 'f.pdf:1:1',
              outline: { chapters: [], skipped: [], pageCount: 1 },
              built: {},
              chapters: {},
              review: [{ lessonId: 'l1', kind: 'missing_word', detail: 'xyz' }],
              seen: [],
            }),
          )
          props.onBuildingChange?.(false)
        }}
      >
        finish with review
      </button>
    </div>
  ),
}))

const LOADED_AT = '2026-12-05T10:00:00.123456+00:00'
const SAVED_AT = '2026-12-05T10:05:00.654321+00:00'

const lesson = (id: string, vi: string) => ({
  id,
  title: { vi },
  words: [],
  grammar: [],
  sentences: [],
  dialogue: null,
  questions: [],
})
const emptyDraft = { title: { vi: '' }, description: { vi: '' }, level: null, chapters: [] }
const liveDraft = {
  title: { vi: 'Khoá một' },
  description: { vi: '' },
  level: 1,
  chapters: [{ id: 'ch1', title: { vi: 'Chương A' }, lessons: [lesson('l1', 'Bài đã xuất bản'), lesson('l2', 'Bài mới')] }],
}

const baseRow = {
  id: 'c1',
  kind: 'course',
  slug: 'hsk1',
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

function setup(
  path: string,
  { row = baseRow, rpc = {}, published = [], others = [] }: { row?: Row; rpc?: FakeSupabaseOptions['rpc']; published?: unknown[]; others?: Row[] } = {},
) {
  const fake = createFakeSupabase({
    session: { userId: 'me', email: 'me@example.com' },
    role: 'teacher',
    tables: { content: [row, ...others], content_published: published as never[], content_revisions: [] },
    rpc: {
      create_content: () => ({ data: baseRow }),
      save_content: (args) => ({
        data: { ...row, draft: (args as { p_draft: unknown }).p_draft, status: 'draft', updated_at: SAVED_AT },
      }),
      ...rpc,
    },
  })
  renderAdmin(path, fake)
  return { fake }
}
const rpcCalls = (calls: FakeCall[], name: string) => calls.filter((c) => c.type === 'rpc' && c.name === name)

describe('a course sent back', () => {
  it("keeps the reviewer's note on screen after the draft is saved", async () => {
    const user = userEvent.setup()
    const { fake } = setup('/content/c1', { row: { ...baseRow, status: 'changes_requested', review_note: 'Câu 1 dịch sai' } as Row })
    expect(await screen.findByText(text.topicSet.reviewNote('Câu 1 dịch sai'))).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: text.topicSet.save }))
    await waitFor(() => expect(rpcCalls(fake.calls, 'save_content')).toHaveLength(1))
    await screen.findByText(text.topicSet.saved)
    expect(screen.getByText(text.topicSet.reviewNote('Câu 1 dịch sai'))).toBeInTheDocument()
  })
})

describe('NewCoursePage', () => {
  it('goes back to the list of its own kind', async () => {
    const user = userEvent.setup()
    setup('/content/c1')
    await user.click(await screen.findByRole('button', { name: text.course.more }))
    expect(screen.getByRole('menuitem', { name: text.topicSet.back })).toHaveAttribute('href', '/courses')
  })

  it('creates a course draft with a slug and opens the editor', async () => {
    const user = userEvent.setup()
    const { fake } = setup('/content/new?kind=course')
    await user.type(await screen.findByLabelText('Slug'), 'hsk1')
    await user.click(screen.getByRole('button', { name: 'Tạo bản nháp' }))
    await waitFor(() => expect(rpcCalls(fake.calls, 'create_content')).toHaveLength(1))
    expect(rpcCalls(fake.calls, 'create_content')[0]!.args).toMatchObject({ p_kind: 'course', p_slug: 'hsk1', p_draft: emptyDraft })
    expect(await screen.findByLabelText('Tên khoá học (tiếng Việt)')).toBeInTheDocument()
  })
})

describe('CourseEditorPage', () => {
  it('offers rebuilding a lesson from the PDF only while the course is editable', async () => {
    const user = userEvent.setup()
    setup('/content/c1', { row: { ...baseRow, draft: liveDraft } })
    await user.click(await screen.findByRole('button', { name: /^Bài 2 · Bài mới/ }))
    expect(await screen.findByRole('button', { name: 'Dựng lại từ PDF' })).toBeInTheDocument()
    cleanup()
    setup('/content/c1', { row: { ...baseRow, draft: liveDraft, status: 'in_review' } })
    await user.click(await screen.findByRole('button', { name: /^Bài 2 · Bài mới/ }))
    expect(screen.queryByRole('button', { name: 'Dựng lại từ PDF' })).not.toBeInTheDocument()
  })

  it('shows the course title in the header', async () => {
    setup('/content/c1', { row: { ...baseRow, draft: liveDraft } })
    expect(await screen.findByRole('heading', { level: 1, name: 'Khoá một' })).toBeInTheDocument()
  })

  it('adds a chapter and a lesson, and saves the draft', async () => {
    const user = userEvent.setup()
    const { fake } = setup('/content/c1')
    await user.type(await screen.findByLabelText('Tên khoá học (tiếng Việt)'), 'Khoá')
    await user.click(screen.getByRole('button', { name: 'Thêm chương' }))
    await user.type(screen.getByLabelText('Tên chương 1 (tiếng Việt)'), 'Chương')
    await user.click(screen.getByRole('button', { name: 'Thêm bài' }))
    await user.type(screen.getByLabelText('Tên bài (tiếng Việt)'), 'Bài')
    await user.click(screen.getByRole('button', { name: 'Lưu nháp' }))
    await waitFor(() => expect(rpcCalls(fake.calls, 'save_content')).toHaveLength(1))
    expect(await within(screen.getByRole('status', { name: text.toast.successRegion })).findByText(text.topicSet.saved)).toBeInTheDocument()
    const draft = (rpcCalls(fake.calls, 'save_content')[0]!.args as { p_draft: typeof liveDraft }).p_draft
    expect(draft.title.vi).toBe('Khoá')
    expect(draft.chapters).toHaveLength(1)
    expect(draft.chapters[0]!.title.vi).toBe('Chương')
    expect(draft.chapters[0]!.lessons).toEqual([
      { id: expect.any(String), title: { vi: 'Bài' }, words: [], grammar: [], sentences: [], dialogue: null, questions: [] },
    ])
  })

  it('disables deleting a published lesson only', async () => {
    setup('/content/c1', {
      row: { ...baseRow, draft: liveDraft },
      published: [{ content_id: 'c1', version: 1, data: { ...liveDraft, chapters: [{ ...liveDraft.chapters[0], lessons: [lesson('l1', 'x')] }] }, published_at: LOADED_AT }],
    })
    expect(await screen.findByRole('button', { name: 'Xoá bài Bài đã xuất bản' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Xoá bài Bài mới' })).toBeEnabled()
  })

  it('warns against adding words to a published lesson that only has a lecture', async () => {
    const user = userEvent.setup()
    const lecture = [{ type: 'say', text: { vi: 'x' }, examples: [] }]
    const lessons = [{ ...lesson('l1', 'Một'), lecture }, { ...lesson('l2', 'Hai'), lecture }, { ...lesson('l3', 'Ba'), words: ['char:你'], lecture }]
    const draft = { ...liveDraft, chapters: [{ ...liveDraft.chapters[0], lessons }] }
    const live = { ...liveDraft, chapters: [{ ...liveDraft.chapters[0], lessons: [lessons[0], lessons[2]] }] }
    setup('/content/c1', { row: { ...baseRow, draft }, published: [{ content_id: 'c1', version: 1, data: live, published_at: LOADED_AT }] })
    const warning = 'Bài này đã xuất bản. Thêm từ mới thì học viên đã xong bài phải học thêm phần mới. Nên thêm bài mới ở cuối khoá.'
    const outline = await screen.findByRole('navigation', { name: text.course.chapters })
    await user.click(within(outline).getByRole('button', { name: /^Bài 2 · Hai/ }))
    await user.click(within(outline).getByRole('button', { name: /^Bài 3 · Ba/ }))
    expect(screen.queryByText(warning)).not.toBeInTheDocument()
    await user.click(within(outline).getByRole('button', { name: /^Bài 1 · Một/ }))
    expect(screen.getByText(warning)).toBeVisible()
  })

  it('marks an intro course, and unticking removes the key', async () => {
    const user = userEvent.setup()
    const { fake } = setup('/content/c1', { row: { ...baseRow, draft: liveDraft } })
    await user.click(await screen.findByRole('button', { name: 'Sửa thông tin' }))
    const box = screen.getByRole('checkbox', { name: 'Khoá nhập môn cho người mới' })
    const save = async (times: number) => {
      await user.click(screen.getByRole('button', { name: 'Lưu nháp' }))
      await waitFor(() => expect(rpcCalls(fake.calls, 'save_content')).toHaveLength(times))
      await waitFor(() => expect(screen.getByRole('button', { name: 'Lưu nháp' })).toBeEnabled())
      return (rpcCalls(fake.calls, 'save_content').at(-1)!.args as { p_draft: CourseContent }).p_draft
    }
    await user.click(box)
    expect((await save(1)).intro).toBe(true)
    await user.click(box)
    expect(Object.keys(await save(2))).not.toContain('intro')
  })

  it('picks the course to finish first, never one that needs this course, and clearing removes the key', async () => {
    const user = userEvent.setup()
    const other = (id: string, title: string, requires?: string) => ({ ...baseRow, id, slug: id, draft: { ...liveDraft, title: { vi: title }, ...(requires && { requires }) } })
    const { fake } = setup('/content/c1', { row: { ...baseRow, draft: liveDraft }, others: [other('so-cap-1', 'Sơ cấp I'), other('hsk2', 'Khoá hai', 'hsk1')] })
    await user.click(await screen.findByRole('button', { name: 'Sửa thông tin' }))
    const select = screen.getByRole('combobox', { name: 'Phải học xong khoá nào trước?' })
    await within(select).findByRole('option', { name: 'Sơ cấp I' })
    expect(within(select).getAllByRole('option').map((o) => o.textContent)).toEqual(['Không cần', 'Sơ cấp I'])
    const save = async (times: number) => {
      await user.click(screen.getByRole('button', { name: 'Lưu nháp' }))
      await waitFor(() => expect(rpcCalls(fake.calls, 'save_content')).toHaveLength(times))
      await waitFor(() => expect(screen.getByRole('button', { name: 'Lưu nháp' })).toBeEnabled())
      return (rpcCalls(fake.calls, 'save_content').at(-1)!.args as { p_draft: CourseContent }).p_draft
    }
    await user.selectOptions(select, 'so-cap-1')
    expect((await save(1)).requires).toBe('so-cap-1')
    await user.selectOptions(select, '')
    expect(Object.keys(await save(2))).not.toContain('requires')
  })

  it('says when the list of courses to finish first is loading or failed', async () => {
    const user = userEvent.setup()
    let fail = () => {}
    const list = vi.spyOn(contentApi, 'listContent').mockImplementation((_client, options) =>
      options?.kind === 'course' ? new Promise((_, reject) => (fail = () => reject(new Error('offline')))) : Promise.resolve([]),
    )
    setup('/content/c1', { row: { ...baseRow, draft: liveDraft } })
    await user.click(await screen.findByRole('button', { name: 'Sửa thông tin' }))
    expect(screen.getByText(text.course.requiresLoading)).toBeInTheDocument()
    fail()
    expect(await screen.findByText(text.course.requiresLoadError)).toBeInTheDocument()
    expect(screen.queryByText(text.course.requiresLoading)).not.toBeInTheDocument()
    list.mockRestore()
  })

  it('reports a conflict and reloads', async () => {
    const user = userEvent.setup()
    setup('/content/c1', {
      row: { ...baseRow, draft: liveDraft },
      rpc: { save_content: () => ({ error: { code: 'PT409', message: 'conflict' } }) },
    })
    await user.type(await screen.findByLabelText('Tên khoá học (tiếng Việt)'), '!')
    await user.click(screen.getByRole('button', { name: 'Lưu nháp' }))
    expect(await screen.findByText('Nội dung vừa được người khác sửa. Tải lại để tiếp tục.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Tải lại' }))
    await waitFor(() => expect(screen.getByLabelText('Tên khoá học (tiếng Việt)')).toHaveValue('Khoá một'))
  })

  it('reports a save failure that is not a conflict in an error toast', async () => {
    const user = userEvent.setup()
    setup('/content/c1', { row: { ...baseRow, draft: liveDraft }, rpc: { save_content: () => ({ error: { code: 'XX000', message: 'boom' } }) } })
    await user.type(await screen.findByLabelText('Tên khoá học (tiếng Việt)'), '!')
    await user.click(screen.getByRole('button', { name: 'Lưu nháp' }))
    expect(await within(screen.getByRole('alert', { name: text.toast.errorRegion })).findByText(text.error)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Tải lại' })).not.toBeInTheDocument()
  })

  it('refuses to open a malformed draft', async () => {
    setup('/content/c1', { row: { ...baseRow, draft: { nonsense: true } } })
    expect(await screen.findByText('Không đọc được bản nháp khoá học này.')).toBeInTheDocument()
  })
})

describe('CourseEditorPage tree', () => {
  it('opens the editor of a newly added lesson', async () => {
    const user = userEvent.setup()
    setup('/content/c1', { row: { ...baseRow, draft: liveDraft } })
    await user.click(await screen.findByRole('button', { name: 'Thêm bài' }))
    expect(screen.getByLabelText('Tên bài (tiếng Việt)')).toHaveValue('')
  })

  it('disables the moves that go nowhere', async () => {
    const draft = { ...liveDraft, chapters: [...liveDraft.chapters, { id: 'ch2', title: { vi: 'Chương B' }, lessons: [lesson('l3', 'Bài ba')] }] }
    setup('/content/c1', { row: { ...baseRow, draft } })
    expect(await screen.findByRole('button', { name: 'Lên Chương A' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Xuống Chương A' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Xuống Chương B' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Lên Bài đã xuất bản' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Xuống Bài đã xuất bản' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Lên Bài ba' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Xuống Bài ba' })).toBeDisabled()
  })
})

describe('CourseEditorPage validation', () => {
  it('marks a lesson with errors and jumps to it from the check list', async () => {
    const user = userEvent.setup()
    const draft = { ...liveDraft, chapters: [{ ...liveDraft.chapters[0], lessons: [{ ...lesson('l1', 'Bài một'), words: ['word:我'] }, lesson('l2', 'Bài hai')] }] }
    setup('/content/c1', { row: { ...baseRow, draft } })
    const outline = await screen.findByRole('navigation', { name: text.course.chapters })
    const second = within(outline).getByRole('button', { name: /Bài 2 · Bài hai/ })
    expect(second).toHaveTextContent('Còn lỗi')
    await user.click(screen.getByRole('button', { name: 'Chương 1 bài 2 chưa có từ mới nào' }))
    expect(second).toHaveAttribute('aria-current', 'true')
    expect(screen.getByLabelText('Tên bài (tiếng Việt)')).toHaveValue('Bài hai')
  })

  it('jumps to the right lesson when two lessons share a title', async () => {
    const user = userEvent.setup()
    const draft = { ...liveDraft, chapters: [{ ...liveDraft.chapters[0], lessons: [{ ...lesson('l1', 'Trùng'), words: ['word:我'] }, lesson('l2', 'Trùng')] }] }
    setup('/content/c1', { row: { ...baseRow, draft } })
    const outline = await screen.findByRole('navigation', { name: text.course.chapters })
    await user.click(screen.getByRole('button', { name: 'Chương 1 bài 2 chưa có từ mới nào' }))
    expect(within(outline).getByRole('button', { name: /Bài 2 · Trùng/ })).toHaveAttribute('aria-current', 'true')
    expect(within(outline).getByRole('button', { name: /Bài 1 · Trùng/ })).not.toHaveAttribute('aria-current', 'true')
  })

  it('falls back to the course info when the selected lesson is deleted', async () => {
    const user = userEvent.setup()
    setup('/content/c1', { row: { ...baseRow, draft: liveDraft } })
    const outline = await screen.findByRole('navigation', { name: text.course.chapters })
    await user.click(within(outline).getByRole('button', { name: /Bài 2 · Bài mới/ }))
    expect(screen.getByLabelText('Tên bài (tiếng Việt)')).toHaveValue('Bài mới')
    await user.click(screen.getByRole('button', { name: 'Xoá bài Bài mới' }))
    expect(screen.queryByLabelText('Tên bài (tiếng Việt)')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Tên khoá học (tiếng Việt)')).toHaveValue('Khoá một')
  })

  it('edits a chapter name after selecting the chapter', async () => {
    const user = userEvent.setup()
    setup('/content/c1', { row: { ...baseRow, draft: liveDraft } })
    const outline = await screen.findByRole('navigation', { name: text.course.chapters })
    expect(screen.queryByLabelText('Tên chương 1 (tiếng Việt)')).not.toBeInTheDocument()
    await user.click(within(outline).getByRole('button', { name: 'Chương A' }))
    expect(screen.getByLabelText('Tên chương 1 (tiếng Việt)')).toHaveValue('Chương A')
  })

  it('shows the selected lesson in the preview tab, or asks to pick one', async () => {
    const user = userEvent.setup()
    setup('/content/c1', { row: { ...baseRow, draft: liveDraft } })
    await user.click(await screen.findByRole('tab', { name: text.editor.preview }))
    expect(screen.getByText(text.course.previewPickLesson)).toBeVisible()
  })

  it('keeps one primary button with a lesson open', async () => {
    const user = userEvent.setup()
    const draft = { ...liveDraft, chapters: [{ ...liveDraft.chapters[0], lessons: [{ ...lesson('l1', 'Bài một'), sentences: [{ words: [{ text: '你好', pinyin: 'nǐ hǎo' }], translation: { vi: 'Chào' } }], questions: [{ prompt: { vi: 'Q' }, options: [{ vi: 'A' }, { vi: 'B' }], answer: 0 }], dialogue: { title: { words: [{ text: '你好', pinyin: 'nǐ hǎo' }], translation: { vi: 'Chào' } }, level: null, tags: [], paragraphs: [{ speaker: { words: [{ text: '王', pinyin: 'wáng' }], translation: { vi: 'Vương' } }, sentences: [{ words: [{ text: '你好', pinyin: 'nǐ hǎo' }], translation: { vi: 'Chào' } }] }], questions: [], vocabulary: [] } }] }] }
    setup('/content/c1', { row: { ...baseRow, draft } })
    const outline = await screen.findByRole('navigation', { name: text.course.chapters })
    await user.click(within(outline).getByRole('button', { name: /^Bài 1 · Bài một/ }))
    expect(primaryButtons().map((b) => b.textContent)).toEqual(['Gửi duyệt'])
  })

  it('names the browser tab after the course', async () => {
    setup('/content/c1', { row: { ...baseRow, draft: liveDraft } })
    await screen.findByRole('navigation', { name: text.course.chapters })
    await waitFor(() => expect(document.title).toBe('Khoá một · Bút Son'))
  })

  it('keeps half-typed text of a lesson when visiting other items and coming back', async () => {
    const user = userEvent.setup()
    setup('/content/c1', { row: { ...baseRow, draft: liveDraft } })
    const outline = await screen.findByRole('navigation', { name: text.course.chapters })
    await user.click(within(outline).getByRole('button', { name: /^Bài 2 · Bài mới/ }))
    await user.click(screen.getByRole('tab', { name: /^Câu mẫu/ }))
    await user.type(screen.getByLabelText('Câu mẫu (mỗi câu một dòng, chữ Hán)'), '我是学生。')
    await user.click(within(outline).getByRole('button', { name: /^Bài 1 · Bài đã xuất bản/ }))
    await user.click(within(outline).getByRole('button', { name: /Tổng quan khoá/ }))
    await user.click(within(outline).getByRole('button', { name: /^Bài 2 · Bài mới/ }))
    expect(screen.getByRole('tab', { name: /^Câu mẫu/ })).toHaveAttribute('aria-selected', 'true')
    // Lessons visited before stay mounted but hidden: the shown box is the one outside any hidden panel
    const shown = screen.getAllByLabelText('Câu mẫu (mỗi câu một dòng, chữ Hán)').filter((box) => box.closest('[hidden]') === null)
    expect(shown).toHaveLength(1)
    expect(shown[0]).toHaveValue('我是学生。')
  })

  it('has one primary button: Gửi duyệt', async () => {
    setup('/content/c1', { row: { ...baseRow, draft: liveDraft } })
    await screen.findByRole('navigation', { name: text.course.chapters })
    expect(primaryButtons().map((b) => b.textContent)).toEqual(['Gửi duyệt'])
  })

  it('opens on the course overview and opens a lesson from it', async () => {
    const user = userEvent.setup()
    setup('/content/c1', { row: { ...baseRow, draft: liveDraft } })
    const outline = await screen.findByRole('navigation', { name: text.course.chapters })
    expect(within(outline).getByRole('button', { name: /Tổng quan khoá/ })).toHaveAttribute('aria-current', 'true')
    await user.click(screen.getByRole('button', { name: /^Mở bài 2: Bài mới/ }))
    expect(await screen.findByLabelText('Tên bài (tiếng Việt)')).toHaveValue('Bài mới')
  })

  it('lists a word missing from the dictionary among the errors', async () => {
    const draft = {
      ...liveDraft,
      chapters: [{ ...liveDraft.chapters[0], lessons: [{ ...lesson('l1', 'Bài một'), words: ['word:zzz'] }] }],
    }
    setup('/content/c1', { row: { ...baseRow, draft } })
    expect(await screen.findByText(/"word:zzz" không có trong từ điển/)).toBeInTheDocument()
  })
})

describe('CourseEditorPage header and outline', () => {
  const draft = { ...liveDraft, chapters: [{ ...liveDraft.chapters[0], lessons: [{ ...lesson('l1', 'Bài một'), words: ['word:我'] }, lesson('l2', 'Bài hai')] }] }

  it('shows progress, and keeps Duyệt and the way back in the more menu', async () => {
    const user = userEvent.setup()
    setup('/content/c1', { row: { ...baseRow, draft } })
    await screen.findByRole('navigation', { name: text.course.chapters })
    const bar = screen.getByRole('progressbar', { name: '1/2 bài sẵn sàng' })
    expect(bar).toHaveAttribute('value', '1')
    expect(bar).toHaveAttribute('max', '2')
    expect(screen.getByText('1/2 bài sẵn sàng')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: text.topicSet.back })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Thêm thao tác' }))
    const menu = screen.getByRole('menu')
    expect(within(menu).getByRole('menuitem', { name: text.topicSet.back })).toBeInTheDocument()
    expect(primaryButtons().map((b) => b.textContent)).toEqual(['Gửi duyệt'])
  })

  it('shows no progress bar for a course without lessons', async () => {
    setup('/content/c1')
    await screen.findByRole('navigation', { name: text.course.chapters })
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument()
  })

  describe('a course loaded from a file', () => {
    const load = async (data: string) => {
      const { fake } = setup('/content/c1', { row: { ...baseRow, draft: liveDraft } })
      await screen.findByRole('navigation', { name: text.course.chapters })
      await userEvent.setup().upload(screen.getByLabelText(text.course.loadFile), new File([data], 'khoa.json', { type: 'application/json' }))
      return fake
    }
    const other = { ...liveDraft, chapters: [{ id: 'ch9', title: { vi: 'Chương từ file' }, lessons: [lesson('l9', 'Bài từ file')] }] }

    it('takes the place of the draft on the screen, and is saved only when asked', async () => {
      const fake = await load(JSON.stringify(other))
      expect(await screen.findByText(text.course.loadedFile(1))).toBeInTheDocument()
      expect(screen.getAllByText(/Chương từ file/).length).toBeGreaterThan(0)
      expect(screen.queryByText(/Chương A/)).not.toBeInTheDocument()
      expect(rpcCalls(fake.calls, 'save_content')).toHaveLength(0)
      await userEvent.setup().click(screen.getByRole('button', { name: text.topicSet.save }))
      await waitFor(() => expect(rpcCalls(fake.calls, 'save_content')).toHaveLength(1))
      expect(rpcCalls(fake.calls, 'save_content')[0]!.args).toMatchObject({ p_draft: { chapters: [{ id: 'ch9' }] } })
    })

    it.each([
      ['not JSON', 'xin chào', text.course.fileUnreadable],
      ['no course', '{"a":1}', text.course.fileUnreadable],
      ['another language', JSON.stringify({ ...other, language: 'ko' }), text.course.fileOtherLanguage],
    ])('%s changes nothing', async (_, data, message) => {
      await load(data)
      expect(await screen.findByText(message)).toBeInTheDocument()
      expect(screen.getAllByText(/Chương A/).length).toBeGreaterThan(0)
    })
  })

  it('offers Duyệt only inside the menu, for an admin', async () => {
    const user = userEvent.setup()
    const fake = createFakeSupabase({
      session: { userId: 'me', email: 'me@example.com' },
      role: 'admin',
      tables: { content: [{ ...baseRow, draft, status: 'in_review' }], content_published: [], content_revisions: [] },
    })
    renderAdmin('/content/c1', fake)
    await screen.findByRole('navigation', { name: text.course.chapters })
    expect(screen.queryByRole('link', { name: text.topicSet.review })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Thêm thao tác' }))
    expect(within(screen.getByRole('menu')).getByRole('menuitem', { name: text.topicSet.review })).toBeInTheDocument()
  })

  it('puts a lesson on one line with its full title and a status read by screen readers', async () => {
    setup('/content/c1', { row: { ...baseRow, draft } })
    const outline = await screen.findByRole('navigation', { name: text.course.chapters })
    const second = within(outline).getByRole('button', { name: /Bài 2 · Bài hai/ })
    expect(second).toHaveAttribute('title', 'Bài 2 · Bài hai')
    const label = within(second).getByText('Bài 2 · Bài hai')
    expect(label).toHaveClass('truncate')
    expect(label).not.toContainHTML('●')
    expect(second).toHaveTextContent('Còn lỗi')
    const first = within(outline).getByRole('button', { name: /Bài 1 · Bài một/ })
    expect(first).toHaveTextContent('Sẵn sàng')
    // The ink tokens: the plain status tokens are the pale badge fills
    expect(within(second).getByText('●')).toHaveClass('text-status-changes-ink')
    expect(within(first).getByText('●')).toHaveClass('text-status-published-ink')
  })

  it('still reaches the row tools by Tab', async () => {
    const user = userEvent.setup()
    setup('/content/c1', { row: { ...baseRow, draft } })
    const outline = await screen.findByRole('navigation', { name: text.course.chapters })
    await user.click(within(outline).getByRole('button', { name: /Bài 2 · Bài hai/ }))
    await user.tab()
    expect(within(outline).getByRole('button', { name: 'Lên Bài hai' })).toHaveFocus()
    expect(within(outline).getByRole('button', { name: 'Lên Bài hai' }).parentElement).toHaveClass('opacity-0', 'group-focus-within:opacity-100')
  })
})

describe('CourseEditorPage PDF import', () => {
  it('offers a secondary import button on a draft and opens the dialog', async () => {
    const user = userEvent.setup()
    setup('/content/c1')
    const button = await screen.findByRole('button', { name: 'Nhập từ PDF' })
    expect(button).toHaveAttribute('data-variant', 'secondary')
    expect(primaryButtons().map((b) => b.textContent)).toEqual(['Gửi duyệt'])
    await user.click(button)
    expect(screen.getByRole('dialog', { name: 'Nhập từ PDF' })).toBeInTheDocument()
  })

  it('hides the import button while the course is in review', async () => {
    setup('/content/c1', { row: { ...baseRow, status: 'in_review' } })
    await screen.findByLabelText('Tên khoá học (tiếng Việt)')
    expect(screen.queryByRole('button', { name: 'Nhập từ PDF' })).not.toBeInTheDocument()
  })

  it('saves each imported lesson with the latest updated_at', async () => {
    const user = userEvent.setup()
    let n = 0
    const { fake } = setup('/content/c1', {
      rpc: { save_content: (args) => ({ data: { ...baseRow, draft: (args as { p_draft: unknown }).p_draft, updated_at: `2026-12-05T10:0${++n}:00.000001+00:00` } }) },
    })
    await user.click(await screen.findByRole('button', { name: 'Nhập từ PDF' }))
    await user.click(screen.getByRole('button', { name: 'build two' }))
    await waitFor(() => expect(rpcCalls(fake.calls, 'save_content')).toHaveLength(2))
    const [first, second] = rpcCalls(fake.calls, 'save_content').map((c) => c.args as { p_expected_updated_at: string; p_draft: CourseContent })
    expect(first!.p_expected_updated_at).toBe(LOADED_AT)
    expect(second!.p_expected_updated_at).toBe('2026-12-05T10:01:00.000001+00:00')
    expect(second!.p_draft.chapters.map((c) => c.id)).toEqual(['n1', 'n2'])
  })

  it('saves the draft after each AI batch, so a reload keeps what was filled', async () => {
    const user = userEvent.setup()
    const sentence = { words: [{ text: '你好' }], translation: { vi: '' } }
    const draft = { ...liveDraft, chapters: [{ ...liveDraft.chapters[0]!, lessons: [{ ...lesson('l1', 'Một'), sentences: [sentence] }] }] }
    const { fake } = setup('/content/c1', { row: { ...baseRow, draft } })
    fake.functions.invoke = (async (_n: string, o: { body: { items: { id: string }[] } }) => ({
      data: { items: o.body.items.map((i) => ({ id: i.id, vi: 'Xin chào' })) },
    })) as typeof fake.functions.invoke
    await user.click(await screen.findByRole('button', { name: 'AI hoàn thiện nội dung' }))
    await waitFor(() => expect(rpcCalls(fake.calls, 'save_content')).toHaveLength(1))
    const saved = rpcCalls(fake.calls, 'save_content')[0]!.args as { p_draft: CourseContent }
    expect(saved.p_draft.chapters[0]!.lessons[0]!.sentences[0]!.translation.vi).toBe('Xin chào')
  })

  it('shows the conflict and stops on a stale save', async () => {
    const user = userEvent.setup()
    const { fake } = setup('/content/c1', { rpc: { save_content: () => ({ error: { code: 'PT409', message: 'conflict' } }) } })
    await user.click(await screen.findByRole('button', { name: 'Nhập từ PDF' }))
    await user.click(screen.getByRole('button', { name: 'build two' }))
    expect(await screen.findByText('Nội dung vừa được người khác sửa. Tải lại để tiếp tục.')).toBeInTheDocument()
    expect(rpcCalls(fake.calls, 'save_content')).toHaveLength(1)
  })

  it('rolls the lesson back when saving fails for another reason', async () => {
    const user = userEvent.setup()
    const { fake } = setup('/content/c1', { rpc: { save_content: () => ({ error: { code: 'XX000', message: 'boom' } }) } })
    await user.click(await screen.findByRole('button', { name: 'Nhập từ PDF' }))
    await user.click(screen.getByRole('button', { name: 'build two' }))
    await waitFor(() => expect(rpcCalls(fake.calls, 'save_content')).toHaveLength(1))
    await new Promise((r) => setTimeout(r, 20))
    expect(screen.queryByText('n1')).not.toBeInTheDocument()
  })

  it('disables saving and submitting while an import builds', async () => {
    const user = userEvent.setup()
    setup('/content/c1')
    await user.click(await screen.findByRole('button', { name: 'Nhập từ PDF' }))
    await user.click(screen.getByRole('button', { name: 'start building' }))
    expect(screen.getByRole('button', { name: 'Lưu nháp' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Gửi duyệt' })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'stop building' }))
    expect(screen.getByRole('button', { name: 'Lưu nháp' })).toBeEnabled()
  })

  it('only suggests a source when the source is empty', async () => {
    const user = userEvent.setup()
    setup('/content/c1')
    await user.click(await screen.findByRole('button', { name: 'Nhập từ PDF' }))
    await user.click(screen.getByRole('button', { name: 'suggest' }))
    expect(screen.getByDisplayValue('Sách A')).toBeInTheDocument()
  })
})

describe('CourseEditorPage review items', () => {
  afterEach(() => localStorage.clear())

  it('shows review items when the build stops, not one lesson late', async () => {
    const user = userEvent.setup()
    const draft = { ...liveDraft, chapters: [{ ...liveDraft.chapters[0], lessons: [{ ...lesson('l1', 'Bài một'), words: ['word:我'] }] }] }
    setup('/content/c1', { row: { ...baseRow, draft } })
    await user.click(await screen.findByRole('button', { name: 'Nhập từ PDF' }))
    expect(screen.queryByText(/^1 cần xem$/)).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'finish with review' }))
    expect(await screen.findByText(/^1 cần xem$/)).toBeInTheDocument()
  })

  it('shows when the draft was last saved, and updates it after saving', async () => {
    const user = userEvent.setup()
    setup('/content/c1')
    const at = (iso: string) => text.course.savedAt(new Intl.DateTimeFormat('vi-VN', { hour: '2-digit', minute: '2-digit' }).format(new Date(iso)))
    expect(await screen.findByText(at(LOADED_AT))).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Lưu nháp' }))
    expect(await screen.findByText(at(SAVED_AT))).toBeInTheDocument()
  })

  it('turns a lesson ready once its last review item is marked seen', async () => {
    const user = userEvent.setup()
    const item = { lessonId: 'l1', kind: 'missing_word', detail: 'xyz' }
    const key = `vividhanzi-admin:pdf-import:c1:f.pdf:1:1`
    localStorage.setItem(
      key,
      JSON.stringify({ fingerprint: 'f.pdf:1:1', outline: { chapters: [], skipped: [], pageCount: 1 }, built: {}, chapters: {}, review: [item], seen: [] }),
    )
    const draft = { ...liveDraft, chapters: [{ ...liveDraft.chapters[0], lessons: [{ ...lesson('l1', 'Bài một'), words: ['word:我'] }] }] }
    setup('/content/c1', { row: { ...baseRow, draft } })
    expect(await screen.findByText(/^1 cần xem$/)).toBeInTheDocument()
    await user.click(screen.getByRole('checkbox', { name: /Từ "xyz" không có trong từ điển/ }))
    expect((await screen.findAllByText('Sẵn sàng')).length).toBeGreaterThan(0)
    expect(screen.getByRole('progressbar')).toHaveAttribute('value', '1')
    expect(JSON.parse(localStorage.getItem(key)!).seen).toEqual(['l1:missing_word:xyz'])
  })

  it('attaches an existing grammar note to every lesson of a point, saves and hides the point', async () => {
    const user = userEvent.setup()
    const items = ['l1', 'l2'].map((lessonId) => ({ lessonId, kind: 'unmatched_grammar', detail: 'Câu hỏi 吗' }))
    const key = 'vividhanzi-admin:pdf-import:c1:f.pdf:1:1'
    localStorage.setItem(
      key,
      JSON.stringify({ fingerprint: 'f.pdf:1:1', outline: { chapters: [], skipped: [], pageCount: 1 }, built: {}, chapters: {}, review: items, seen: [] }),
    )
    const { fake } = setup('/content/c1', { row: { ...baseRow, draft: liveDraft } })
    const slug = grammarPoints[0]!.id
    await user.selectOptions(await screen.findByRole('combobox', { name: 'Ghi chú có sẵn cho ngữ pháp "Câu hỏi 吗"' }), slug)
    await user.click(screen.getByRole('button', { name: 'Gắn vào 2 bài' }))
    await waitFor(() => expect(rpcCalls(fake.calls, 'save_content')).toHaveLength(1))
    const saved = rpcCalls(fake.calls, 'save_content')[0]!.args as { p_draft: CourseContent }
    expect(saved.p_draft.chapters[0]!.lessons.map((l) => l.grammar)).toEqual([[slug], [slug]])
    await waitFor(() => expect(screen.queryByText(text.course.checks.grammarTitle(1))).not.toBeInTheDocument())
    expect(JSON.parse(localStorage.getItem(key)!).seen).toHaveLength(2)
  })

  it('fixes uncertain pinyin with the AI, saves it and hides the item', async () => {
    const user = userEvent.setup()
    const item = { lessonId: 'l1', kind: 'uncertain_pinyin', detail: '长' }
    const key = 'vividhanzi-admin:pdf-import:c1:f.pdf:1:1'
    localStorage.setItem(
      key,
      JSON.stringify({ fingerprint: 'f.pdf:1:1', outline: { chapters: [], skipped: [], pageCount: 1 }, built: {}, chapters: {}, review: [item], seen: [] }),
    )
    const sentence = { words: [{ text: '长', pinyin: 'cháng' }, { text: '大', pinyin: 'dà' }], translation: { vi: 'lớn' } }
    const draft = { ...liveDraft, chapters: [{ ...liveDraft.chapters[0], lessons: [{ ...lesson('l1', 'Bài một'), sentences: [sentence] }] }] }
    const { fake } = setup('/content/c1', { row: { ...baseRow, draft } })
    fake.functions.invoke = (async (_n: string, o: { body: { kind: string; items: { id: string }[] } }) => ({
      data: { items: o.body.items.map((i) => ({ id: i.id, pinyin: 'zhǎng' })) },
    })) as typeof fake.functions.invoke
    await user.click(await screen.findByRole('button', { name: text.course.checks.aiPinyin(1) }))
    await waitFor(() => expect(rpcCalls(fake.calls, 'save_content')).toHaveLength(1))
    const saved = rpcCalls(fake.calls, 'save_content')[0]!.args as { p_draft: CourseContent }
    expect(saved.p_draft.chapters[0]!.lessons[0]!.sentences[0]!.words[0]!.pinyin).toBe('zhǎng')
    await waitFor(() => expect(JSON.parse(localStorage.getItem(key)!).seen).toEqual(['l1:uncertain_pinyin:长']))
    expect(screen.queryByRole('button', { name: /AI sửa pinyin/ })).not.toBeInTheDocument()
    // The last item went seen mid-run, yet the end toast still shows
    expect(await within(screen.getByRole('status', { name: text.toast.successRegion })).findByText(text.course.checks.aiPinyinDone(1, 1))).toBeInTheDocument()
  })

  describe('AI grammar notes', () => {
    const reply = { slug: 'ma-hoi', word: '吗', pinyin: 'mā', title: 'Câu hỏi 吗', pattern: 'S + 吗', explanation: 'Giải thích', examples: [{ zh: '你好吗', vi: 'Khoẻ không' }] }
    const seedPoints = (details: string[]) => {
      const key = 'vividhanzi-admin:pdf-import:c1:f.pdf:1:1'
      const review = details.map((detail) => ({ lessonId: 'l1', kind: 'unmatched_grammar', detail }))
      localStorage.setItem(
        key,
        JSON.stringify({ fingerprint: 'f.pdf:1:1', outline: { chapters: [], skipped: [], pageCount: 1 }, built: {}, chapters: {}, review, seen: [] }),
      )
      return key
    }
    const limit = () => ({ error: { context: new Response(JSON.stringify({ error: 'daily_limit' }), { status: 429 }) } })

    it('creates a draft note, attaches it to the lessons and hides the point', async () => {
      const user = userEvent.setup()
      const key = seedPoints(['Câu hỏi 吗'])
      const { fake } = setup('/content/c1', { row: { ...baseRow, draft: liveDraft } })
      fake.functions.invoke = (async () => ({ data: { note: reply } })) as unknown as typeof fake.functions.invoke
      await user.click(await screen.findByRole('button', { name: text.course.checks.aiGrammarLabel('Câu hỏi 吗') }))
      await waitFor(() => expect(rpcCalls(fake.calls, 'save_content')).toHaveLength(1))
      expect(rpcCalls(fake.calls, 'create_content')[0]!.args).toMatchObject({ p_kind: 'grammar', p_slug: 'ma-hoi', p_draft: { word: '吗', pinyin: 'ma' } })
      const saved = rpcCalls(fake.calls, 'save_content')[0]!.args as { p_draft: CourseContent }
      expect(saved.p_draft.chapters[0]!.lessons[0]!.grammar).toEqual(['ma-hoi'])
      await waitFor(() => expect(JSON.parse(localStorage.getItem(key)!).seen).toEqual(['l1:unmatched_grammar:Câu hỏi 吗']))
      expect(await screen.findByText(text.course.checks.aiGrammarDone(1))).toBeInTheDocument()
    })

    it('retries with -2 when the slug is taken', async () => {
      const user = userEvent.setup()
      seedPoints(['Câu hỏi 吗'])
      let n = 0
      const { fake } = setup('/content/c1', {
        row: { ...baseRow, draft: liveDraft },
        rpc: { create_content: () => (n++ === 0 ? { error: { code: '23505', message: 'duplicate key value' } } : { data: baseRow }) },
      })
      fake.functions.invoke = (async () => ({ data: { note: reply } })) as unknown as typeof fake.functions.invoke
      await user.click(await screen.findByRole('button', { name: text.course.checks.aiGrammarLabel('Câu hỏi 吗') }))
      await waitFor(() => expect(rpcCalls(fake.calls, 'save_content')).toHaveLength(1))
      expect(rpcCalls(fake.calls, 'create_content').map((c) => (c.args as { p_slug: string }).p_slug)).toEqual(['ma-hoi', 'ma-hoi-2'])
      const saved = rpcCalls(fake.calls, 'save_content')[0]!.args as { p_draft: CourseContent }
      expect(saved.p_draft.chapters[0]!.lessons[0]!.grammar).toEqual(['ma-hoi-2'])
    })

    it('stops the all-points run on daily_limit', async () => {
      const user = userEvent.setup()
      seedPoints(['Điểm A', 'Điểm B'])
      const { fake } = setup('/content/c1', { row: { ...baseRow, draft: liveDraft } })
      let calls = 0
      fake.functions.invoke = (async () => (calls++ === 0 ? { data: { note: reply } } : limit())) as unknown as typeof fake.functions.invoke
      await user.click(await screen.findByRole('button', { name: text.course.checks.aiGrammarAll(2) }))
      expect(await screen.findByText(text.ai.errors.daily_limit)).toBeInTheDocument()
      expect(calls).toBe(2)
      expect(rpcCalls(fake.calls, 'create_content')).toHaveLength(1)
      expect(screen.getByText(text.course.checks.aiGrammarDone(1))).toBeInTheDocument()
    })
  })

  describe('AI runs safety', () => {
    const note = { slug: 'ma-hoi', word: '吗', pinyin: 'mā', title: 'Câu hỏi 吗', pattern: 'S + 吗', explanation: 'G', examples: [{ zh: '你好吗', vi: 'K' }] }
    const seed = (review: { lessonId: string; kind: string; detail: string }[]) =>
      localStorage.setItem(
        'vividhanzi-admin:pdf-import:c1:f.pdf:1:1',
        JSON.stringify({ fingerprint: 'f.pdf:1:1', outline: { chapters: [], skipped: [], pageCount: 1 }, built: {}, chapters: {}, review, seen: [] }),
      )
    const points = (...d: string[]) => d.map((detail) => ({ lessonId: 'l1', kind: 'unmatched_grammar', detail }))
    const fail = (code: string) => ({ error: { context: new Response(JSON.stringify({ error: code }), { status: 500 }) } })
    const invoke = (fake: { functions: { invoke: unknown } }, fn: () => unknown) => {
      fake.functions.invoke = (async () => fn()) as unknown as typeof fake.functions.invoke
    }

    it('stops the run on a create failure that is not a duplicate', async () => {
      const user = userEvent.setup()
      seed(points('A', 'B'))
      let calls = 0
      const { fake } = setup('/content/c1', {
        row: { ...baseRow, draft: liveDraft },
        rpc: { create_content: () => ({ error: { code: '42501', message: 'forbidden' } }) },
      })
      invoke(fake, () => (calls++, { data: { note } }))
      await user.click(await screen.findByRole('button', { name: text.course.checks.aiGrammarAll(2) }))
      expect(await screen.findByText(text.error)).toBeInTheDocument()
      expect(calls).toBe(1)
    })

    it('skips a point on a server_error and goes on', async () => {
      const user = userEvent.setup()
      seed(points('A', 'B'))
      let calls = 0
      const { fake } = setup('/content/c1', { row: { ...baseRow, draft: liveDraft } })
      invoke(fake, () => (calls++ === 0 ? fail('server_error') : { data: { note } }))
      await user.click(await screen.findByRole('button', { name: text.course.checks.aiGrammarAll(2) }))
      expect(await screen.findByText(text.course.checks.aiGrammarDone(1))).toBeInTheDocument()
      expect(calls).toBe(2)
    })

    it('never uses a built-in note id as the slug', async () => {
      const user = userEvent.setup()
      seed(points('A'))
      const { fake } = setup('/content/c1', { row: { ...baseRow, draft: liveDraft } })
      invoke(fake, () => ({ data: { note: { ...note, slug: grammarPoints[0]!.id } } }))
      await user.click(await screen.findByRole('button', { name: text.course.checks.aiGrammarLabel('A') }))
      await waitFor(() => expect(rpcCalls(fake.calls, 'save_content')).toHaveLength(1))
      expect(rpcCalls(fake.calls, 'create_content').map((c) => (c.args as { p_slug: string }).p_slug)).toEqual([`${grammarPoints[0]!.id}-2`])
    })

    it('disables the other AI buttons while the grammar run is going', async () => {
      const user = userEvent.setup()
      seed([...points('A'), { lessonId: 'l1', kind: 'uncertain_pinyin', detail: '长' }])
      const sentence = { words: [{ text: '长', pinyin: 'cháng' }], translation: { vi: '' } }
      const draft = { ...liveDraft, chapters: [{ ...liveDraft.chapters[0], lessons: [{ ...lesson('l1', 'Bài một'), sentences: [sentence] }] }] }
      const { fake } = setup('/content/c1', { row: { ...baseRow, draft } })
      let release: (v: unknown) => void = () => {}
      invoke(fake, () => new Promise((r) => (release = r)))
      const pinyin = await screen.findByRole('button', { name: text.course.checks.aiPinyin(1) })
      const fill = screen.getByRole('button', { name: text.ai.fillButton })
      expect(fill).toBeEnabled()
      await user.click(screen.getByRole('button', { name: text.course.checks.aiGrammarLabel('A') }))
      expect(pinyin).toBeDisabled()
      expect(fill).toBeDisabled()
      release({ data: { note } })
      await screen.findByText(text.course.checks.aiGrammarDone(1))
    })
  })

  it('opens a review item at its word, in the sentences tab', async () => {
    const user = userEvent.setup()
    const item = { lessonId: 'l1', kind: 'uncertain_pinyin', detail: '好' }
    localStorage.setItem(
      'vividhanzi-admin:pdf-import:c1:f.pdf:1:1',
      JSON.stringify({ fingerprint: 'f.pdf:1:1', outline: { chapters: [], skipped: [], pageCount: 1 }, built: {}, chapters: {}, review: [item], seen: [] }),
    )
    const sentence = { words: [{ text: '你', pinyin: 'nǐ' }, { text: '好', pinyin: 'hǎo' }], translation: { vi: 'chào' } }
    const draft = { ...liveDraft, chapters: [{ ...liveDraft.chapters[0], lessons: [{ ...lesson('l1', 'Bài một'), sentences: [sentence] }] }] }
    setup('/content/c1', { row: { ...baseRow, draft } })
    await user.click(await screen.findByRole('button', { name: 'Cần kiểm tra pinyin: 好' }))
    const editor = await screen.findByRole('region', { name: text.course.lessonEditor })
    expect(within(editor).getByRole('tab', { name: /Câu mẫu/ })).toHaveAttribute('aria-selected', 'true')
    await waitFor(() => expect(within(editor).getByRole('button', { name: '好' })).toHaveFocus())
  })
})

describe('CourseEditorPage delete', () => {
  const menuItems = async (user: ReturnType<typeof userEvent.setup>) => {
    await screen.findByRole('navigation', { name: text.course.chapters })
    await user.click(screen.getByRole('button', { name: 'Thêm thao tác' }))
    return within(screen.getByRole('menu'))
  }

  it('deletes a never-published draft of its author and returns to the list', async () => {
    const user = userEvent.setup()
    const { fake } = setup('/content/c1', { rpc: { delete_content: () => ({ data: null }) } })
    const menu = await menuItems(user)
    await user.click(menu.getByRole('menuitem', { name: text.deleteContent.menuItem }))
    await user.type(screen.getByLabelText(text.deleteContent.typeSlug('hsk1')), 'hsk1')
    await user.click(screen.getByRole('button', { name: text.deleteContent.confirm }))
    await waitFor(() => expect(rpcCalls(fake.calls, 'delete_content')).toHaveLength(1))
    expect(rpcCalls(fake.calls, 'delete_content')[0]!.args).toEqual({ p_id: 'c1', p_expected_updated_at: LOADED_AT })
    await waitFor(() => expect(screen.queryByRole('navigation', { name: text.course.chapters })).not.toBeInTheDocument())
    expect(within(screen.getByRole('status', { name: text.toast.successRegion })).getByText(text.deleteContent.deleted('hsk1'))).toBeInTheDocument()
  })

  it('has no delete item once the course was published', async () => {
    const user = userEvent.setup()
    setup('/content/c1', { published: [{ content_id: 'c1', version: 1, data: liveDraft, published_at: LOADED_AT }] })
    const menu = await menuItems(user)
    expect(menu.queryByRole('menuitem', { name: text.deleteContent.menuItem })).not.toBeInTheDocument()
  })

  it('tells another teacher only the author can edit, and locks save and submit', async () => {
    setup('/content/c1', { row: { ...baseRow, author_id: 'someone-else' } })
    await screen.findByRole('button', { name: text.course.complete.button })
    expect(screen.getByText(text.editor.authorOnly)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: text.topicSet.save })).toBeDisabled()
    expect(screen.getByRole('button', { name: text.topicSet.submit })).toBeDisabled()
    expect(screen.getByRole('button', { name: text.course.complete.button })).toBeDisabled()
    expect(screen.queryByRole('button', { name: text.pdfImport.open })).not.toBeInTheDocument()
  })

  it('locks the check panel AI for another teacher', async () => {
    const draft = { ...liveDraft, chapters: [{ ...liveDraft.chapters[0]!, lessons: [{ ...lesson('l1', 'Bài'), sentences: [{ words: [{ text: '你好', pinyin: 'nǐ hǎo' }], translation: { vi: '' } }] }] }] }
    setup('/content/c1', { row: { ...baseRow, draft: draft as Record<string, unknown>, author_id: 'someone-else' } })
    expect(await screen.findByRole('button', { name: text.ai.fillButton })).toBeDisabled()
  })

  it('has no delete item for another teacher', async () => {
    const user = userEvent.setup()
    setup('/content/c1', { row: { ...baseRow, author_id: 'someone-else' } })
    const menu = await menuItems(user)
    expect(menu.queryByRole('menuitem', { name: text.deleteContent.menuItem })).not.toBeInTheDocument()
  })

  it('has no delete item while a PDF import builds', async () => {
    const user = userEvent.setup()
    setup('/content/c1')
    await user.click(await screen.findByRole('button', { name: 'Nhập từ PDF' }))
    await user.click(screen.getByRole('button', { name: 'start building' }))
    await user.click(screen.getByRole('button', { name: 'Thêm thao tác' }))
    expect(within(screen.getByRole('menu')).queryByRole('menuitem', { name: text.deleteContent.menuItem })).not.toBeInTheDocument()
  })
})

describe('CourseEditorPage AI completes the course', () => {
  afterEach(() => localStorage.clear())
  const t = text.course.complete
  const noteRow = { ...baseRow, id: 'n1', kind: 'grammar', slug: 'ma-hoi', draft: { word: '吗', title: { vi: 'Câu hỏi 吗' } } as Record<string, unknown> }
  const sentence = { words: [{ text: '你好' }], translation: { vi: '' } }
  const draft = { ...liveDraft, chapters: [{ ...liveDraft.chapters[0]!, lessons: [{ ...lesson('l1', 'Một'), grammar: ['ma-hoi'], sentences: [sentence] }] }] }
  const course = { ...baseRow, draft, source: 'Sách A' }
  const start = ({ courseRow = course, rpc = {} }: { courseRow?: Row; rpc?: FakeSupabaseOptions['rpc'] } = {}) => {
    const content: Row[] = [courseRow, noteRow]
    const rowOf = (id: unknown) => content.find((r) => r.id === id)!
    const fake = createFakeSupabase({
      session: { userId: 'me', email: 'me@example.com' },
      role: 'teacher',
      tables: { content, content_published: [], content_revisions: [] },
      rpc: {
        save_content: (args) => {
          const a = args as { p_id: string; p_draft: unknown; p_source: string; p_source_confirmed: boolean }
          return { data: { ...rowOf(a.p_id), draft: a.p_draft, source: a.p_source, source_confirmed: a.p_source_confirmed, updated_at: SAVED_AT } }
        },
        submit_content: (args) => ({ data: { ...rowOf((args as { p_id: string }).p_id), status: 'in_review' } }),
        create_content: (args) => {
          const a = args as { p_slug: string; p_draft: Record<string, unknown> }
          const created = { ...noteRow, id: `new-${a.p_slug}`, slug: a.p_slug, draft: a.p_draft }
          content.push(created)
          return { data: created }
        },
        ...rpc,
      },
    })
    renderAdmin('/content/c1', fake)
    return Object.assign(fake, { content })
  }
  // These runs are about the six older steps: no missing part or lecture is filled
  const noParts = async (user: ReturnType<typeof userEvent.setup>) => {
    const parts = await screen.findByRole('group', { name: t.partsLegend })
    for (const box of within(parts).queryAllByRole('checkbox')) if ((box as HTMLInputElement).checked) await user.click(box)
  }
  const go = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(await screen.findByRole('button', { name: t.button }))
    await noParts(user)
    await user.click(await screen.findByRole('checkbox', { name: t.confirm }))
    await user.click(screen.getByRole('button', { name: t.start }))
  }

  it('fills the blanks, then confirms and sends the course and its draft note for review', async () => {
    const user = userEvent.setup()
    const fake = start()
    const kinds: string[] = []
    fake.functions.invoke = (async (_n: string, o: { body: { kind: string; items?: { id: string }[]; units?: { id: string }[] } }) => {
      kinds.push(o.body.kind)
      if (o.body.kind === 'content_review') return { data: { results: o.body.units!.map((n) => ({ id: n.id, ok: true, issues: [] })) } }
      return { data: { items: o.body.items!.map((i) => ({ id: i.id, vi: 'Xin chào' })) } }
    }) as typeof fake.functions.invoke
    await go(user)
    expect(await screen.findByText(new RegExp(`✓ ${t.steps.submit}`))).toBeInTheDocument()
    // The course is read for mistakes, then its note
    expect(kinds).toEqual(['reading', 'content_review', 'content_review'])
    expect(screen.getByText(t.found(0))).toBeInTheDocument()
    const noteSave = rpcCalls(fake.calls, 'save_content').find((c) => (c.args as { p_id: string }).p_id === 'n1')!
    expect(noteSave.args).toMatchObject({ p_source: text.bulk.defaultSource, p_source_confirmed: true })
    const courseSaves = rpcCalls(fake.calls, 'save_content').filter((c) => (c.args as { p_id: string }).p_id === 'c1')
    expect(courseSaves.at(-1)!.args).toMatchObject({ p_source: 'Sách A', p_source_confirmed: true })
    expect(rpcCalls(fake.calls, 'submit_content').map((c) => (c.args as { p_id: string }).p_id)).toEqual(['c1', 'n1'])
  })

  it('shows what the AI found wrong under Kiểm tra, and sends the note but not the course', async () => {
    const user = userEvent.setup()
    const fake = start()
    fake.functions.invoke = (async (_n: string, o: { body: { kind: string; items?: { id: string }[]; units?: { id: string; kind: string }[] } }) =>
      o.body.kind === 'content_review'
        ? { data: { results: o.body.units!.map((n) => ({ id: n.id, ok: n.kind !== 'lesson', issues: n.kind === 'lesson' ? ['Đáp án 2 cũng đúng'] : [] })) } }
        : { data: { items: o.body.items!.map((i) => ({ id: i.id, vi: 'Xin chào' })) } }) as unknown as typeof fake.functions.invoke
    await go(user)
    expect(await screen.findByText(t.found(1))).toBeInTheDocument()
    expect(rpcCalls(fake.calls, 'submit_content').map((c) => (c.args as { p_id: string }).p_id)).toEqual(['n1'])
    await user.click(screen.getByRole('button', { name: t.close }))
    expect(screen.getByRole('button', { name: 'AI soát: Đáp án 2 cũng đúng' })).toBeInTheDocument()
  })

  it('stops on the daily limit while writing notes and sends nothing', async () => {
    const user = userEvent.setup()
    localStorage.setItem(
      'vividhanzi-admin:pdf-import:c1:f.pdf:1:1',
      JSON.stringify({ fingerprint: 'f.pdf:1:1', outline: { chapters: [], skipped: [], pageCount: 1 }, built: {}, chapters: {}, review: [{ lessonId: 'l1', kind: 'unmatched_grammar', detail: 'A' }], seen: [] }),
    )
    const fake = start()
    fake.functions.invoke = (async (_n: string, o: { body: { kind: string; items?: { id: string }[] } }) =>
      o.body.kind === 'grammar_note'
        ? { error: { context: new Response(JSON.stringify({ error: 'daily_limit' }), { status: 429 }) } }
        : { data: { items: o.body.items!.map((i) => ({ id: i.id, vi: 'Xin chào' })) } }) as unknown as typeof fake.functions.invoke
    await go(user)
    expect(await screen.findByText(/Hết lượt AI hôm nay/)).toBeInTheDocument()
    expect(rpcCalls(fake.calls, 'submit_content')).toHaveLength(0)
  })

  const seedReview = (review: { lessonId: string; kind: string; detail: string }[]) =>
    localStorage.setItem(
      'vividhanzi-admin:pdf-import:c1:f.pdf:1:1',
      JSON.stringify({ fingerprint: 'f.pdf:1:1', outline: { chapters: [], skipped: [], pageCount: 1 }, built: {}, chapters: {}, review, seen: [] }),
    )
  type Body = { kind: string; items?: { id: string }[]; units?: { id: string }[] }
  const answer = (body: Body) =>
    body.kind === 'content_review'
      ? { data: { results: body.units!.map((n) => ({ id: n.id, ok: true, issues: [] })) } }
      : body.kind === 'grammar_note'
        ? { data: { note: { slug: 'new-note', word: '吗', pinyin: 'mā', title: 'Câu hỏi 吗', pattern: 'S + 吗', explanation: 'G', examples: [{ zh: '你好吗', vi: 'K' }] } } }
        : body.kind === 'pinyin'
          ? { data: { items: body.items!.map((i) => ({ id: i.id, pinyin: 'zhǎng' })) } }
          : { data: { items: body.items!.map((i) => ({ id: i.id, vi: 'Xin chào' })) } }
  const onInvoke = (fake: { functions: { invoke: unknown } }, fn: (body: Body) => unknown) => {
    const kinds: string[] = []
    fake.functions.invoke = (async (_n: string, o: { body: Body }) => (kinds.push(o.body.kind), fn(o.body))) as unknown
    return kinds
  }
  // 51 words of uncertain pinyin: two batches of the pinyin step, and no blank to fill
  const hanzi = Array.from({ length: 51 }, (_, i) => String.fromCharCode(0x4e00 + i))
  const pinyinCourse = {
    ...course,
    draft: { ...liveDraft, chapters: [{ ...liveDraft.chapters[0]!, lessons: [{ ...lesson('l1', 'Một'), grammar: ['ma-hoi'], sentences: [{ words: hanzi.map((h) => ({ text: h, pinyin: 'a', meaning: { vi: 'm' } })), translation: { vi: 'x' } }] }] }] },
  }
  const submitted = (fake: { calls: FakeCall[] }) => rpcCalls(fake.calls, 'submit_content').map((c) => (c.args as { p_id: string }).p_id)

  it('stops between pinyin batches when asked', async () => {
    const user = userEvent.setup()
    seedReview(hanzi.map((detail) => ({ lessonId: 'l1', kind: 'uncertain_pinyin', detail })))
    const fake = start({ courseRow: pinyinCourse })
    let release: () => void = () => {}
    const kinds = onInvoke(fake, (body) => (body.kind === 'pinyin' && kinds.length === 1 ? new Promise((r) => (release = () => r(answer(body)))) : answer(body)))
    await go(user)
    await user.click(await screen.findByRole('button', { name: t.stop }))
    release()
    expect(await screen.findByText(t.stopped)).toBeInTheDocument()
    expect(kinds).toEqual(['pinyin'])
  })

  it('stops the run when the page is left: no more AI calls and nothing submitted', async () => {
    const user = userEvent.setup()
    seedReview(hanzi.map((detail) => ({ lessonId: 'l1', kind: 'uncertain_pinyin', detail })))
    const fake = start({ courseRow: pinyinCourse })
    let release: () => void = () => {}
    const kinds = onInvoke(fake, (body) => (body.kind === 'pinyin' && kinds.length === 1 ? new Promise((r) => (release = () => r(answer(body)))) : answer(body)))
    await go(user)
    await screen.findByRole('button', { name: t.stop })
    await waitFor(() => expect(kinds).toEqual(['pinyin']))
    cleanup() // unmounts the page, as in-app navigation does
    release()
    await new Promise((r) => setTimeout(r, 50))
    expect(kinds).toEqual(['pinyin'])
    expect(submitted(fake)).toEqual([])
  })

  it('stops the run when saving the pinyin fails, before any note or submit', async () => {
    const user = userEvent.setup()
    seedReview([...hanzi.slice(0, 1).map((detail) => ({ lessonId: 'l1', kind: 'uncertain_pinyin', detail })), { lessonId: 'l1', kind: 'unmatched_grammar', detail: 'A' }])
    const fake = start({ courseRow: pinyinCourse, rpc: { save_content: () => ({ error: { code: '42501', message: 'forbidden' } }) } })
    const kinds = onInvoke(fake, answer)
    await go(user)
    expect(await screen.findByText(t.error)).toBeInTheDocument()
    expect(kinds).toEqual(['pinyin'])
    expect(submitted(fake)).toEqual([])
  })

  it('sends only the notes listed when the dialog opened, and the notes this run wrote', async () => {
    const user = userEvent.setup()
    seedReview([{ lessonId: 'l1', kind: 'unmatched_grammar', detail: 'A' }])
    const draft = { ...course.draft, chapters: [{ ...liveDraft.chapters[0]!, lessons: [{ ...lesson('l1', 'Một'), grammar: ['ma-hoi', 'late'] }] }] }
    const fake = start({ courseRow: { ...course, draft } })
    onInvoke(fake, answer)
    await user.click(await screen.findByRole('button', { name: t.button }))
    await user.click(await screen.findByRole('checkbox', { name: t.confirm }))
    // A teacher's draft note shows up after the person ticked the list
    fake.content.push({ ...noteRow, id: 'late-id', slug: 'late' })
    await user.click(screen.getByRole('button', { name: t.start }))
    expect(await screen.findByText(new RegExp(`✓ ${t.steps.submit}`))).toBeInTheDocument()
    expect(submitted(fake).sort()).toEqual(['c1', 'n1', 'new-new-note'])
    expect(rpcCalls(fake.calls, 'save_content').some((c) => (c.args as { p_id: string }).p_id === 'late-id')).toBe(false)
  })

  it('starts one run on a double click', async () => {
    const user = userEvent.setup()
    const fake = start()
    const kinds = onInvoke(fake, answer)
    await user.click(await screen.findByRole('button', { name: t.button }))
    await user.click(await screen.findByRole('checkbox', { name: t.confirm }))
    const startButton = screen.getByRole('button', { name: t.start })
    fireEvent.click(startButton)
    fireEvent.click(startButton)
    expect(await screen.findByText(new RegExp(`✓ ${t.steps.submit}`))).toBeInTheDocument()
    expect(kinds.filter((k) => k === 'reading')).toHaveLength(1)
  })

  it('writes the sample sentences a Korean lesson lacks, keeps the rest, and notes it for the teacher', async () => {
    const user = userEvent.setup()
    const korean = { ...draft, language: 'ko', chapters: [{ id: 'ch1', title: { vi: 'Chương A' }, lessons: [{ ...lesson('l1', 'Hoa'), vocab: [{ text: '꽃', meaning: { vi: 'hoa' } }] }] }] }
    const fake = start({ courseRow: { ...course, draft: korean } })
    const bodies: Body[] = []
    onInvoke(fake, (body) => {
      bodies.push(body)
      return body.kind === 'course_lesson'
        ? { data: { lesson: { title: { vi: 'x' }, dialogueTitle: '', vocabulary: [], dialogue: [], sentences: [{ zh: '꽃이 예뻐요.', vi: 'Hoa đẹp.' }], grammar: [], grammarUnmatched: [], questions: [], problems: [] } } }
        : answer(body)
    })
    await user.click(await screen.findByRole('button', { name: t.button }))
    await noParts(user)
    await user.click(screen.getByRole('checkbox', { name: t.part.sentences(1) }))
    await user.click(screen.getByRole('checkbox', { name: t.confirm }))
    await user.click(screen.getByRole('button', { name: t.start }))
    expect(await screen.findByText(new RegExp(`✓ ${t.steps.parts}`))).toBeInTheDocument()
    expect(bodies[0]).toMatchObject({ kind: 'course_lesson', compose: true, language: 'ko' })
    const saved = rpcCalls(fake.calls, 'save_content').at(-1)!.args as { p_draft: { chapters: { lessons: { sentences: { words: unknown[] }[]; vocab: unknown[] }[] }[] } }
    const l1 = saved.p_draft.chapters[0]!.lessons[0]!
    expect(l1.sentences).toHaveLength(1)
    // Linked to the words the lesson already had
    expect(l1.sentences[0]!.words[0]).toEqual({ text: '꽃이', base: '꽃' })
    expect(l1.vocab).toEqual([{ text: '꽃', meaning: { vi: 'hoa' } }])
    expect(JSON.stringify(localStorage)).toContain('Bổ sung bởi AI (AI tự soạn, không theo sách): câu mẫu')
  })

  it('offers PDF import, AI completion and AI revision on a Korean course, and no preview yet', async () => {
    const user = userEvent.setup()
    const koDraft = { ...liveDraft, language: 'ko' }
    setup('/content/c1', { row: { ...baseRow, draft: koDraft, status: 'changes_requested', review_note: 'Câu 1 dịch sai' } as Row })
    await screen.findByRole('button', { name: text.topicSet.save })
    expect(screen.getByRole('button', { name: text.pdfImport.open })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: text.course.complete.button })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: text.course.revise.button })).toBeInTheDocument()
    // AI translation works for Korean (step 4b-1)
    expect(screen.getByRole('button', { name: text.ai.fillButton })).toBeInTheDocument()
    await user.click(screen.getByRole('tab', { name: text.editor.preview }))
    expect(screen.getByText(text.course.previewLater)).toBeVisible()
  })

  it('keeps them on a Chinese course', async () => {
    setup('/content/c1', { row: { ...baseRow, draft: liveDraft, status: 'changes_requested', review_note: 'Câu 1 dịch sai' } as Row })
    expect(await screen.findByRole('button', { name: text.pdfImport.open })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: text.course.complete.button })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: text.course.revise.button })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: text.ai.fillButton })).toBeInTheDocument()
  })

  // The info form starts open on a course with no title
  const openInfo = async (user: ReturnType<typeof userEvent.setup>) => {
    const edit = screen.queryByRole('button', { name: 'Sửa thông tin' })
    if (edit) await user.click(edit)
  }

  it('speaks of TOPIK, not HSK or PDF import, on a Korean course, and only offers Korean courses to finish first', async () => {
    const user = userEvent.setup()
    const other = (id: string, title: string, language?: string) => ({ ...baseRow, id, slug: id, draft: { ...liveDraft, title: { vi: title }, ...(language && { language }) } })
    setup('/content/c1', { row: { ...baseRow, draft: { ...emptyDraft, title: { vi: 'Nhập môn tiếng Hàn' }, language: 'ko' } }, others: [other('hsk2', 'Khoá HSK'), other('han2', 'Hàn hai', 'ko')] })
    // Korean courses import from PDF too (step 4b-2)
    expect(await screen.findByText('Khoá chưa có chương nào. Thêm chương ở cột bên trái, hoặc bấm "Nhập từ PDF".')).toBeInTheDocument()
    await openInfo(user)
    const level = screen.getByRole('combobox', { name: 'Cấp TOPIK' })
    expect(within(level).getByRole('option', { name: 'TOPIK 1' })).toBeInTheDocument()
    const select = screen.getByRole('combobox', { name: 'Phải học xong khoá nào trước?' })
    await within(select).findByRole('option', { name: 'Hàn hai' })
    expect(within(select).getAllByRole('option').map((o) => o.textContent)).toEqual(['Không cần', 'Hàn hai'])
  })

  it('keeps HSK and the PDF hint on a Chinese course', async () => {
    const user = userEvent.setup()
    setup('/content/c1', { row: { ...baseRow, draft: emptyDraft } })
    expect(await screen.findByText('Khoá chưa có chương nào. Thêm chương ở cột bên trái, hoặc bấm "Nhập từ PDF".')).toBeInTheDocument()
    await openInfo(user)
    expect(within(screen.getByRole('combobox', { name: 'Cấp HSK' })).getByRole('option', { name: 'HSK 1' })).toBeInTheDocument()
  })
})
