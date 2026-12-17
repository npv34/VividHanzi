import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { describe, expect, it } from 'vitest'
import { ToastProvider } from '../components/Toast.tsx'
import { text } from '../text.ts'
import { AdminAuthContext, type AdminAuthValue } from '../auth/adminAuthContext.ts'
import { createFakeSupabase } from '../test/fakeSupabase.ts'
import { AiFillButton } from './AiFillButton.tsx'

const blanks = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `v${i}`, zh: '字' }))

function renderButton(n: number, handlers: Array<(items: { id: string }[]) => { data?: unknown; error?: unknown }>, onResults: (r: { id: string; vi: string }[]) => number | Promise<number> = (r) => r.length) {
  let call = 0
  const fake = createFakeSupabase({})
  fake.functions.invoke = (async (_n: string, o: { body: { items: { id: string }[] } }) => handlers[call++]!(o.body.items)) as typeof fake.functions.invoke
  const auth = { status: 'ready', client: fake, userId: 'me', email: 'e', role: 'teacher' } as unknown as AdminAuthValue
  const wrap = ({ children }: { children: ReactNode }) => <AdminAuthContext value={auth}><ToastProvider>{children}</ToastProvider></AdminAuthContext>
  const { unmount } = render(<AiFillButton kind="reading" blanks={blanks(n)} onResults={onResults} />, { wrapper: wrap })
  return { calls: () => call, unmount }
}
const successToast = () => within(screen.getByRole('status', { name: text.toast.successRegion }))
const errorToast = () => within(screen.getByRole('alert', { name: text.toast.errorRegion }))
const ok = (items: { id: string }[]) => ({ data: { items: items.map((i) => ({ id: i.id, vi: 'x' })) } })
const failWith = (code: string) => () => ({ error: Object.assign(new Error('x'), { context: new Response(JSON.stringify({ error: code }), { status: 429 }) }) })

describe('AiFillButton', () => {
  it('is disabled with a hint when nothing is blank', () => {
    renderButton(0, [])
    expect(screen.getByRole('button', { name: 'AI hoàn thiện nội dung' })).toBeDisabled()
    expect(screen.getByText('Không còn ô nào trống')).toBeInTheDocument()
  })

  it('keeps what earlier batches filled when a later one hits the daily limit', async () => {
    const user = userEvent.setup()
    const applied: number[] = []
    const { calls } = renderButton(450, [ok, failWith('daily_limit')], (r) => (applied.push(r.length), r.length))
    await user.click(screen.getByRole('button', { name: 'AI hoàn thiện nội dung' }))
    expect(await errorToast().findByText('Đã hết lượt AI hôm nay.')).toBeInTheDocument()
    expect(applied).toEqual([200])
    expect(calls()).toBe(2)
    expect(successToast().getByText('Đã điền 200/450 ô')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'AI hoàn thiện nội dung' })).toBeEnabled()
  })

  it.each([['missing_key', 'Nhà cung cấp AI đang dùng chưa có khoá.'], ['server_error', 'AI đang lỗi, thử lại sau.']])('shows the message for %s', async (code, message) => {
    const user = userEvent.setup()
    renderButton(3, [failWith(code)])
    await user.click(screen.getByRole('button', { name: 'AI hoàn thiện nội dung' }))
    expect(await errorToast().findByText(message)).toBeInTheDocument()
    expect(successToast().queryByText(/Đã điền/)).not.toBeInTheDocument()
  })

  it('asks before the page is left while the AI works, and no longer once done', async () => {
    const user = userEvent.setup()
    let release: (v: { data: unknown }) => void = () => {}
    const pending = new Promise<{ data: unknown }>((r) => (release = r))
    renderButton(1, [() => pending as never])
    await user.click(screen.getByRole('button', { name: 'AI hoàn thiện nội dung' }))
    const leave = () => {
      const event = new Event('beforeunload', { cancelable: true })
      window.dispatchEvent(event)
      return event.defaultPrevented
    }
    expect(leave()).toBe(true)
    release({ data: { items: [{ id: 'v0', vi: 'x' }] } })
    expect(await screen.findByRole('button', { name: 'AI hoàn thiện nội dung' })).toBeEnabled()
    // The listener goes just after the button is back
    await waitFor(() => expect(leave()).toBe(false))
  })

  it('waits for results that are saved before sending the next batch', async () => {
    const user = userEvent.setup()
    const order: string[] = []
    const { calls } = renderButton(450, [(i) => (order.push('call'), ok(i)), (i) => (order.push('call'), ok(i)), (i) => (order.push('call'), ok(i))], async (r) => {
      await new Promise((resolve) => setTimeout(resolve, 5))
      order.push('saved')
      return r.length
    })
    await user.click(screen.getByRole('button', { name: 'AI hoàn thiện nội dung' }))
    expect(await successToast().findByText('Đã điền 450/450 ô')).toBeInTheDocument()
    expect(calls()).toBe(3)
    expect(order).toEqual(['call', 'saved', 'call', 'saved', 'call', 'saved'])
  })

  it('shows that the AI is working while a batch is pending', async () => {
    const user = userEvent.setup()
    let release: (v: { data: unknown }) => void = () => {}
    const pending = new Promise<{ data: unknown }>((r) => (release = r))
    renderButton(3, [() => pending as never])
    await user.click(screen.getByRole('button', { name: 'AI hoàn thiện nội dung' }))
    expect(screen.getByRole('button', { name: 'AI đang hoàn thiện nội dung…' })).toBeDisabled()
    expect(screen.getByRole('status', { name: '' })).toHaveTextContent('AI đang hoàn thiện nội dung… 0/3 ô')
    release({ data: { items: [{ id: 'v0', vi: 'x' }, { id: 'v1', vi: 'x' }, { id: 'v2', vi: 'x' }] } })
    expect(await screen.findByRole('button', { name: 'AI hoàn thiện nội dung' })).toBeEnabled()
    expect(successToast().getByText('Đã điền 3/3 ô')).toBeInTheDocument()
  })

  it('stops calling the AI once unmounted', async () => {
    const user = userEvent.setup()
    let release: (v: { data: unknown }) => void = () => {}
    const pending = new Promise<{ data: unknown }>((r) => (release = r))
    const { calls, unmount } = renderButton(450, [() => pending as never, ok])
    await user.click(screen.getByRole('button', { name: 'AI hoàn thiện nội dung' }))
    unmount()
    release({ data: { items: [] } })
    await new Promise((r) => setTimeout(r, 20))
    expect(calls()).toBe(1)
  })

  it('says AI is not configured', async () => {
    const user = userEvent.setup()
    renderButton(3, [failWith('no_provider')])
    await user.click(screen.getByRole('button', { name: 'AI hoàn thiện nội dung' }))
    expect(await errorToast().findByText('Chưa cấu hình AI (admin vào Cấu hình AI › Nhà cung cấp AI).')).toBeInTheDocument()
  })
})
