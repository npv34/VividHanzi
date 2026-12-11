import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Role } from '../auth/roles.ts'
import { createFakeSupabase } from '../test/fakeSupabase.ts'
import { renderAdmin } from '../test/renderAdmin.tsx'
import { text } from '../text.ts'
import { AdminApiError } from '../lib/apiError.ts'
import * as api from './classesApi.ts'

vi.mock('./classesApi.ts', async (original) => ({
  ...(await original<typeof import('./classesApi.ts')>()),
  listClasses: vi.fn(),
  createClass: vi.fn(),
  getRoster: vi.fn(async () => []),
}))

const klass = (over: Partial<api.TeacherClass> = {}): api.TeacherClass => ({
  id: 'c1',
  name: 'Lớp A',
  teacherId: 't1',
  teacherEmail: 'gv@example.com',
  joinCode: 'ABC123',
  archivedAt: null,
  memberCount: 4,
  pendingCount: 2,
  createdAt: '2026-01-01T00:00:00Z',
  ...over,
})

const setup = (role: Role = 'teacher') =>
  renderAdmin('/classes', createFakeSupabase({ session: { userId: 'u1', email: 's@example.com' }, role }))

beforeEach(() => {
  vi.mocked(api.listClasses).mockReset().mockResolvedValue([klass()])
  vi.mocked(api.createClass).mockReset().mockResolvedValue('c9')
})

describe('ClassesPage', () => {
  it('lists classes with the pending badge, and asks for active ones first', async () => {
    setup()
    const row = (await screen.findByRole('link', { name: 'Lớp A' })).closest('tr')!
    expect(within(row).getByText('ABC123')).toBeInTheDocument()
    expect(within(row).getByText('4')).toBeInTheDocument()
    expect(within(row).getByText('2')).toHaveAttribute('data-badge')
    expect(screen.getByRole('link', { name: 'Lớp A' })).toHaveAttribute('href', '/classes/c1')
    expect(api.listClasses).toHaveBeenCalledWith(expect.anything(), false)
  })

  it('shows the teacher column to admins only', async () => {
    setup('teacher')
    await screen.findByRole('link', { name: 'Lớp A' })
    expect(screen.queryByText('gv@example.com')).not.toBeInTheDocument()
  })

  it('shows the teacher email to an admin', async () => {
    setup('admin')
    expect(await screen.findByText('gv@example.com')).toBeInTheDocument()
  })

  it('loads archived classes from the other tab', async () => {
    setup()
    await screen.findByRole('link', { name: 'Lớp A' })
    await userEvent.click(screen.getByRole('tab', { name: text.classes.archived }))
    await waitFor(() => expect(api.listClasses).toHaveBeenCalledWith(expect.anything(), true))
  })

  it('creates a class and opens it', async () => {
    setup()
    await screen.findByRole('link', { name: 'Lớp A' })
    await userEvent.click(screen.getByRole('button', { name: text.classCreate }))
    const dialog = screen.getByRole('dialog')
    await userEvent.type(within(dialog).getByLabelText(text.classes.nameLabel), 'Lớp B')
    await userEvent.click(within(dialog).getByRole('button', { name: text.classCreate }))
    await waitFor(() => expect(api.createClass).toHaveBeenCalledWith(expect.anything(), 'Lớp B'))
    // Opened the detail page: it looks the class up in the list
    expect(await screen.findByRole('link', { name: text.classes.back })).toBeInTheDocument()
  })

  it('shows a Vietnamese message when creating fails, and limits the name to 80', async () => {
    vi.mocked(api.createClass).mockRejectedValue(new AdminApiError('invalid', 'PT422', 'invalid_name'))
    setup()
    await screen.findByRole('link', { name: 'Lớp A' })
    await userEvent.click(screen.getByRole('button', { name: text.classCreate }))
    const dialog = screen.getByRole('dialog')
    const input = within(dialog).getByLabelText(text.classes.nameLabel)
    expect(input).toHaveAttribute('maxlength', '80')
    await userEvent.type(input, 'x')
    await userEvent.click(within(dialog).getByRole('button', { name: text.classCreate }))
    expect(await screen.findByText(text.classes.createError(text.classes.errors.invalid_name))).toBeInTheDocument()
    await userEvent.click(within(dialog).getByRole('button', { name: text.classes.cancel }))
    await userEvent.click(screen.getByRole('button', { name: text.classCreate }))
    expect(screen.getByLabelText(text.classes.nameLabel)).toHaveValue('')
  })

  it('shows a loading message first', async () => {
    vi.mocked(api.listClasses).mockReturnValue(new Promise(() => {}))
    setup()
    // The app's own "loading" shows while signing in; wait for the page's one inside the tab panel
    expect(await within(await screen.findByRole('tabpanel')).findByText(text.loading)).toBeInTheDocument()
  })
})
