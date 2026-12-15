import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { ReviseReply } from '../../../../supabase/functions/ai-fill/revise.ts'
import * as aiApi from '../../ai/aiApi.ts'
import { createFakeSupabase, type FakeCall } from '../../test/fakeSupabase.ts'
import { renderAdmin } from '../../test/renderAdmin.tsx'
import { text } from '../../text.ts'

vi.mock('../../ai/aiApi.ts', async (original) => ({ ...(await original<typeof import('../../ai/aiApi.ts')>()), callRevise: vi.fn() }))

const t = text.course.revise
const callRevise = vi.mocked(aiApi.callRevise)
const w = (zh: string, pinyin?: string) => ({ text: zh, ...(pinyin && { pinyin }) })
const lesson = (id: string, vi_: string) => ({
  id, title: { vi: vi_ }, words: [], grammar: [], dialogue: null, questions: [],
  sentences: [{ words: [w('他', 'tā'), w('李', 'lǐ'), w('贵', 'guì'), w('。')], translation: { vi: 'Anh ấy tên Quý.' } }],
})
const NOTE = 'AI soát thấy:\n- Chào · Câu "他李贵。" thiếu 叫\n- Ăn · Bản dịch sai'
const row = {
  id: 'c1', kind: 'course', slug: 'k1', status: 'changes_requested', review_note: NOTE as string | null, source: 'Sách', source_confirmed: true, author_id: 'me', updated_by: null,
  created_at: '2026-12-01T00:00:00+00:00', updated_at: '2026-12-05T10:00:00+00:00',
  draft: { title: { vi: 'Khoá' }, description: { vi: '' }, level: 1, chapters: [{ id: 'ch', title: { vi: 'C' }, lessons: [lesson('a', 'Chào'), lesson('b', 'Ăn'), lesson('c', 'Ngủ')] }] },
}
const saves = (calls: FakeCall[]) => calls.filter((c) => c.name === 'save_content').map((c) => (c.args as { p_draft: typeof row.draft }).p_draft)
const reply = (changes: Partial<ReviseReply['changes'][number]>[], lines: ReviseReply['lines'] = []) => ({ changes: changes.map((c) => ({ why: 'Vì sao', lines: [1], ...c })) as ReviseReply['changes'], lines })

async function open(over: Partial<typeof row> = {}, save: (a: unknown) => unknown = (a) => ({ data: { ...row, draft: (a as { p_draft: unknown }).p_draft, status: 'draft' } })) {
  callRevise.mockReset()
  const user = userEvent.setup()
  const fake = createFakeSupabase({ session: { userId: 'me', email: 'me@example.com' }, role: 'teacher', tables: { content: [{ ...row, ...over }], content_published: [], content_revisions: [] }, rpc: { save_content: save as never } })
  renderAdmin('/content/c1', fake)
  return { user, fake }
}
const openDialog = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(await screen.findByRole('button', { name: t.button }))
  return within(screen.getByRole('dialog', { name: t.dialogTitle }))
}

describe('AI proposes changes from the note', () => {
  it('is offered only with a note', async () => {
    await open({ review_note: null })
    await screen.findByRole('button', { name: text.topicSet.save })
    expect(screen.queryByRole('button', { name: t.button })).not.toBeInTheDocument()
  })

  it('asks about the lessons the note names, and saves only what is ticked', async () => {
    const { user, fake } = await open()
    const dialog = await openDialog(user)
    expect(dialog.getByRole('checkbox', { name: 'Chào' })).toBeChecked()
    expect(dialog.getByRole('checkbox', { name: /^Ngủ/ })).not.toBeChecked()
    callRevise
      .mockResolvedValueOnce(reply([{ id: 's0:zh', value: '他叫李贵。' }, { id: 'title', value: 'Chào bạn' }]))
      .mockResolvedValueOnce(reply([], [{ line: 1, status: 'manual', why: 'cần PDF' }]))
    await user.click(dialog.getByRole('button', { name: t.run(2) }))

    expect(await dialog.findByText('他叫李贵。')).toBeInTheDocument()
    expect(callRevise.mock.calls.map(([, r]) => [r.lesson, r.note])).toEqual([['Chào', ['Chào · Câu "他李贵。" thiếu 叫']], ['Ăn', ['Ăn · Bản dịch sai']]])
    expect(dialog.getByText(t.manualTitle).closest('section')).toHaveTextContent('Ăn · Bản dịch sai → cần PDF')
    expect(dialog.getAllByText(/Ghi chú: Chào · Câu/)).toHaveLength(2)
    for (const box of dialog.getAllByRole('checkbox')) expect(box).not.toBeChecked()
    expect(dialog.getByRole('button', { name: t.apply(0) })).toBeDisabled()

    await user.click(dialog.getByRole('checkbox', { name: new RegExp(t.zh(t.sentence(1))) }))
    const apply = dialog.getByRole('button', { name: t.apply(1) })
    await waitFor(() => expect(apply).toBeEnabled()) // the pinyin engine loads
    await user.click(apply)

    await waitFor(() => expect(saves(fake.calls)).toHaveLength(1))
    const lessons = saves(fake.calls)[0]!.chapters[0]!.lessons
    expect(lessons[0]!.title.vi).toBe('Chào')
    expect(lessons[0]!.sentences[0]!.words.map((x) => x.text).join('')).toBe('他叫李贵。')
    expect(lessons[0]!.sentences[0]!.words.find((x) => x.text === '叫')!.pinyin).toBe('jiào')
    expect(lessons[0]!.sentences[0]!.translation.vi).toBe('Anh ấy tên Quý.')
    expect(lessons[1]).toEqual(row.draft.chapters[0]!.lessons[1])
    expect(await screen.findByText(t.applied(1))).toBeInTheDocument()
    // Still open: a point is left to do by hand
    expect(dialog.getByText(t.manualTitle)).toBeInTheDocument()
    await user.click(dialog.getByRole('button', { name: text.course.complete.close }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByText(/Bản dịch sai/)).toBeInTheDocument() // the note stays
    expect(fake.calls.some((c) => c.name === 'submit_content')).toBe(false)
  })

  it('keeps the proposals it has when the daily limit hits', async () => {
    const { user } = await open()
    const dialog = await openDialog(user)
    callRevise.mockResolvedValueOnce(reply([{ id: 'title', value: 'Chào bạn' }])).mockRejectedValueOnce(new aiApi.AiFillError('daily_limit'))
    await user.click(dialog.getByRole('button', { name: t.run(2) }))
    expect(await dialog.findByText(t.stopped(text.ai.errors.daily_limit))).toBeInTheDocument()
    expect(dialog.getByText('Chào bạn')).toBeInTheDocument()
    expect(dialog.getByText(t.unreadTitle).closest('section')).toHaveTextContent('Ăn · Bản dịch sai')
  })

  it('stops after the call going on', async () => {
    const { user } = await open()
    const dialog = await openDialog(user)
    let finish!: (r: ReviseReply) => void
    callRevise.mockReturnValueOnce(new Promise((r) => (finish = r)))
    await user.click(dialog.getByRole('button', { name: t.run(2) }))
    await user.click(dialog.getByRole('button', { name: text.course.complete.stop }))
    expect(dialog.getByRole('button', { name: t.stopping })).toBeDisabled()
    finish(reply([]))
    expect(await dialog.findByText(t.stoppedByUser)).toBeInTheDocument()
    expect(dialog.getByText(t.none)).toBeInTheDocument()
    expect(callRevise).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['a lost connection', { code: '', message: 'TypeError: Failed to fetch' }, text.error],
    ['a conflict', { code: 'PT409', message: 'conflict' }, t.conflict],
  ])('stays open with the ticks and says why after %s', async (_, error, message) => {
    const { user } = await open({}, () => ({ error }))
    const dialog = await openDialog(user)
    callRevise.mockResolvedValue(reply([{ id: 'title', value: 'Mới' }]))
    await user.click(dialog.getByRole('button', { name: t.run(2) }))
    await user.click((await dialog.findAllByRole('checkbox'))[0]!)
    const apply = dialog.getByRole('button', { name: t.apply(1) })
    await waitFor(() => expect(apply).toBeEnabled())
    await user.click(apply)
    expect(await dialog.findByText(message)).toBeInTheDocument()
    expect(dialog.getAllByRole('checkbox')[0]).toBeChecked()
  })

  it('stays open with what could not be applied, and lists what AI got wrong', async () => {
    const { user, fake } = await open({ review_note: 'Chào · Câu hỏi sai', draft: { ...row.draft, chapters: [{ ...row.draft.chapters[0]!, lessons: [{ ...lesson('a', 'Chào'), questions: [{ prompt: { vi: 'Ai?' }, options: [{ vi: 'A' }, { vi: 'B' }], answer: 0 }] as never }] }] } })
    const dialog = await openDialog(user)
    callRevise.mockResolvedValueOnce(reply([{ id: 'title', value: 'Chào bạn' }, { id: 'q0:o1', value: 'C' }, { id: 'q0:answer', value: 'C' }, { id: 's0:zh', value: 'Ta jiao Li Gui' }]))
    await user.click(dialog.getByRole('button', { name: t.run(1) }))
    expect(await dialog.findByText(new RegExp('Ta jiao Li Gui'))).toBeInTheDocument()
    await user.click(dialog.getByRole('checkbox', { name: new RegExp(t.title) }))
    await user.click(dialog.getByRole('checkbox', { name: new RegExp(t.answer(1)) }))
    const apply = dialog.getByRole('button', { name: t.apply(2) })
    await waitFor(() => expect(apply).toBeEnabled())
    await user.click(apply)
    expect(await dialog.findByText(t.skipped(1))).toBeInTheDocument()
    expect(saves(fake.calls)[0]!.chapters[0]!.lessons[0]!.title.vi).toBe('Chào bạn')
    expect(dialog.queryByRole('checkbox', { name: new RegExp(`^${t.title}`) })).not.toBeInTheDocument()
    expect(dialog.getAllByRole('checkbox')).toHaveLength(2)
  })

  it('closes once everything proposed is applied and nothing is left to do', async () => {
    const { user } = await open({ review_note: 'Chào · Tên sai' })
    const dialog = await openDialog(user)
    callRevise.mockResolvedValueOnce(reply([{ id: 'title', value: 'Chào bạn' }]))
    await user.click(dialog.getByRole('button', { name: t.run(1) }))
    await user.click(await dialog.findByRole('checkbox'))
    const apply = dialog.getByRole('button', { name: t.apply(1) })
    await waitFor(() => expect(apply).toBeEnabled())
    await user.click(apply)
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })
})
