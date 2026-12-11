import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createFakeSupabase } from '../test/fakeSupabase.ts'
import { renderAdmin } from '../test/renderAdmin.tsx'
import { text } from '../text.ts'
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
})

describe('ClassDetailPage', () => {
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

  it('hides invite, code and approval for an archived class', async () => {
    vi.mocked(api.listClasses).mockResolvedValue([klass({ archivedAt: '2026-02-01T00:00:00Z' })])
    setup()
    expect(await screen.findByText(text.classArchived)).toBeInTheDocument()
    expect(screen.queryByLabelText(text.classInvite)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: text.classes.newCode })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: text.classes.approve })).not.toBeInTheDocument()
    expect(screen.getByText('mem@x.com')).toBeInTheDocument()
  })
})
