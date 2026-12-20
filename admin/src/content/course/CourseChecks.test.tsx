import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { CourseContent, CourseIssue } from '../../../../src/features/content/course.ts'
import { text } from '../../text.ts'
import type { ReviewItem } from './pdfImport/buildLesson.ts'
import type { LessonStatus } from './courseStatus.ts'
import { CourseChecks } from './CourseChecks.tsx'
import { ToastProvider } from '../../components/Toast.tsx'

const renderChecks = (ui: React.ReactElement) => render(<MemoryRouter><ToastProvider>{ui}</ToastProvider></MemoryRouter>)

const lesson = (id: string, vi: string) => ({ id, title: { vi }, words: [], grammar: [], sentences: [], dialogue: null, questions: [] })
const course: CourseContent = {
  title: { vi: 'K' },
  description: { vi: '' },
  level: null,
  chapters: [{ id: 'ch1', title: { vi: 'Chương A' }, lessons: [lesson('l1', 'Một'), lesson('l2', 'Hai')] }],
}
const props = (over: Partial<Parameters<typeof CourseChecks>[0]> = {}) => ({
  course,
  issues: [] as CourseIssue[],
  warnings: [] as string[],
  statuses: new Map<string, LessonStatus>(),
  grammar: [] as { detail: string; items: ReviewItem[] }[],
  notes: [] as ReviewItem[],
  onMarkSeen: vi.fn(),
  onOpenReview: vi.fn(),
  onAiPinyin: vi.fn(async () => {}),
  grammarNotes: [] as { slug: string; title: string }[],
  onAttachGrammar: vi.fn(),
  onAiGrammar: vi.fn(),
  aiGrammarProgress: null,
  aiBusy: false,
  onPick: vi.fn(),
  ...over,
})

describe('CourseChecks', () => {
  it('folds the AI remarks apart, each and all marked read', async () => {
    const user = userEvent.setup()
    const notes: ReviewItem[] = [
      { lessonId: 'l1', kind: 'ai_problem', detail: 'Sách không đặt tên hội thoại' },
      { lessonId: 'l2', kind: 'ai_problem', detail: 'Trang chỉ có đoạn kể' },
    ]
    const p = props({ notes })
    renderChecks(<CourseChecks {...p} />)
    await user.click(screen.getByText('Ghi chú của AI khi nhập · 2'))
    await user.click(screen.getByRole('checkbox', { name: 'Trang chỉ có đoạn kể' }))
    expect(p.onMarkSeen).toHaveBeenCalledWith([notes[1]])
    await user.click(screen.getByRole('button', { name: 'Đánh dấu đã đọc tất cả' }))
    expect(p.onMarkSeen).toHaveBeenCalledWith(notes)
  })

  it('groups errors by where they are, the open lesson first', async () => {
    const user = userEvent.setup()
    const issues: CourseIssue[] = [
      { message: 'Lỗi khoá' },
      { message: 'Lỗi chương', chapterId: 'ch1' },
      { message: 'Lỗi bài một', chapterId: 'ch1', lessonId: 'l1' },
      { message: 'Lỗi bài hai', chapterId: 'ch1', lessonId: 'l2' },
      { message: 'Lỗi mồ côi', chapterId: 'gone', lessonId: 'gone' },
    ]
    const p = props({ issues, currentLessonId: 'l2' })
    renderChecks(<CourseChecks {...p} />)
    expect(screen.getByText(text.course.checks.errorsTitle(5))).toBeInTheDocument()
    const headings = screen.getAllByRole('heading', { level: 4 }).map((h) => h.textContent)
    expect(headings).toEqual(['Bài 2 · Hai', text.course.checks.courseGroup, 'Chương 1 · Chương A', 'Bài 1 · Một'])
    expect(screen.getByText('Lỗi mồ côi')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Lỗi bài một' }))
    expect(p.onPick).toHaveBeenCalledWith({ type: 'lesson', id: 'l1' })
  })

  it('lists review items, five at first, and marks them seen', async () => {
    const user = userEvent.setup()
    const reviews: ReviewItem[] = Array.from({ length: 7 }, (_, i) => ({ lessonId: 'l1', kind: 'missing_word', detail: `w${i}` }))
    const statuses = new Map<string, LessonStatus>([['l1', { errors: 0, reviews, state: 'review' }]])
    const p = props({ statuses })
    renderChecks(<CourseChecks {...p} />)
    expect(screen.getByText(text.course.checks.reviewTitle(7))).toBeInTheDocument()
    expect(screen.getAllByRole('checkbox')).toHaveLength(5)
    await user.click(screen.getByRole('button', { name: 'Xem cả 7 mục' }))
    expect(screen.getAllByRole('checkbox')).toHaveLength(7)
    await user.click(screen.getByRole('checkbox', { name: 'Từ "w3" không có trong từ điển' }))
    expect(p.onMarkSeen).toHaveBeenCalledWith([reviews[3]])
    await user.click(screen.getByRole('button', { name: 'Từ "w2" không có trong từ điển' }))
    expect(p.onOpenReview).toHaveBeenCalledWith(reviews[2])
  })

  it('groups review items under their lesson, each with a button marking all of its items seen', async () => {
    const user = userEvent.setup()
    const one: ReviewItem[] = [{ lessonId: 'l1', kind: 'missing_word', detail: 'a' }]
    const two: ReviewItem[] = ['b', 'c'].map((detail) => ({ lessonId: 'l2', kind: 'uncertain_pinyin', detail }))
    const statuses = new Map<string, LessonStatus>([
      ['l1', { errors: 0, reviews: one, state: 'review' }],
      ['l2', { errors: 0, reviews: two, state: 'review' }],
    ])
    const p = props({ statuses })
    renderChecks(<CourseChecks {...p} />)
    expect(screen.getAllByRole('heading', { level: 4 }).map((h) => h.textContent)).toEqual(['Bài 1 · Một', 'Bài 2 · Hai'])
    await user.click(screen.getByRole('button', { name: 'Đánh dấu đã xem mọi mục của Bài 2 · Hai' }))
    expect(p.onMarkSeen).toHaveBeenCalledWith(two)
  })

  it('offers AI pinyin only when a review item has words to ask for', async () => {
    const user = userEvent.setup()
    const sentence = { words: [{ text: '长', pinyin: 'cháng' }, { text: '大' }], translation: { vi: '' } }
    const withSentence = { ...course, chapters: [{ ...course.chapters[0]!, lessons: [{ ...lesson('l1', 'Một'), sentences: [sentence] }, lesson('l2', 'Hai')] }] }
    const reviews: ReviewItem[] = [{ lessonId: 'l1', kind: 'uncertain_pinyin', detail: '长' }]
    const statuses = new Map<string, LessonStatus>([['l1', { errors: 0, reviews, state: 'review' }]])
    const p = props({ course: withSentence, statuses })
    const { unmount } = renderChecks(<CourseChecks {...p} />)
    await user.click(screen.getByRole('button', { name: text.course.checks.aiPinyin(1) }))
    expect(p.onAiPinyin).toHaveBeenCalledWith(reviews, expect.any(Function))
    unmount()
    renderChecks(<CourseChecks {...props({ statuses })} />)
    expect(screen.queryByRole('button', { name: /AI sửa pinyin/ })).not.toBeInTheDocument()
  })

  it('lists grammar points without a note once, with a link to create one and a way to skip', async () => {
    const user = userEvent.setup()
    const items: ReviewItem[] = [
      { lessonId: 'l1', kind: 'unmatched_grammar', detail: 'Câu hỏi 吗' },
      { lessonId: 'l2', kind: 'unmatched_grammar', detail: 'Câu hỏi 吗' },
    ]
    const p = props({ grammar: [{ detail: 'Câu hỏi 吗', items }] })
    renderChecks(<CourseChecks {...p} />)
    expect(screen.getByText(text.course.checks.grammarTitle(1))).toBeInTheDocument()
    expect(within(screen.getByRole('listitem')).getByText('· 2 bài')).toBeInTheDocument()
    const link = screen.getByRole('link', { name: 'Tạo ghi chú ngữ pháp "Câu hỏi 吗" (mở thẻ mới)' })
    expect(link).toHaveAttribute('href', `/content/new?kind=grammar&title=${encodeURIComponent('Câu hỏi 吗')}`)
    expect(link).toHaveAttribute('target', '_blank')
    await user.click(screen.getByRole('button', { name: 'Bỏ qua ngữ pháp "Câu hỏi 吗"' }))
    expect(p.onMarkSeen).toHaveBeenCalledWith(items)
  })

  it('attaches a chosen existing note to the lessons of a grammar point', async () => {
    const user = userEvent.setup()
    const items: ReviewItem[] = ['l1', 'l2'].map((lessonId) => ({ lessonId, kind: 'unmatched_grammar', detail: 'Câu hỏi 吗' }))
    const p = props({ grammar: [{ detail: 'Câu hỏi 吗', items }], grammarNotes: [{ slug: 'ma-question', title: 'Câu hỏi với 吗' }] })
    renderChecks(<CourseChecks {...p} />)
    const attach = screen.getByRole('button', { name: 'Gắn vào 2 bài' })
    expect(attach).toBeDisabled()
    await user.selectOptions(screen.getByRole('combobox', { name: 'Ghi chú có sẵn cho ngữ pháp "Câu hỏi 吗"' }), 'ma-question')
    await user.click(attach)
    expect(p.onAttachGrammar).toHaveBeenCalledWith('ma-question', items)
  })

  it('moves the focus to the next item after one is ticked with the keyboard', async () => {
    const user = userEvent.setup()
    const reviews: ReviewItem[] = ['a', 'b'].map((detail) => ({ lessonId: 'l1', kind: 'missing_word', detail }))
    const statuses = new Map<string, LessonStatus>([['l1', { errors: 0, reviews, state: 'review' }]])
    renderChecks(<CourseChecks {...props({ statuses })} />)
    const [first, second] = screen.getAllByRole('checkbox')
    first!.focus()
    await user.keyboard(' ')
    expect(second).toHaveFocus()
    await user.keyboard(' ')
    expect(first).toHaveFocus()
  })

  it('shows the valid line when nothing is left', () => {
    renderChecks(<CourseChecks {...props()} />)
    expect(screen.getByText(text.topicSet.valid)).toBeInTheDocument()
    expect(screen.queryByRole('checkbox')).toBeNull()
  })

  it('offers to add the base words a Korean lesson points at but lacks', async () => {
    const user = userEvent.setup()
    const said = { words: [{ text: '주말에', base: '주말' }, { text: '옷을', base: '옷' }], translation: { vi: 'x' } }
    const korean = { ...course, language: 'ko', chapters: [{ id: 'ch1', title: { vi: 'A' }, lessons: [{ ...lesson('l1', 'Một'), vocab: [], sentences: [said] }] }] } as unknown as CourseContent
    const onAddMissingWords = vi.fn()
    const issues = [{ message: 'x', chapterId: 'ch1', lessonId: 'l1' }]
    renderChecks(<CourseChecks {...props({ course: korean, issues, onAddMissingWords })} />)
    await user.click(screen.getByRole('button', { name: text.course.checks.addMissingWords(2) }))
    expect(onAddMissingWords).toHaveBeenCalled()
  })

  it('offers nothing when every base word is in the vocab', () => {
    renderChecks(<CourseChecks {...props({ onAddMissingWords: vi.fn() })} />)
    expect(screen.queryByRole('button', { name: /từ gốc còn thiếu/ })).not.toBeInTheDocument()
  })
})
