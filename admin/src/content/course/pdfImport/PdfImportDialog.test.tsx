import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { primaryButtons } from '../../../test/primaryButtons.ts'
import { AiFillError } from '../../../ai/aiApi.ts'
import { emptyCourse, type CourseContent } from '../../../../../src/features/content/course.ts'
import type { PdfBook } from './pdfPages.ts'

const readPdf = vi.fn()
const callCourseOutline = vi.fn()
const callCourseLesson = vi.fn()
vi.mock('./readPdf.ts', () => ({ readPdf: (file: File) => readPdf(file) }))
vi.mock('../../../ai/aiApi.ts', async (original) => ({
  ...(await original<typeof import('../../../ai/aiApi.ts')>()),
  callCourseOutline: (...args: unknown[]) => callCourseOutline(...args),
  callCourseLesson: (...args: unknown[]) => callCourseLesson(...args),
}))
// The dictionary and the pinyin engine are not under test here
vi.mock('../../../../../src/features/dictionary/dictionaryContext.ts', () => ({ useDictionaryStore: () => ({}) }))
vi.mock('../../reading/pinyinEngine.ts', () => ({ useAnnotate: () => ({ annotate: () => [], failed: false }) }))
vi.mock('./buildLesson.ts', async (original) => ({
  ...(await original<typeof import('./buildLesson.ts')>()),
  assembleLesson: async (reply: { title: { vi: string } }, { id }: { id: string }) => ({
    lesson: { id, title: reply.title, words: [], grammar: [], sentences: [], dialogue: null, questions: [] },
    review: [],
  }),
}))
// OCR: each page reads as one line of its own
const ocrClosed = vi.fn()
vi.mock('./ocr.ts', async (original) => ({
  ...(await original<typeof import('./ocr.ts')>()),
  ocrConcurrency: () => 1,
  openOcr: async () => ({ pageLines: async (n: number) => [`Trang ${n} sau OCR ${WORDS[(n - 1) % WORDS.length]}`], close: ocrClosed }),
}))
vi.mock('../../contentApi.ts', async (original) => ({ ...(await original<typeof import('../../contentApi.ts')>()), listContent: async () => [] }))

import { PdfImportDialog } from './PdfImportDialog.tsx'

const WORDS = 'alpha bravo charlie delta echo foxtrot golf hotel india juliet kilo lima mike november oscar papa quebec romeo sierra tango'.split(' ')
// Distinct per page: identical lines on many pages would be cleaned away as running headers
const textPage = (n: number) => [`Nội dung riêng ${WORDS[n - 1]} 汉语 của trang`]
const book = (pages: string[][]): PdfBook => ({ fileName: 'sach.pdf', title: '', author: '', pages, bookmarks: [] })
const outline = {
  chapters: [{ title: 'Chương một', lessons: [{ title: 'Bài một', from: 1, to: 4 }, { title: 'Bài hai', from: 5, to: 8 }] }],
  skipped: [{ title: 'Phụ lục', from: 5, to: 17 }],
}
const client = {} as never
const file = new File(['x'], 'sach.pdf', { type: 'application/pdf' })

// A course in memory: onLessonBuilt applies the append function to it, as the course editor does
let course: CourseContent
const onSourceSuggestion = vi.fn()
const onLessonBuilt = vi.fn(async (append: (c: CourseContent) => CourseContent) => {
  course = append(course)
})
const dialog = (open = true, onClose: () => void = () => {}) => (
  <PdfImportDialog client={client} contentId="c1" open={open} onClose={onClose} onSourceSuggestion={onSourceSuggestion} onLessonBuilt={onLessonBuilt} />
)
function renderDialog(props: { onClose?: () => void } = {}) {
  return render(dialog(true, props.onClose))
}
const lessonReply = (vi_: string) => ({ title: { vi: vi_ }, vocabulary: [], dialogueTitle: '', dialogue: [], sentences: [], grammar: [], grammarUnmatched: [], questions: [], problems: [] })
const choose = (user: ReturnType<typeof userEvent.setup>) => user.upload(screen.getByLabelText('Chọn file PDF giáo trình'), file)

beforeEach(() => {
  readPdf.mockReset().mockResolvedValue(book(Array.from({ length: 20 }, (_, i) => textPage(i + 1))))
  callCourseOutline.mockReset().mockResolvedValue(outline)
  callCourseLesson.mockReset().mockImplementation(async (_c, _t, title: string) => lessonReply(title))
  onSourceSuggestion.mockClear()
  onLessonBuilt.mockClear()
  course = emptyCourse()
  localStorage.clear()
})

describe('PdfImportDialog', () => {
  it('imports a second PDF into the same course without reloading', async () => {
    const user = userEvent.setup()
    renderDialog()
    await choose(user)
    await user.click(await screen.findByRole('button', { name: 'Dựng 2 bài đã chọn' }))
    expect(await screen.findByText('Đã dựng 2 bài.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Chọn file PDF khác' }))
    expect(screen.queryByText('Đã dựng 2 bài.')).not.toBeInTheDocument()
    readPdf.mockResolvedValueOnce({ ...book(Array.from({ length: 12 }, (_, i) => textPage(i + 1))), fileName: 'sach-2.pdf' })
    await user.upload(screen.getByLabelText('Chọn file PDF giáo trình'), new File(['yy'], 'sach-2.pdf', { type: 'application/pdf' }))
    expect(await screen.findByRole('dialog', { name: 'Nhập từ PDF — sach-2.pdf (12 trang)' })).toBeInTheDocument()
    expect(callCourseOutline).toHaveBeenCalledTimes(2)
    expect(screen.getByRole('button', { name: 'Dựng 2 bài đã chọn' })).toBeEnabled()
  })

  it('reads the file and shows the proposed outline', async () => {
    const user = userEvent.setup()
    renderDialog()
    await choose(user)
    expect(await screen.findByLabelText('Tên chương 1')).toHaveValue('Chương một')
    expect(screen.getByLabelText('Từ trang, Bài hai')).toHaveValue(5)
    expect(screen.getByLabelText('Đến trang, Bài hai')).toHaveValue(8)
    expect(screen.getByText('Đã chọn 2 bài')).toBeInTheDocument()
    expect(screen.getByText(/Phụ lục · trang 5–17/)).toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: 'Nhập từ PDF — sach.pdf (20 trang)' })).toBeInTheDocument()
    expect(callCourseOutline).toHaveBeenCalledTimes(1)
    expect(callCourseOutline.mock.calls[0]![2]).toBe(20)
  })

  it('keeps a "seen" mark written elsewhere while the dialog holds the record', async () => {
    const user = userEvent.setup()
    renderDialog()
    await choose(user)
    const name = await screen.findByLabelText('Tên chương 1')
    const key = `vividhanzi-admin:pdf-import:c1:${localStorage.key(0)!.split('c1:')[1]}`
    localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key)!), seen: ['l1:truncated:x'] }))
    await user.type(name, '!')
    await waitFor(() => expect(JSON.parse(localStorage.getItem(key)!).outline.chapters[0].title).toBe('Chương một!'))
    expect(JSON.parse(localStorage.getItem(key)!).seen).toEqual(['l1:truncated:x'])
  })

  it('takes a dropped PDF and refuses a dropped non-PDF', async () => {
    renderDialog()
    const zone = screen.getByText('Kéo thả file PDF vào đây, hoặc').closest('label')!
    fireEvent.drop(zone, { dataTransfer: { files: [new File(['x'], 'ghi-chu.txt', { type: 'text/plain' })] } })
    expect(await screen.findByText('File này không phải PDF.')).toBeInTheDocument()
    expect(readPdf).not.toHaveBeenCalled()
    fireEvent.drop(zone, { dataTransfer: { files: [file] } })
    expect(await screen.findByLabelText('Tên chương 1')).toHaveValue('Chương một')
    expect(readPdf).toHaveBeenCalledWith(file)
  })

  it('offers to read a scanned PDF, reads it in the browser, then outlines it from the recognised text', async () => {
    const user = userEvent.setup()
    readPdf.mockResolvedValue(book(Array.from({ length: 10 }, (_, i) => (i === 0 ? textPage(1) : []))))
    renderDialog()
    await choose(user)
    expect(await screen.findByText('PDF này là bản scan (không có lớp chữ). Hệ thống có thể nhận dạng chữ ngay trong trình duyệt.')).toBeInTheDocument()
    expect(callCourseOutline).not.toHaveBeenCalled()
    const steps = screen.getByRole('list', { name: 'Các bước nhập PDF' })
    expect(steps).toHaveTextContent('Đọc file PDF')
    expect(steps).toHaveTextContent('10 trang · bản scan')
    await user.click(screen.getByRole('button', { name: 'Nhận dạng chữ' }))
    await screen.findByRole('checkbox', { name: 'Bài một' })
    expect(steps).toHaveTextContent('Đã nhận dạng 10 trang')
    expect(callCourseOutline.mock.calls[0]![1]).toContain('Trang 2 sau OCR')
    expect(ocrClosed).toHaveBeenCalled()
  })

  it('shows each step and what it gave', async () => {
    const user = userEvent.setup()
    renderDialog()
    await choose(user)
    await screen.findByRole('checkbox', { name: 'Bài một' })
    const steps = screen.getByRole('list', { name: 'Các bước nhập PDF' })
    expect(steps).toHaveTextContent('Đọc file PDF')
    expect(steps).toHaveTextContent('20 trang')
    expect(steps).toHaveTextContent('Dựng dàn ý bằng AI')
    expect(steps).toHaveTextContent('1 chương · 2 bài')
    expect(steps).toHaveTextContent('Dựng bài')
    expect(steps).toHaveTextContent('Chọn bài rồi bấm Dựng')
    expect(steps).not.toHaveTextContent('Nhận dạng chữ')
  })

  it('warns about image pages but goes on', async () => {
    const user = userEvent.setup()
    readPdf.mockResolvedValue(book(Array.from({ length: 10 }, (_, i) => (i < 7 ? textPage(i + 1) : []))))
    renderDialog()
    await choose(user)
    expect(await screen.findByText('3 trang không có chữ (có thể là trang ảnh). Các trang này sẽ bị bỏ qua.')).toBeInTheDocument()
    await screen.findByLabelText('Tên chương 1')
  })

  it('shows an unreadable-file message', async () => {
    const user = userEvent.setup()
    readPdf.mockRejectedValue(new Error('unreadable_pdf'))
    renderDialog()
    await choose(user)
    expect(await screen.findByText('Không mở được file PDF này.')).toBeInTheDocument()
  })

  it('shows a too-big message for a PDF over 50 MB', async () => {
    const user = userEvent.setup()
    readPdf.mockRejectedValue(new Error('pdf_too_large'))
    renderDialog()
    await choose(user)
    expect(await screen.findByText('File PDF lớn quá 50 MB, chưa nhập được.')).toBeInTheDocument()
  })

  it('shows the daily-limit message and retries only the AI call', async () => {
    const user = userEvent.setup()
    callCourseOutline.mockRejectedValueOnce(new AiFillError('daily_limit'))
    renderDialog()
    await choose(user)
    expect(await screen.findByText('Đã hết lượt AI hôm nay.')).toBeInTheDocument()
    expect(screen.queryByLabelText('Tên chương 1')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Thử lại' }))
    expect(await screen.findByLabelText('Tên chương 1')).toBeInTheDocument()
    expect(callCourseOutline).toHaveBeenCalledTimes(2)
    expect(readPdf).toHaveBeenCalledTimes(1)
  })

  it('does not call AI after closing while reading', async () => {
    const user = userEvent.setup()
    let finish!: (b: PdfBook) => void
    readPdf.mockReturnValue(new Promise<PdfBook>((resolve) => (finish = resolve)))
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const view = render(dialog())
    await choose(user)
    expect(await screen.findByRole('status')).toHaveTextContent('Đang đọc PDF…')
    view.rerender(dialog(false))
    finish(book([textPage(1)]))
    await new Promise((r) => setTimeout(r, 20))
    expect(callCourseOutline).not.toHaveBeenCalled()
    expect(error).not.toHaveBeenCalled()
    error.mockRestore()
  })

  it('edits the outline', async () => {
    const user = userEvent.setup()
    renderDialog()
    await choose(user)
    await user.click(await screen.findByRole('checkbox', { name: 'Bài một' }))
    expect(screen.getByText('Đã chọn 1 bài')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Gộp với bài trên, Bài hai' }))
    expect(screen.queryByLabelText('Từ trang, Bài hai')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Đến trang, Bài một')).toHaveValue(8)
  })

  it('commits a page number on blur, and reverts an empty field', async () => {
    const user = userEvent.setup()
    renderDialog()
    await choose(user)
    const to = await screen.findByLabelText('Đến trang, Bài hai')
    await user.clear(to)
    expect(to).toHaveValue(null)
    await user.type(to, '12')
    await user.tab()
    expect(screen.getByLabelText('Từ trang, Bài hai')).toHaveValue(5)
    expect(screen.getByLabelText('Đến trang, Bài hai')).toHaveValue(12)
    await user.clear(screen.getByLabelText('Đến trang, Bài hai'))
    await user.tab()
    expect(screen.getByLabelText('Đến trang, Bài hai')).toHaveValue(12)
  })

  it('has the build button as the only primary button', async () => {
    const user = userEvent.setup()
    renderDialog()
    await choose(user)
    await screen.findByLabelText('Tên chương 1')
    expect(primaryButtons(screen.getByRole('dialog')).map((b) => b.textContent)).toEqual(['Dựng 2 bài đã chọn'])
  })

  it('builds the selected lessons one by one and saves after each', async () => {
    const user = userEvent.setup()
    renderDialog()
    await choose(user)
    await user.click(await screen.findByRole('button', { name: 'Dựng 2 bài đã chọn' }))
    expect(await screen.findByText('Đã dựng 2 bài.')).toBeInTheDocument()
    expect(callCourseLesson).toHaveBeenCalledTimes(2)
    expect(callCourseLesson.mock.calls[0]![1]).toContain('alpha')
    expect(callCourseLesson.mock.calls[0]![1]).toMatch(/^\[p1\]/)
    expect(callCourseLesson.mock.calls[1]![1]).toContain('echo')
    expect(onLessonBuilt).toHaveBeenCalledTimes(2)
    expect(course.chapters).toHaveLength(1)
    expect(course.chapters[0]!.title.vi).toBe('Chương một')
    expect(course.chapters[0]!.lessons.map((l) => l.title.vi)).toEqual(['Bài một', 'Bài hai'])
    expect(new Set(course.chapters[0]!.lessons.map((l) => l.id)).size).toBe(2)
    expect(screen.getAllByText('Đã dựng')).toHaveLength(2)
  })

  it('stops on the daily limit and resumes later without a new outline call', async () => {
    const user = userEvent.setup()
    callCourseLesson.mockResolvedValueOnce(lessonReply('Bài một')).mockRejectedValueOnce(new AiFillError('daily_limit'))
    const first = renderDialog()
    await choose(user)
    await user.click(await screen.findByRole('button', { name: 'Dựng 2 bài đã chọn' }))
    expect(await screen.findByText('Đã hết lượt AI hôm nay.')).toBeInTheDocument()
    expect(course.chapters[0]!.lessons).toHaveLength(1)
    first.unmount()

    renderDialog()
    await choose(user)
    await screen.findByLabelText('Tên chương 1')
    expect(callCourseOutline).toHaveBeenCalledTimes(1)
    expect(screen.getAllByText('Đã dựng')).toHaveLength(1)
    callCourseLesson.mockClear()
    await user.click(screen.getByRole('button', { name: 'Dựng 1 bài đã chọn' }))
    expect(await screen.findByText('Đã dựng 1 bài.')).toBeInTheDocument()
    expect(callCourseLesson).toHaveBeenCalledTimes(1)
    expect(callCourseLesson.mock.calls[0]![2]).toBe('Bài hai')
    expect(course.chapters).toHaveLength(1)
    expect(course.chapters[0]!.lessons).toHaveLength(2)
  })

  it('skips a lesson the AI could not read and goes on', async () => {
    const user = userEvent.setup()
    callCourseLesson.mockRejectedValueOnce(new AiFillError('provider_error')).mockResolvedValueOnce(lessonReply('Bài hai'))
    renderDialog()
    await choose(user)
    await user.click(await screen.findByRole('button', { name: 'Dựng 2 bài đã chọn' }))
    expect(await screen.findByText('Đã dựng 1 bài, 1 bài lỗi (bấm Dựng để thử lại).')).toBeInTheDocument()
    expect(course.chapters[0]!.lessons.map((l) => l.title.vi)).toEqual(['Bài hai'])
    expect(screen.getByRole('checkbox', { name: 'Bài một' })).toBeChecked()
    expect(screen.getByRole('button', { name: 'Dựng 1 bài đã chọn' })).toBeEnabled()
    expect(screen.getByText('Nếu một bài lỗi nhiều lần, thử chia nhỏ khoảng trang của bài đó.')).toBeInTheDocument()
  })

  it('stops after two lessons in a row fail, so no more calls are charged', async () => {
    const user = userEvent.setup()
    callCourseLesson.mockRejectedValue(new AiFillError('provider_error'))
    renderDialog()
    await choose(user)
    await user.click(await screen.findByRole('button', { name: 'Dựng 2 bài đã chọn' }))
    expect(await screen.findByText(/Hai bài liên tiếp bị AI trả lỗi nên đã dừng/)).toBeInTheDocument()
    expect(callCourseLesson).toHaveBeenCalledTimes(2)
    expect(course.chapters).toEqual([])
  })

  it('titles a built lesson after the outline row, not the AI title', async () => {
    const user = userEvent.setup()
    callCourseLesson.mockResolvedValue({ ...lessonReply('Tên do AI'), title: { vi: 'Tên do AI', en: 'AI name' } })
    renderDialog()
    await choose(user)
    fireEvent.change(await screen.findByLabelText('Tên bài, Bài một'), { target: { value: '  Tên mới ' } })
    fireEvent.change(screen.getByLabelText('Tên bài, Bài hai'), { target: { value: '' } })
    await user.click(screen.getByRole('button', { name: 'Dựng 2 bài đã chọn' }))
    expect(await screen.findByText('Đã dựng 2 bài.')).toBeInTheDocument()
    expect(course.chapters[0]!.lessons.map((l) => l.title)).toEqual([{ vi: 'Tên mới', en: 'AI name' }, { vi: 'Tên do AI', en: 'AI name' }])
  })

  it('keeps a paid outline when closed during the AI call', async () => {
    const user = userEvent.setup()
    let finish!: (o: typeof outline) => void
    callCourseOutline.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)))
    const view = render(dialog())
    await choose(user)
    await waitFor(() => expect(callCourseOutline).toHaveBeenCalledTimes(1))
    view.rerender(dialog(false))
    finish(outline)
    await new Promise((r) => setTimeout(r, 20))
    view.rerender(dialog(true))
    expect(await screen.findByLabelText('Tên chương 1')).toHaveValue('Chương một')
    expect(callCourseOutline).toHaveBeenCalledTimes(1)
  })

  it('reports when a build is running', async () => {
    const user = userEvent.setup()
    const onBuildingChange = vi.fn()
    let finish!: (reply: ReturnType<typeof lessonReply>) => void
    callCourseLesson.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)))
    render(<PdfImportDialog client={client} contentId="c1" open onClose={() => {}} onSourceSuggestion={onSourceSuggestion} onLessonBuilt={onLessonBuilt} onBuildingChange={onBuildingChange} />)
    await choose(user)
    await user.click(await screen.findByRole('button', { name: 'Dựng 2 bài đã chọn' }))
    await waitFor(() => expect(onBuildingChange).toHaveBeenLastCalledWith(true))
    finish(lessonReply('Bài một'))
    await screen.findByText('Đã dựng 2 bài.')
    // Reported by an effect just after the message shows
    await waitFor(() => expect(onBuildingChange).toHaveBeenLastCalledWith(false))
  })

  it('stops when saving fails', async () => {
    const user = userEvent.setup()
    onLessonBuilt.mockRejectedValueOnce(new Error('conflict'))
    renderDialog()
    await choose(user)
    await user.click(await screen.findByRole('button', { name: 'Dựng 2 bài đã chọn' }))
    expect(await screen.findByText('Không lưu được khoá học. Đóng hộp này và tải lại trang trước khi dựng tiếp.')).toBeInTheDocument()
    expect(callCourseLesson).toHaveBeenCalledTimes(1)
    expect(screen.queryByText('Đã dựng')).not.toBeInTheDocument()
  })

  it('keeps building through a close and reopen without asking the AI twice', async () => {
    const user = userEvent.setup()
    let finish!: (reply: ReturnType<typeof lessonReply>) => void
    callCourseLesson.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)))
    const view = renderDialog()
    await choose(user)
    await user.click(await screen.findByRole('button', { name: 'Dựng 2 bài đã chọn' }))
    await waitFor(() => expect(callCourseLesson).toHaveBeenCalledTimes(1))
    view.rerender(dialog(false))
    view.rerender(dialog(true))
    expect(await screen.findByText('Đang dựng bài 1/2: Bài một')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Dựng/ })).toBeDisabled()
    expect(callCourseLesson).toHaveBeenCalledTimes(1)
    finish(lessonReply('Bài một'))
    expect(await screen.findByText('Đã dựng 2 bài.')).toBeInTheDocument()
    expect(callCourseLesson).toHaveBeenCalledTimes(2)
    expect(course.chapters[0]!.lessons.map((l) => l.title.vi)).toEqual(['Bài một', 'Bài hai'])
  })

  it('stops after the lesson in hand when Dừng is pressed', async () => {
    const user = userEvent.setup()
    let finish!: (reply: ReturnType<typeof lessonReply>) => void
    callCourseLesson.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)))
    renderDialog()
    await choose(user)
    await user.click(await screen.findByRole('button', { name: 'Dựng 2 bài đã chọn' }))
    await user.click(await screen.findByRole('button', { name: 'Dừng' }))
    finish(lessonReply('Bài một'))
    expect(await screen.findByText('Đã dựng 1 bài.')).toBeInTheDocument()
    expect(callCourseLesson).toHaveBeenCalledTimes(1)
    expect(course.chapters[0]!.lessons).toHaveLength(1)
  })

  it('locks the controls of a built lesson', async () => {
    const user = userEvent.setup()
    callCourseLesson.mockResolvedValueOnce(lessonReply('Bài một')).mockRejectedValueOnce(new AiFillError('daily_limit'))
    renderDialog()
    await choose(user)
    await user.click(await screen.findByRole('button', { name: 'Dựng 2 bài đã chọn' }))
    await screen.findByText('Đã hết lượt AI hôm nay.')
    for (const name of ['Từ trang, Bài một', 'Đến trang, Bài một', 'Tên bài, Bài một']) expect(screen.getByLabelText(name)).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Xoá, Bài một' })).toBeDisabled()
    // An unbuilt lesson cannot be merged into a built one
    expect(screen.getByRole('button', { name: 'Gộp với bài trên, Bài hai' })).toBeDisabled()
    expect(screen.getByLabelText('Từ trang, Bài hai')).toBeEnabled()
  })

  it('suggests the source from the PDF metadata once', async () => {
    const user = userEvent.setup()
    readPdf.mockResolvedValue({ ...book(Array.from({ length: 20 }, (_, i) => textPage(i + 1))), title: 'Elementary Chinese I', author: 'Wenying Zhou' })
    renderDialog()
    await choose(user)
    await user.click(await screen.findByRole('button', { name: 'Dựng 2 bài đã chọn' }))
    await screen.findByText('Đã dựng 2 bài.')
    expect(onSourceSuggestion).toHaveBeenCalledTimes(1)
    expect(onSourceSuggestion).toHaveBeenCalledWith('Elementary Chinese I — Wenying Zhou')
  })

  it('names each row control uniquely', async () => {
    const user = userEvent.setup()
    renderDialog()
    await choose(user)
    expect(await screen.findByLabelText('Tên bài, Bài một')).toHaveValue('Bài một')
    expect(screen.getByRole('button', { name: 'Xoá, Bài hai' })).toBeInTheDocument()
  })

  it('keeps focus in the dialog after choosing a file so Escape closes it', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    renderDialog({ onClose })
    await choose(user)
    await screen.findByLabelText('Tên chương 1')
    expect(screen.getByRole('dialog').contains(document.activeElement)).toBe(true)
    await user.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('keeps focus in the dialog after Thử lại', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    callCourseOutline.mockRejectedValueOnce(new AiFillError('daily_limit'))
    renderDialog({ onClose })
    await choose(user)
    await user.click(await screen.findByRole('button', { name: 'Thử lại' }))
    expect(screen.getByRole('dialog').contains(document.activeElement)).toBe(true)
    await user.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('announces the image-page warning as status', async () => {
    const user = userEvent.setup()
    readPdf.mockResolvedValue(book(Array.from({ length: 10 }, (_, i) => (i < 7 ? textPage(i + 1) : []))))
    renderDialog()
    await choose(user)
    expect((await screen.findAllByRole('status')).some((e) => /3 trang không có chữ/.test(e.textContent ?? ''))).toBe(true)
  })

  it('stops over 2000 pages without calling AI', async () => {
    const user = userEvent.setup()
    readPdf.mockResolvedValue(book(Array.from({ length: 2001 }, (_, i) => [`dòng riêng ${i} 汉语`])))
    renderDialog()
    await choose(user)
    expect(await screen.findByText('PDF dài quá 2000 trang, chưa nhập được.')).toBeInTheDocument()
    expect(callCourseOutline).not.toHaveBeenCalled()
  })
})
