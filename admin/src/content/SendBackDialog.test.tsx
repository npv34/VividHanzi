import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { sendBackNote } from '../ai/contentReview.ts'
import { createFakeSupabase } from '../test/fakeSupabase.ts'
import { ToastProvider } from '../components/Toast.tsx'
import { text } from '../text.ts'
import { SendBackDialog } from './SendBackDialog.tsx'
import type { ContentRow } from './contentApi.ts'

const row = { id: 'g1', kind: 'grammar', draft: { title: { vi: 'Câu một' }, word: '是' } } as unknown as ContentRow

describe('SendBackDialog', () => {
  it('sends the edited note trimmed, then closes', async () => {
    const fake = createFakeSupabase({ session: { userId: 'me', email: 'me@example.com' }, role: 'admin', rpc: { request_changes: () => ({ data: {} }) } })
    const onDone = vi.fn()
    const onClose = vi.fn()
    const user = userEvent.setup()
    render(<ToastProvider><SendBackDialog client={fake} row={row} issues={['a']} onClose={onClose} onDone={onDone} /></ToastProvider>)
    const box = await screen.findByRole('textbox')
    expect(box).toHaveValue(sendBackNote(['a']))
    await user.type(box, '  ')
    await user.click(screen.getByRole('button', { name: text.aiReview.sendBack }))
    await vi.waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(fake.calls.find((c) => c.type === 'rpc' && c.name === 'request_changes')!.args).toEqual({ p_id: 'g1', p_note: sendBackNote(['a']) })
    expect(onDone).toHaveBeenCalled()
  })

  it('cannot send an empty note', async () => {
    const fake = createFakeSupabase({ session: { userId: 'me', email: 'me@example.com' }, role: 'admin' })
    const user = userEvent.setup()
    render(<ToastProvider><SendBackDialog client={fake} row={row} issues={['a']} onClose={() => {}} onDone={() => {}} /></ToastProvider>)
    await user.clear(await screen.findByRole('textbox'))
    expect(screen.getByRole('button', { name: text.aiReview.sendBack })).toBeDisabled()
  })
})
