import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AccountContext, type AccountContextValue } from '../../account/accountContext.ts'
import * as api from '../classesApi.ts'
import { MyClassesProvider } from '../MyClassesProvider.tsx'
import { ClassesCard } from './ClassesCard.tsx'

vi.mock('../../account/supabase.ts', () => ({
  getSupabaseConfig: () => ({ url: 'u', publishableKey: 'k' }),
  loadSupabaseClient: () => Promise.resolve({}),
}))
vi.mock('../classesApi.ts', async (original) => ({
  ...(await original<typeof import('../classesApi.ts')>()),
  myClasses: vi.fn(),
  joinByCode: vi.fn(),
  acceptInvite: vi.fn(),
  leaveClass: vi.fn(),
}))

const cls = (status: api.MyClassStatus, id = 'c1'): api.MyClass => ({ classId: id, name: `Lớp ${id}`, teacherName: 'Cô Lan', status, archived: false, courseIds: [] })

function renderCard(signedIn = true) {
  const value: AccountContextValue = {
    enabled: true,
    loading: false,
    user: signedIn ? { id: 'u1', email: 'a@b.c' } : null,
    syncStatus: 'idle',
    signInWithGoogle: vi.fn(() => Promise.resolve()),
    sendEmailLink: vi.fn(() => Promise.resolve()),
    signOut: vi.fn(() => Promise.resolve()),
  }
  render(
    <AccountContext value={value}>
      <MyClassesProvider>
        <ClassesCard />
      </MyClassesProvider>
    </AccountContext>,
  )
}

beforeEach(() => {
  vi.mocked(api.myClasses).mockReset().mockResolvedValue([])
  vi.mocked(api.joinByCode).mockReset()
  vi.mocked(api.acceptInvite).mockReset().mockResolvedValue()
  vi.mocked(api.leaveClass).mockReset().mockResolvedValue()
})

describe('ClassesCard', () => {
  it('shows closed text and only Decline for an archived invite', async () => {
    vi.mocked(api.myClasses).mockResolvedValue([{ ...cls('invited'), archived: true }])
    renderCard()

    expect(await screen.findByText('This class is closed.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Accept' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Decline' })).toBeInTheDocument()
  })

  it('asks to sign in first', () => {
    renderCard(false)
    expect(screen.getByText('Sign in to join a class.')).toBeInTheDocument()
  })

  it('normalizes the code and shows the result', async () => {
    const user = userEvent.setup()
    vi.mocked(api.joinByCode).mockResolvedValue('requested')
    renderCard()

    await user.type(await screen.findByLabelText('Class code'), 'abcd efgh')
    await user.click(screen.getByRole('button', { name: 'Request to join' }))

    expect(api.joinByCode).toHaveBeenCalledWith(expect.anything(), 'ABCD-EFGH')
    expect(await screen.findByText('Request sent. Waiting for the teacher to approve.')).toBeInTheDocument()
  })

  it('shows an invalid code error', async () => {
    const user = userEvent.setup()
    vi.mocked(api.joinByCode).mockRejectedValue(new api.ClassesError('invalid_code'))
    renderCard()

    await user.type(await screen.findByLabelText('Class code'), 'zzzz-zzzz')
    await user.click(screen.getByRole('button', { name: 'Request to join' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('The class code is wrong or has expired.')
  })

  it('shows email_unconfirmed and own_class texts', async () => {
    const user = userEvent.setup()
    vi.mocked(api.joinByCode).mockRejectedValueOnce(new api.ClassesError('email_unconfirmed')).mockRejectedValueOnce(new api.ClassesError('own_class'))
    renderCard()

    await user.type(await screen.findByLabelText('Class code'), 'abcd-efgh')
    await user.click(screen.getByRole('button', { name: 'Request to join' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Confirm your email address first, then try again.')
    await user.click(screen.getByRole('button', { name: 'Request to join' }))
    expect(await screen.findByText('This is your own class.')).toBeInTheDocument()
  })

  it('shows a load error with a retry', async () => {
    const user = userEvent.setup()
    vi.mocked(api.myClasses).mockRejectedValueOnce(new api.ClassesError('network')).mockResolvedValue([cls('member')])
    renderCard()

    expect(await screen.findByRole('alert')).toHaveTextContent('No connection. Please try again.')
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('button', { name: 'Leave class' })).toBeInTheDocument()
  })

  it("'already' does not claim membership when the request is only pending", async () => {
    const user = userEvent.setup()
    vi.mocked(api.joinByCode).mockResolvedValue('already')
    vi.mocked(api.myClasses).mockResolvedValueOnce([]).mockResolvedValue([cls('requested')])
    renderCard()

    await user.type(await screen.findByLabelText('Class code'), 'abcd-efgh')
    await user.click(screen.getByRole('button', { name: 'Request to join' }))

    expect(await screen.findByRole('status')).toHaveTextContent('Request sent. Waiting for the teacher to approve.')
    expect(screen.queryByText('You are in the class.')).not.toBeInTheDocument()
  })

  it('accepting an invite reloads the list', async () => {
    const user = userEvent.setup()
    vi.mocked(api.myClasses).mockResolvedValueOnce([cls('invited')]).mockResolvedValue([cls('member')])
    renderCard()

    await user.click(await screen.findByRole('button', { name: 'Accept' }))

    expect(api.acceptInvite).toHaveBeenCalledWith(expect.anything(), 'c1')
    expect(await screen.findByRole('button', { name: 'Leave class' })).toBeInTheDocument()
    expect(api.myClasses).toHaveBeenCalledTimes(2)
  })

  it('declining and cancelling call leaveClass', async () => {
    const user = userEvent.setup()
    vi.mocked(api.myClasses).mockResolvedValue([cls('invited', 'a'), cls('requested', 'b')])
    renderCard()

    await user.click(await screen.findByRole('button', { name: 'Decline' }))
    expect(api.leaveClass).toHaveBeenCalledWith(expect.anything(), 'a')
    await user.click(screen.getByRole('button', { name: 'Cancel request' }))
    expect(api.leaveClass).toHaveBeenCalledWith(expect.anything(), 'b')
  })

  it('asks before leaving a class', async () => {
    const user = userEvent.setup()
    vi.mocked(api.myClasses).mockResolvedValue([cls('member')])
    renderCard()

    await user.click(await screen.findByRole('button', { name: 'Leave class' }))
    expect(api.leaveClass).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Stay' }))
    expect(screen.queryByText('Leave this class?')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Leave class' }))
    await user.click(screen.getByRole('button', { name: 'Leave class' }))
    expect(api.leaveClass).toHaveBeenCalledWith(expect.anything(), 'c1')
  })
})
