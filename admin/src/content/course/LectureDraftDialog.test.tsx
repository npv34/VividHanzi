import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import type { LectureDraftRequest } from '../../../../supabase/functions/ai-fill/lecture.ts'
import { createFakeSupabase, type FakeCall } from '../../test/fakeSupabase.ts'
import { renderAdmin } from '../../test/renderAdmin.tsx'

const lesson = (id: string, vi: string, more: object = {}) => ({ id, title: { vi }, words: [], grammar: [], sentences: [], dialogue: null, questions: [], ...more })
const old = [{ type: 'say', text: { vi: 'Bài cũ' }, examples: [] }]
const blocks = [
  { type: 'say', text: 'AI giảng', examples: [], repeat: false, strokes: false },
  { type: 'ask', prompt: 'AI đố', options: ['a', 'b'], answer: 1, listen: '', explain: '' },
]
const drafted = [
  { type: 'say', text: { vi: 'AI giảng' }, examples: [] },
  { type: 'ask', question: { prompt: { vi: 'AI đố' }, options: [{ vi: 'a' }, { vi: 'b' }], answer: 1 } },
]

/** The course editor with lesson "Một" open on its lecture tab; the AI answers only when the test says so. */
async function open(first: object = {}, authorId = 'me') {
  const row = {
    id: 'c1', kind: 'course', slug: 'nhap-mon', status: 'draft', review_note: null, source: '', source_confirmed: false, author_id: authorId, updated_by: 'me',
    created_at: '2026-12-01T00:00:00.000001+00:00', updated_at: '2026-12-05T10:00:00.123456+00:00',
    draft: { title: { vi: 'Khoá' }, description: { vi: '' }, level: 1, chapters: [{ id: 'ch1', title: { vi: 'Chương' }, lessons: [lesson('l1', 'Một', first), lesson('l2', 'Hai')] }] },
  }
  const fake = createFakeSupabase({
    session: { userId: 'me', email: 'me@example.com' },
    role: 'teacher',
    tables: { content: [row], content_published: [], content_revisions: [] },
    rpc: { save_content: (args) => ({ data: { ...row, draft: (args as { p_draft: unknown }).p_draft } }) },
  })
  const calls: { body: LectureDraftRequest; answer: (reply: object) => void }[] = []
  const invoke = async (_name: string, options?: { body?: unknown }) =>
    new Promise((resolve) => calls.push({ body: options!.body as LectureDraftRequest, answer: resolve }))
  fake.functions.invoke = invoke as unknown as typeof fake.functions.invoke
  const user = userEvent.setup()
  renderAdmin('/content/c1', fake)
  await user.click(await screen.findByRole('button', { name: /^Bài 1 · Một/ }))
  await user.click(screen.getByRole('tab', { name: /^Bài giảng/ }))
  return { user, fake, calls }
}
type Opened = Awaited<ReturnType<typeof open>>

const button = (name: string | RegExp) => screen.getByRole('button', { name })
const brief = () => screen.getByRole('textbox', { name: 'Bài này cần giảng gì?' })
const success = { data: { blocks }, error: null }
const failure = () => ({ data: null, error: { context: new Response(JSON.stringify({ error: 'daily_limit' }), { status: 429 }) } })

async function ask({ user }: Opened) {
  await user.click(button('AI soạn bài giảng'))
  await user.type(brief(), 'Bốn thanh')
  await user.click(button('Soạn'))
}
async function savedLessons({ user, fake }: Opened) {
  await user.click(button('Lưu nháp'))
  const saves = () => fake.calls.filter((c: FakeCall) => c.name === 'save_content')
  await waitFor(() => expect(saves()).toHaveLength(1))
  return (saves()[0]!.args as { p_draft: { chapters: { lessons: Record<string, any>[] }[] } }).p_draft.chapters[0]!.lessons
}
const leaveIsStopped = () => {
  const event = new Event('beforeunload', { cancelable: true })
  window.dispatchEvent(event)
  return event.defaultPrevented
}

describe('LectureDraftDialog', () => {
  it('needs a brief, sends what the lesson has and puts the draft in the lesson', async () => {
    const page = await open({ words: ['char:你'], grammar: ['ba-sentence'] })
    await page.user.click(button('AI soạn bài giảng'))
    expect(button('Soạn')).toBeDisabled()
    await page.user.type(brief(), '   ')
    expect(button('Soạn')).toBeDisabled()
    await page.user.type(brief(), 'Bốn thanh')
    await page.user.click(button('Soạn'))
    expect(page.calls).toHaveLength(1)
    expect(page.calls[0]!.body).toEqual({ kind: 'course_lecture', title: 'Một', brief: 'Bốn thanh', words: ['你'], grammar: [expect.any(String)] })
    expect(leaveIsStopped()).toBe(true)
    page.calls[0]!.answer(success)
    expect(await screen.findByText(/^AI đã soạn 2 khối bài giảng cho bài “Một”/)).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    // The listener goes just after the message shows
    await waitFor(() => expect(leaveIsStopped()).toBe(false))
    expect((await savedLessons(page))[0]!.lecture).toStrictEqual(drafted)
  })

  it('sends one request: a double click, closing and opening again do not add another', async () => {
    const page = await open()
    await page.user.click(button('AI soạn bài giảng'))
    await page.user.type(brief(), 'Bốn thanh')
    const send = button('Soạn')
    fireEvent.click(send)
    fireEvent.click(send)
    expect(screen.getByText(/^AI đang soạn/, { selector: 'p' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Soạn' })).not.toBeInTheDocument()
    expect(button('Đóng')).toHaveFocus()
    await page.user.click(button('Đóng'))
    await page.user.click(button('AI đang soạn bài giảng…'))
    expect(screen.queryByRole('button', { name: 'Soạn' })).not.toBeInTheDocument()
    expect(page.calls).toHaveLength(1)
  })

  it('keeps the brief after a failure and can try again', async () => {
    const page = await open()
    await ask(page)
    page.calls[0]!.answer(failure())
    expect(await within(screen.getByRole('dialog')).findByText('Đã hết lượt AI hôm nay.')).toBeInTheDocument()
    expect(brief()).toHaveValue('Bốn thanh')
    await page.user.click(button('Soạn'))
    expect(page.calls).toHaveLength(2)
  })

  it('keeps focus in the dialog after a failure, so Escape still closes it', async () => {
    const page = await open()
    await ask(page)
    page.calls[0]!.answer(failure())
    await within(screen.getByRole('dialog')).findByText('Đã hết lượt AI hôm nay.')
    await page.user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('says it failed even when the dialog was closed', async () => {
    const page = await open()
    await ask(page)
    await page.user.click(button('Đóng'))
    page.calls[0]!.answer(failure())
    expect(await screen.findByText('Đã hết lượt AI hôm nay.')).toBeInTheDocument()
    await page.user.click(button('AI soạn bài giảng'))
    expect(brief()).toHaveValue('Bốn thanh')
  })

  it('asks before calling when the lesson already has a lecture', async () => {
    const page = await open({ lecture: old })
    await page.user.click(button('AI soạn bài giảng'))
    await page.user.type(brief(), 'Bốn thanh')
    expect(button('Soạn')).toBeDisabled()
    await page.user.click(screen.getByRole('checkbox', { name: /^Thay bài giảng đang có\?/ }))
    // Asked again each time the dialog is opened
    await page.user.click(button('Đóng'))
    await page.user.click(button('AI soạn bài giảng'))
    expect(button('Soạn')).toBeDisabled()
    expect(page.calls).toHaveLength(0)
    await page.user.click(screen.getByRole('checkbox', { name: /^Thay bài giảng đang có\?/ }))
    await page.user.click(button('Soạn'))
    page.calls[0]!.answer(success)
    await screen.findByText(/^AI đã soạn 2 khối/)
    expect((await savedLessons(page))[0]!.lecture).toStrictEqual(drafted)
  })

  it('keeps a title edited while the AI runs', async () => {
    const page = await open()
    await ask(page)
    await page.user.click(button('Đóng'))
    await page.user.type(screen.getByLabelText('Tên bài (tiếng Việt)'), ' mới')
    page.calls[0]!.answer(success)
    await screen.findByText(/cho bài “Một mới”/)
    expect((await savedLessons(page))[0]).toMatchObject({ title: { vi: 'Một mới' }, lecture: drafted })
  })

  it('puts the draft in the lesson it was asked for, with another one open', async () => {
    const page = await open()
    await ask(page)
    await page.user.click(button('Đóng'))
    await page.user.click(button(/^Bài 2 · Hai/))
    page.calls[0]!.answer(success)
    await screen.findByText(/cho bài “Một”/)
    const [one, two] = await savedLessons(page)
    expect(one!.lecture).toStrictEqual(drafted)
    expect(two).not.toHaveProperty('lecture')
  })

  it('drops the draft with a message when the lesson was deleted', async () => {
    const page = await open()
    await ask(page)
    await page.user.click(button('Đóng'))
    await page.user.click(button('Xoá bài Một'))
    expect(screen.queryByRole('button', { name: /^Bài 1 · Một/ })).not.toBeInTheDocument()
    page.calls[0]!.answer(success)
    expect(await screen.findByText(/^Bài này đã bị xoá hoặc bạn đã rời khoá học/)).toBeInTheDocument()
    const lessons = await savedLessons(page)
    expect(lessons.map((l) => l.id)).toEqual(['l2'])
    expect(lessons[0]).not.toHaveProperty('lecture')
  })

  it('says the draft was dropped when the course was left', async () => {
    const page = await open()
    await ask(page)
    await page.user.click(button('Đóng'))
    await page.user.click(button('Thêm thao tác'))
    await page.user.click(screen.getByRole('menuitem', { name: 'Về danh sách nội dung' }))
    page.calls[0]!.answer(success)
    expect(await screen.findByText(/^Bài này đã bị xoá hoặc bạn đã rời khoá học/)).toBeInTheDocument()
  })

  it.each([
    ['replaces', 'Thay bằng bản AI soạn', drafted],
    ['keeps', 'Bỏ bản AI soạn', [{ type: 'say', text: { vi: 'Tôi viết' }, examples: [] }]],
  ])('asks before overwriting blocks written while the AI ran, and %s them', async (_n, choice, expected) => {
    const page = await open()
    await ask(page)
    await page.user.click(button('Đóng'))
    await page.user.click(button('Thêm lời giảng'))
    await page.user.type(screen.getByLabelText('Khối 1: lời giảng (tiếng Việt)'), 'Tôi viết')
    page.calls[0]!.answer(success)
    expect(await screen.findByText(/^AI đã soạn xong cho bài “Một”, nhưng/)).toBeInTheDocument()
    expect(screen.getByLabelText('Khối 1: lời giảng (tiếng Việt)')).toHaveValue('Tôi viết')
    expect(leaveIsStopped()).toBe(true)
    await page.user.click(button('Xem bản AI vừa soạn'))
    expect(within(screen.getByRole('dialog')).getByText(/^Thay bài giảng đang có\?/)).toBeInTheDocument()
    await page.user.click(button(choice))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(button('AI soạn bài giảng')).toBeInTheDocument()
    expect((await savedLessons(page))[0]!.lecture).toStrictEqual(expected)
    expect(page.calls).toHaveLength(1)
  })

  it('is not offered on a draft of another teacher, who could not save it', async () => {
    await open({}, 'someone')
    expect(button('Thêm lời giảng')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'AI soạn bài giảng' })).not.toBeInTheDocument()
  })
})
