import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createFakeSupabase } from '../test/fakeSupabase.ts'
import { renderAdmin } from '../test/renderAdmin.tsx'
import { text } from '../text.ts'
import { AdminApiError } from '../lib/apiError.ts'
import * as api from './classesApi.ts'

vi.mock('./classesApi.ts', async (original) => ({
  ...(await original<typeof import('./classesApi.ts')>()),
  listClasses: vi.fn(),
  getRoster: vi.fn(),
  decideRequest: vi.fn(),
  setJoinCode: vi.fn(),
  inviteEmails: vi.fn(),
  removeMember: vi.fn(),
  setArchived: vi.fn(),
  renameClass: vi.fn(),
  listClassCourses: vi.fn(),
  listPublishedCourses: vi.fn(),
  addClassCourse: vi.fn(),
  removeClassCourse: vi.fn(),
}))

const klass = (over: Partial<api.TeacherClass> = {}): api.TeacherClass => ({
  id: 'c1',
  name: 'Lớp A',
  teacherId: 't1',
  teacherEmail: 'gv@example.com',
  joinCode: 'ABC123',
  archivedAt: null,
  memberCount: 1,
  pendingCount: 1,
  createdAt: '2026-01-01T00:00:00Z',
  ...over,
})
const entry = (email: string, status: api.MemberStatus): api.RosterEntry => ({ email, userId: null, displayName: null, status, createdAt: '2026-01-02T00:00:00Z' })

const setup = () =>
  renderAdmin('/classes/c1', createFakeSupabase({ session: { userId: 'u1', email: 's@example.com' }, role: 'teacher' }))

beforeEach(() => {
  vi.mocked(api.listClasses).mockReset().mockResolvedValue([klass()])
  vi.mocked(api.getRoster).mockReset().mockResolvedValue([entry('req@x.com', 'requested'), entry('mem@x.com', 'member'), entry('inv@x.com', 'invited')])
  for (const f of [api.decideRequest, api.removeMember, api.setArchived, api.renameClass]) vi.mocked(f).mockReset().mockResolvedValue(undefined)
  vi.mocked(api.setJoinCode).mockReset().mockResolvedValue('NEW999')
  vi.mocked(api.inviteEmails).mockReset().mockResolvedValue([])
  vi.mocked(api.listClassCourses).mockReset().mockResolvedValue([
    { contentId: 'k1', slug: 'k-1', title: 'Khoá Một', published: true, addedAt: 'd' },
    { contentId: 'k9', slug: 'k-9', title: 'Khoá Cũ', published: false, addedAt: 'd' },
  ])
  vi.mocked(api.listPublishedCourses).mockReset().mockResolvedValue([
    { contentId: 'k1', slug: 'k-1', title: 'Khoá Một' },
    { contentId: 'k2', slug: 'k-2', title: 'Khoá Hai' },
  ])
  for (const f of [api.addClassCourse, api.removeClassCourse]) vi.mocked(f).mockReset().mockResolvedValue(undefined)
})

describe('ClassDetailPage', () => {
  it('shows the progress section after the courses', async () => {
    setup()
    const heads = (await screen.findAllByRole('heading', { level: 2 })).map((h) => h.textContent)
    expect(heads.indexOf(text.classes.progress)).toBe(heads.indexOf(text.classes.courses) + 1)
  })

  it('approves a request', async () => {
    setup()
    const row = (await screen.findByText('req@x.com')).closest('li')!
    await userEvent.click(within(row).getByRole('button', { name: text.classes.approve }))
    await waitFor(() => expect(api.decideRequest).toHaveBeenCalledWith(expect.anything(), 'c1', 'req@x.com', true))
  })

  it('rejects a request', async () => {
    setup()
    const row = (await screen.findByText('req@x.com')).closest('li')!
    await userEvent.click(within(row).getByRole('button', { name: text.classes.reject }))
    await waitFor(() => expect(api.decideRequest).toHaveBeenCalledWith(expect.anything(), 'c1', 'req@x.com', false))
  })

  it('makes a new code and shows it', async () => {
    setup()
    await screen.findByText('ABC123')
    vi.mocked(api.listClasses).mockResolvedValue([klass({ joinCode: 'NEW999' })]) // what the server returns after the change
    await userEvent.click(screen.getByRole('button', { name: text.classes.newCode }))
    await waitFor(() => expect(api.setJoinCode).toHaveBeenCalledWith(expect.anything(), 'c1', true))
    expect(await screen.findByText('NEW999')).toBeInTheDocument()
  })

  it('invites several emails, one toast line per result', async () => {
    vi.mocked(api.inviteEmails).mockResolvedValue([
      { email: 'a@x.com', result: 'invited' },
      { email: 'b@x.com', result: 'already_member' },
    ])
    setup()
    await userEvent.type(await screen.findByLabelText(text.classInvite), 'A@x.com, b@x.com\na@x.com')
    await userEvent.click(screen.getByRole('button', { name: text.classes.inviteSend }))
    await waitFor(() => expect(api.inviteEmails).toHaveBeenCalledWith(expect.anything(), 'c1', ['a@x.com', 'b@x.com']))
    expect(await screen.findByText(`a@x.com: ${text.classes.inviteResult.invited}`)).toBeInTheDocument()
    expect(screen.getByText(`b@x.com: ${text.classes.inviteResult.already_member}`)).toBeInTheDocument()
  })

  it('asks before removing a member', async () => {
    setup()
    const row = (await screen.findByText('mem@x.com')).closest('li')!
    await userEvent.click(within(row).getByRole('button', { name: text.classes.remove }))
    expect(api.removeMember).not.toHaveBeenCalled()
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: text.classes.remove }))
    await waitFor(() => expect(api.removeMember).toHaveBeenCalledWith(expect.anything(), 'c1', 'mem@x.com'))
  })

  it('withdraws an invitation without asking', async () => {
    setup()
    const row = (await screen.findByText('inv@x.com')).closest('li')!
    await userEvent.click(within(row).getByRole('button', { name: text.classes.withdraw }))
    await waitFor(() => expect(api.removeMember).toHaveBeenCalledWith(expect.anything(), 'c1', 'inv@x.com'))
  })

  it('archives from the menu', async () => {
    setup()
    await screen.findByText('mem@x.com')
    await userEvent.click(screen.getByRole('button', { name: text.classes.more }))
    await userEvent.click(screen.getByRole('menuitem', { name: text.classes.archive }))
    await waitFor(() => expect(api.setArchived).toHaveBeenCalledWith(expect.anything(), 'c1', true))
  })

  it('renames in place', async () => {
    setup()
    const input = await screen.findByLabelText(text.classes.nameLabel)
    await userEvent.clear(input)
    await userEvent.type(input, 'Lớp Z{Enter}')
    await waitFor(() => expect(api.renameClass).toHaveBeenCalledWith(expect.anything(), 'c1', 'Lớp Z'))
  })

  it('shows a Vietnamese message, not the database code', async () => {
    vi.mocked(api.setJoinCode).mockRejectedValue(new AdminApiError('invalid', 'PT422', 'class_archived'))
    setup()
    await screen.findByText('ABC123')
    await userEvent.click(screen.getByRole('button', { name: text.classes.newCode }))
    expect(await screen.findByText(text.classes.actionError(text.classes.errors.class_archived))).toBeInTheDocument()
    expect(screen.queryByText(/class_archived/)).not.toBeInTheDocument()
  })

  it('falls back to a generic message by kind', async () => {
    vi.mocked(api.setJoinCode).mockRejectedValue(new AdminApiError('network', '', 'Failed to fetch'))
    setup()
    await screen.findByText('ABC123')
    await userEvent.click(screen.getByRole('button', { name: text.classes.newCode }))
    expect(await screen.findByText(text.classes.actionError(text.classes.errors.network))).toBeInTheDocument()
  })

  it('ignores a second click while the first is running', async () => {
    let finish!: (v: string) => void
    vi.mocked(api.setJoinCode).mockReturnValue(new Promise((r) => (finish = r)))
    setup()
    await screen.findByText('ABC123')
    const button = screen.getByRole('button', { name: text.classes.newCode })
    await userEvent.dblClick(button)
    expect(api.setJoinCode).toHaveBeenCalledTimes(1)
    finish('X')
  })

  it('shows a message when copying fails', async () => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: vi.fn().mockRejectedValue(new Error('denied')) } })
    setup()
    await screen.findByText('ABC123')
    await userEvent.click(screen.getByRole('button', { name: text.classes.copy }))
    expect(await screen.findByText(text.classes.copyFailed)).toBeInTheDocument()
  })

  it('limits the name to 80 characters and restores it when renaming fails', async () => {
    vi.mocked(api.renameClass).mockRejectedValue(new AdminApiError('invalid', 'PT422', 'invalid_name'))
    setup()
    const input = await screen.findByLabelText(text.classes.nameLabel)
    expect(input).toHaveAttribute('maxlength', '80')
    await userEvent.clear(input)
    await userEvent.type(input, 'Lớp Z{Enter}')
    await waitFor(() => expect(input).toHaveValue('Lớp A'))
  })

  it('keeps the page when reloading after an action fails', async () => {
    setup()
    await screen.findByText('ABC123')
    vi.mocked(api.listClasses).mockRejectedValue(new AdminApiError('network', '', 'x'))
    await userEvent.click(screen.getByRole('button', { name: text.classes.newCode }))
    expect(await screen.findByText(text.classes.actionError(text.classes.errors.network))).toBeInTheDocument()
    expect(screen.getByText('mem@x.com')).toBeInTheDocument()
  })

  it('hides invite, code and approval for an archived class', async () => {
    vi.mocked(api.listClasses).mockResolvedValue([klass({ archivedAt: '2026-02-01T00:00:00Z' })])
    setup()
    expect(await screen.findByText(text.classArchived)).toBeInTheDocument()
    expect(screen.queryByLabelText(text.classInvite)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: text.classes.newCode })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: text.classes.approve })).not.toBeInTheDocument()
    expect(screen.getByText('mem@x.com')).toBeInTheDocument()
  })

  describe('class courses', () => {
    it('lists attached courses and marks unpublished ones', async () => {
      setup()
      const section = (await screen.findByRole('heading', { name: text.classes.courses })).closest('section')!
      expect(within(section).getByText('Khoá Một')).toBeInTheDocument()
      const old = within(section).getByText('Khoá Cũ').closest('li')!
      expect(within(old).getByText(text.classes.courseUnpublished)).toBeInTheDocument()
    })

    it('offers only courses not yet attached, and adds one once even on a double click', async () => {
      let finish!: () => void
      vi.mocked(api.addClassCourse).mockReturnValue(new Promise<void>((r) => (finish = r)))
      setup()
      const select = await screen.findByLabelText(text.classes.coursePick)
      const options = within(select).getAllByRole('option').map((o) => o.textContent)
      expect(options).toContain('Khoá Hai')
      expect(options).not.toContain('Khoá Một')
      await userEvent.selectOptions(select, 'k2')
      await userEvent.dblClick(screen.getByRole('button', { name: text.classes.courseAdd }))
      expect(api.addClassCourse).toHaveBeenCalledTimes(1)
      expect(api.addClassCourse).toHaveBeenCalledWith(expect.anything(), 'c1', 'k2')
      finish()
      await waitFor(() => expect(api.listClassCourses).toHaveBeenCalledTimes(2))
    })

    it('removes a course', async () => {
      setup()
      const row = (await screen.findByText('Khoá Một')).closest('li')!
      await userEvent.click(within(row).getByRole('button', { name: text.classes.courseRemove }))
      await waitFor(() => expect(api.removeClassCourse).toHaveBeenCalledWith(expect.anything(), 'c1', 'k1'))
    })

    it('is read-only for an archived class', async () => {
      vi.mocked(api.listClasses).mockResolvedValue([klass({ archivedAt: '2026-02-01T00:00:00Z' })])
      setup()
      expect(await screen.findByText('Khoá Một')).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: text.classes.courseRemove })).not.toBeInTheDocument()
      expect(screen.queryByLabelText(text.classes.coursePick)).not.toBeInTheDocument()
    })
  })
})
