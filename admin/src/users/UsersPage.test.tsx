import { primaryButtons } from '../test/primaryButtons.ts'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { createFakeSupabase, type FakeSupabaseOptions } from '../test/fakeSupabase.ts'
import { renderAdmin } from '../test/renderAdmin.tsx'
import { text } from '../text.ts'

const successToast = () => within(screen.getByRole('status', { name: text.toast.successRegion }))
const errorToast = () => within(screen.getByRole('alert', { name: text.toast.errorRegion }))

const rows = [
  {
    id: 'me',
    email: 'me@example.com',
    display_name: 'Me',
    role: 'admin',
    created_at: '2026-01-02T00:00:00Z',
    last_synced_at: '2026-02-03T00:00:00Z',
    banned_until: null,
  },
  {
    id: 'other',
    email: 'other@example.com',
    display_name: null,
    role: 'user',
    created_at: '2026-01-05T00:00:00Z',
    last_synced_at: null,
    banned_until: '2999-01-01T00:00:00Z',
  },
]

function setup(rpc: FakeSupabaseOptions['rpc'] = {}, functions: FakeSupabaseOptions['functions'] = {}) {
  const fake = createFakeSupabase({
    session: { userId: 'me', email: 'me@example.com' },
    role: 'admin',
    rpc: { admin_list_users: () => ({ data: rows }), admin_set_role: () => ({}), ...rpc },
    functions,
  })
  renderAdmin('/users', fake)
  return fake
}

describe('UsersPage', () => {
  it('lists users, locking the role of the signed-in admin', async () => {
    setup()
    const other = (await screen.findByRole('link', { name: 'other@example.com' })).closest('tr')!
    expect(screen.getByRole('link', { name: 'other@example.com' })).toHaveAttribute('href', '/users/other')
    const mine = screen.getByRole('link', { name: 'me@example.com' }).closest('tr')!
    expect(within(mine).getByRole('combobox')).toBeDisabled()
    expect(within(other).getByRole('combobox')).toBeEnabled()
    expect(within(other).getByText(text.users.banned)).toBeInTheDocument()
    expect(within(mine).getByText(text.users.active)).toBeInTheDocument()
    expect(within(other).getAllByText('—')).toHaveLength(2)
  })

  it('has no red button on the list', async () => {
    setup()
    await screen.findByRole('link', { name: 'other@example.com' })
    expect(primaryButtons()).toHaveLength(0)
  })

  it('changes a role right away', async () => {
    const fake = setup()
    const other = (await screen.findByRole('link', { name: 'other@example.com' })).closest('tr')!
    await userEvent.selectOptions(within(other).getByRole('combobox'), 'teacher')
    await waitFor(() =>
      expect(fake.calls).toContainEqual({
        type: 'rpc',
        name: 'admin_set_role',
        args: { p_user: 'other', p_role: 'teacher' },
      }),
    )
    expect(await successToast().findByText(text.users.roleChanged('other@example.com'))).toBeInTheDocument()
  })

  it('reverts the select and shows the error when the change fails', async () => {
    setup({ admin_set_role: () => ({ error: { code: 'PT422', message: 'invalid_role' } }) })
    const other = (await screen.findByRole('link', { name: 'other@example.com' })).closest('tr')!
    const select = within(other).getByRole('combobox')
    await userEvent.selectOptions(select, 'teacher')
    expect(await errorToast().findByText(/Không đổi được vai trò/)).toBeInTheDocument()
    await waitFor(() => expect(select).toHaveValue('user'))
    expect(within(other).getByRole('option', { name: text.roleNames.user })).toHaveProperty('selected', true)
  })

  it('shows a retryable error when the list cannot be loaded', async () => {
    let fail = true
    const fake = setup({
      admin_list_users: () => (fail ? { error: { code: 'XX000', message: 'boom' } } : { data: rows }),
    })
    expect(await screen.findByText(text.users.loadError)).toBeInTheDocument()
    fail = false
    await userEvent.click(screen.getByRole('button', { name: text.retry }))
    expect(await screen.findByRole('link', { name: 'other@example.com' })).toBeInTheDocument()
    expect(fake.calls.filter((c) => c.name === 'admin_list_users')).toHaveLength(2)
  })

  it('searches after typing stops', async () => {
    const fake = setup()
    await screen.findByRole('link', { name: 'other@example.com' })
    await userEvent.type(screen.getByRole('searchbox'), 'oth')
    await waitFor(() =>
      expect(fake.calls).toContainEqual({ type: 'rpc', name: 'admin_list_users', args: { p_search: 'oth' } }),
    )
    expect(fake.calls.filter((c) => c.name === 'admin_list_users')).toHaveLength(2)
  })

  const activeRows = [rows[0], { ...rows[1], banned_until: null }]

  it('bans another user and reloads the list, with no button on the own row', async () => {
    const fake = setup({ admin_list_users: () => ({ data: activeRows }) }, { 'admin-users': () => ({ data: { ok: true } }) })
    const other = (await screen.findByRole('link', { name: 'other@example.com' })).closest('tr')!
    const mine = screen.getByRole('link', { name: 'me@example.com' }).closest('tr')!
    expect(within(mine).queryByRole('button')).not.toBeInTheDocument()
    await userEvent.click(within(other).getByRole('button', { name: text.users.ban }))
    await waitFor(() =>
      expect(fake.calls).toContainEqual({ type: 'invoke', name: 'admin-users', args: { action: 'ban', userId: 'other' } }),
    )
    await waitFor(() => expect(fake.calls.filter((c) => c.name === 'admin_list_users')).toHaveLength(2))
    expect(await successToast().findByText(text.users.userBanned('other@example.com'))).toBeInTheDocument()
  })

  it('unbans a banned user', async () => {
    const fake = setup({}, { 'admin-users': () => ({ data: { ok: true } }) })
    const other = (await screen.findByRole('link', { name: 'other@example.com' })).closest('tr')!
    await userEvent.click(within(other).getByRole('button', { name: text.users.unban }))
    await waitFor(() =>
      expect(fake.calls).toContainEqual({ type: 'invoke', name: 'admin-users', args: { action: 'unban', userId: 'other' } }),
    )
    expect(await successToast().findByText(text.users.userUnbanned('other@example.com'))).toBeInTheDocument()
  })

  it('shows the error when banning fails', async () => {
    setup({ admin_list_users: () => ({ data: activeRows }) }, {
      'admin-users': () => ({ error: { code: '', message: 'boom' } }),
    })
    const other = (await screen.findByRole('link', { name: 'other@example.com' })).closest('tr')!
    await userEvent.click(within(other).getByRole('button', { name: text.users.ban }))
    expect(await errorToast().findByText(text.users.banActionError('boom'))).toBeInTheDocument()
  })

  it('has no ban button for another admin', async () => {
    setup({ admin_list_users: () => ({ data: [rows[0], { ...rows[1], role: 'admin', banned_until: null }] }) })
    const other = (await screen.findByRole('link', { name: 'other@example.com' })).closest('tr')!
    expect(within(other).queryByRole('button', { name: text.users.ban })).not.toBeInTheDocument()
  })

  it('says why an admin cannot be banned when the server refuses', async () => {
    setup({ admin_list_users: () => ({ data: activeRows }) }, {
      'admin-users': () => ({ error: { code: '', message: 'cannot_ban_admin' } }),
    })
    const other = (await screen.findByRole('link', { name: 'other@example.com' })).closest('tr')!
    await userEvent.click(within(other).getByRole('button', { name: text.users.ban }))
    expect(await errorToast().findByText(text.users.cannotBanAdmin)).toBeInTheDocument()
  })

  it('explains that banned accounts are signed out when the session expires', async () => {
    setup()
    expect(await screen.findByText(text.users.banNote)).toBeInTheDocument()
  })

  const threeRows = [rows[0], { ...rows[1], role: 'teacher', banned_until: null, id: 'teach', email: 'teach@example.com' }, { ...rows[1], id: 'stud', email: 'stud@example.com' }]

  it('filters by role and by banned', async () => {
    setup({ admin_list_users: () => ({ data: threeRows }) })
    await screen.findByRole('link', { name: 'stud@example.com' })
    const group = screen.getByRole('group', { name: text.users.filterLabel })
    await userEvent.click(within(group).getByRole('button', { name: text.users.filters.teacher }))
    expect(within(group).getByRole('button', { name: text.users.filters.teacher })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('link', { name: 'teach@example.com' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'stud@example.com' })).not.toBeInTheDocument()
    await userEvent.click(within(group).getByRole('button', { name: text.users.filters.banned }))
    expect(screen.getByRole('link', { name: 'stud@example.com' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'teach@example.com' })).not.toBeInTheDocument()
    await userEvent.click(within(group).getByRole('button', { name: text.users.filters.all }))
    expect(screen.getAllByRole('link', { name: /@example\.com$/ }).filter((a) => !a.getAttribute('aria-label'))).toHaveLength(3)
  })

  it('shows the count, the name and "(bạn)" on the own row', async () => {
    setup({ admin_list_users: () => ({ data: threeRows }) })
    const mine = (await screen.findByRole('link', { name: 'me@example.com' })).closest('tr')!
    expect(screen.getByText(text.users.count(3))).toBeInTheDocument()
    expect(within(mine).getByText(text.users.you)).toBeInTheDocument()
    expect(within(mine).queryByRole('button')).not.toBeInTheDocument()
    expect(within(mine).getByRole('combobox')).toBeDisabled()
  })

  it('opens the detail page from "Xem"', async () => {
    setup()
    const view = await screen.findByRole('link', { name: text.users.view('other@example.com') })
    expect(view).toHaveAttribute('href', '/users/other')
    expect(view).toHaveAttribute('data-variant', 'secondary')
  })

  it('bans with a quiet red button and unbans with a secondary one', async () => {
    setup({ admin_list_users: () => ({ data: threeRows }) })
    const teach = (await screen.findByRole('link', { name: 'teach@example.com' })).closest('tr')!
    const stud = screen.getByRole('link', { name: 'stud@example.com' }).closest('tr')!
    expect(within(teach).getByRole('button', { name: text.users.ban })).toHaveAttribute('data-variant', 'danger-quiet')
    expect(within(stud).getByRole('button', { name: text.users.unban })).toHaveAttribute('data-variant', 'secondary')
  })
})
