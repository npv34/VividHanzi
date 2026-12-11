import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import type { Role } from './auth/roles.ts'
import { createFakeSupabase } from './test/fakeSupabase.ts'
import { renderAdmin } from './test/renderAdmin.tsx'
import { text } from './text.ts'

const signedInAs = (role: Role | null) => createFakeSupabase({ session: { userId: 'u1', email: 'staff@example.com' }, role })

describe('admin app', () => {
  it('says so when Supabase is not configured', async () => {
    renderAdmin('/', null)
    expect(await screen.findByText(text.unconfigured)).toBeInTheDocument()
  })

  it('asks to sign in when there is no session', async () => {
    renderAdmin('/', createFakeSupabase({ session: null }))
    expect(await screen.findByRole('button', { name: text.signInGoogle })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: text.signInTitle })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: text.sendLink })).toBeInTheDocument()
  })

  it('turns away a learner', async () => {
    renderAdmin('/', signedInAs('user'))
    expect(await screen.findByText(text.noAccess)).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: text.navDashboard })).not.toBeInTheDocument()
  })

  it('turns away an account without a profile', async () => {
    renderAdmin('/', signedInAs(null))
    expect(await screen.findByText(text.noAccess)).toBeInTheDocument()
  })

  it('lets a teacher in, without the users page', async () => {
    renderAdmin('/', signedInAs('teacher'))
    expect(await screen.findByRole('link', { name: text.navDashboard })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: text.navUsers })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: text.navClasses })).toBeInTheDocument()
    expect(screen.getByText(text.greeting('staff@example.com'))).toBeInTheDocument()
    expect(screen.getByText(text.roleNames.teacher)).toBeInTheDocument()
  })

  it('shows a teacher no access on /users', async () => {
    renderAdmin('/users', signedInAs('teacher'))
    expect(await screen.findByText(text.noAccess)).toBeInTheDocument()
  })

  it('shows the users link to an admin', async () => {
    renderAdmin('/', signedInAs('admin'))
    expect(await screen.findByRole('link', { name: text.navUsers })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: text.navClasses })).toBeInTheDocument()
    expect(screen.getByText(text.roleNames.admin)).toBeInTheDocument()
  })

  it('shows a not-found page for unknown paths', async () => {
    renderAdmin('/nowhere', signedInAs('admin'))
    expect(await screen.findByText(text.notFound)).toBeInTheDocument()
  })

  it('says the account could not be loaded when the profile read fails, and retries', async () => {
    const user = userEvent.setup()
    const tableErrors: Record<string, { code: string; message: string }> = {
      profiles: { code: 'NETWORK', message: 'Failed to fetch' },
    }
    const client = createFakeSupabase({
      session: { userId: 'u1', email: 'staff@example.com' },
      role: 'admin',
      tableErrors,
    })
    renderAdmin('/', client)
    expect(await screen.findByText(text.loadError)).toBeInTheDocument()
    expect(screen.queryByText(text.noAccess)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: text.signOut })).toBeInTheDocument()

    delete tableErrors.profiles
    await user.click(screen.getByRole('button', { name: text.retry }))
    expect(await screen.findByText(text.greeting('staff@example.com'))).toBeInTheDocument()
  })

  it('signs out back to the sign-in screen', async () => {
    const user = userEvent.setup()
    const client = signedInAs('admin')
    renderAdmin('/', client)
    await user.click(await screen.findByRole('button', { name: text.signOut }))
    expect(client.auth.signOut).toHaveBeenCalled()
    expect(await screen.findByRole('button', { name: text.signInGoogle })).toBeInTheDocument()
  })
})
