import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AiFillError } from '../../../ai/aiApi.ts'
import type { CourseContent } from '../../../../../src/features/content/course.ts'
import type { ImportRecord } from './importRecord.ts'
import type { PdfBook } from './pdfPages.ts'

const readPdf = vi.fn()
const callCourseLesson = vi.fn()
vi.mock('./readPdf.ts', () => ({ readPdf: (file: File) => readPdf(file) }))
vi.mock('../../../ai/aiApi.ts', async (original) => ({
  ...(await original<typeof import('../../../ai/aiApi.ts')>()),
  callCourseLesson: (...args: unknown[]) => callCourseLesson(...args),
}))
vi.mock('../../../../../src/features/dictionary/dictionaryContext.ts', () => ({ useDictionaryStore: () => ({}) }))
vi.mock('../../reading/pinyinEngine.ts', () => ({ useAnnotate: () => ({ annotate: () => [], failed: false }) }))
vi.mock('./buildLesson.ts', async (original) => ({
  ...(await original<typeof import('./buildLesson.ts')>()),
  assembleLesson: async (reply: { title: { vi: string } }, { id }: { id: string }) => ({
    lesson: { id, title: reply.title, words: ['w1'], grammar: [], sentences: [], dialogue: null, questions: [] },
    review: [{ lessonId: id, kind: 'missing_word', detail: 'moi' }],
  }),
}))
const success = vi.fn()
vi.mock('../../../components/toastContext.ts', () => ({ useToast: () => ({ success, error: vi.fn() }) }))
vi.mock('../../contentApi.ts', async (original) => ({ ...(await original<typeof import('../../contentApi.ts')>()), listContent: async () => [] }))

import { RebuildLessonDialog } from './RebuildLessonDialog.tsx'
import { loadRecord, saveRecord } from './importRecord.ts'

const WORDS = 'alpha bravo charlie delta echo foxtrot golf hotel'.split(' ')
const book = (): PdfBook => ({
  fileName: 'sach.pdf', title: '', author: '', bookmarks: [],
  pages: WORDS.map((w) => [`Nội dung riêng ${w} 汉语 của trang`]),
})
const file = new File(['x'], 'sach.pdf', { type: 'application/pdf' })
const FP = 'sach.pdf:1:8'
const record = (extra: Partial<ImportRecord> = {}): ImportRecord => ({
  fingerprint: FP,
  outline: { pageCount: 8, skipped: [], chapters: [{ key: 'c', title: 'C', lessons: [{ key: 'k1', title: 'Bài một', from: 2, to: 4, selected: true }] }] },
  built: { k1: 'l1' },
  chapters: {},
  review: [],
  seen: [],
  ...extra,
})
const old = { lessonId: 'l1', kind: 'truncated' as const, detail: 'cũ' }
const other = { lessonId: 'l2', kind: 'truncated' as const, detail: 'khác' }

let course: CourseContent
const onApply = vi.fn(async (append: (c: CourseContent) => CourseContent) => {
  course = append(course)
})
const onReviewsChanged = vi.fn()
const onClose = vi.fn()
const renderDialog = () =>
  render(<RebuildLessonDialog client={{} as never} contentId="c1" lessonId="l1" lessonTitle="Bài một" open onClose={onClose} onApply={onApply} onReviewsChanged={onReviewsChanged} />)
const choose = (user: ReturnType<typeof userEvent.setup>) => user.upload(screen.getByLabelText('Chọn file PDF giáo trình'), file)

beforeEach(() => {
  localStorage.clear()
  readPdf.mockReset().mockResolvedValue(book())
  callCourseLesson.mockReset().mockResolvedValue({ title: { vi: 'AI title' } })
  onApply.mockClear()
  onReviewsChanged.mockClear()
  onClose.mockClear()
  course = {
    title: { vi: 'K' }, description: { vi: '' }, level: null,
    chapters: [{ id: 'ch', title: { vi: 'C' }, lessons: [{ id: 'l1', title: { vi: 'Tên của cô', en: 'Mine' }, words: [], grammar: [], sentences: [], dialogue: null, questions: [] }, { id: 'l2', title: { vi: 'Hai' }, words: [], grammar: [], sentences: [], dialogue: null, questions: [] }] }],
  } as CourseContent
})

describe('RebuildLessonDialog', () => {
  it('prefills the range from the import record of this file', async () => {
    saveRecord('c1', record())
    const user = userEvent.setup()
    renderDialog()
    await choose(user)
    expect(await screen.findByLabelText('Từ trang')).toHaveValue(2)
    expect(screen.getByLabelText('Đến trang')).toHaveValue(4)
  })

  it('leaves the range empty without a record', async () => {
    const user = userEvent.setup()
    renderDialog()
    await choose(user)
    expect(await screen.findByLabelText('Từ trang')).toHaveValue(null)
    expect(screen.getByLabelText('Đến trang')).toHaveValue(null)
    expect(screen.getByRole('button', { name: 'Dựng lại (1 lượt AI)' })).toBeDisabled()
  })

  it('replaces the lesson in place keeping id and title, saving once', async () => {
    const user = userEvent.setup()
    renderDialog()
    await choose(user)
    await user.type(await screen.findByLabelText('Từ trang'), '2')
    await user.type(screen.getByLabelText('Đến trang'), '3')
    await user.click(screen.getByRole('button', { name: 'Dựng lại (1 lượt AI)' }))
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(onApply).toHaveBeenCalledTimes(1)
    expect(callCourseLesson).toHaveBeenCalledTimes(1)
    expect(callCourseLesson.mock.calls[0]![2]).toBe('Bài một')
    expect(course.chapters[0]!.lessons.map((l) => l.id)).toEqual(['l1', 'l2'])
    expect(course.chapters[0]!.lessons[0]).toMatchObject({ words: ['w1'], title: { vi: 'Tên của cô', en: 'Mine' } })
    expect(Object.keys(course.chapters[0]!.lessons[0]!)).not.toContain('lecture')
    expect(onReviewsChanged).toHaveBeenCalled()
    expect(success).toHaveBeenCalledWith('Đã dựng lại bài.')
  })

  it('keeps the lecture the lesson has', async () => {
    const lecture = [{ type: 'say' as const, text: { vi: 'Lời giảng' }, examples: [] }]
    course.chapters[0]!.lessons[0]!.lecture = lecture
    saveRecord('c1', record())
    const user = userEvent.setup()
    renderDialog()
    await choose(user)
    await user.click(await screen.findByRole('button', { name: 'Dựng lại (1 lượt AI)' }))
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(course.chapters[0]!.lessons[0]).toMatchObject({ words: ['w1'], lecture })
  })

  it('replaces the old review items of the lesson with the new ones', async () => {
    saveRecord('c1', record({ review: [old, other], seen: ['l1:truncated:cũ', 'l2:truncated:khác'] }))
    saveRecord('c1', record({ fingerprint: 'b.pdf:1:1', built: {}, review: [{ ...old, detail: 'b' }], seen: [] }))
    const user = userEvent.setup()
    renderDialog()
    await choose(user)
    await user.clear(await screen.findByLabelText('Đến trang'))
    await user.type(screen.getByLabelText('Đến trang'), '5')
    await user.click(screen.getByRole('button', { name: 'Dựng lại (1 lượt AI)' }))
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    const mine = loadRecord('c1', FP)!
    expect(mine.review).toEqual([other, { lessonId: 'l1', kind: 'missing_word', detail: 'moi' }])
    expect(mine.seen).toEqual(['l2:truncated:khác'])
    expect(mine.outline.chapters[0]!.lessons[0]).toMatchObject({ from: 2, to: 5 })
    expect(loadRecord('c1', 'b.pdf:1:1')!.review).toEqual([])
  })

  it('changes nothing and shows the message when the AI fails', async () => {
    callCourseLesson.mockRejectedValue(new AiFillError('daily_limit'))
    saveRecord('c1', record({ review: [old] }))
    const user = userEvent.setup()
    renderDialog()
    await choose(user)
    await user.click(await screen.findByRole('button', { name: 'Dựng lại (1 lượt AI)' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Đã hết lượt AI hôm nay.')
    expect(onApply).not.toHaveBeenCalled()
    expect(onClose).not.toHaveBeenCalled()
    expect(loadRecord('c1', FP)!.review).toEqual([old])
  })
})
