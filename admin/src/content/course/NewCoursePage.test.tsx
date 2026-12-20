import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { createFakeSupabase } from '../../test/fakeSupabase.ts'
import { renderAdmin } from '../../test/renderAdmin.tsx'

function setup() {
  const fake = createFakeSupabase({
    session: { userId: 'me', email: 'me@example.com' },
    role: 'teacher',
    tables: { content: [], content_published: [], content_revisions: [] },
    rpc: { create_content: () => ({ data: { id: 'n1', kind: 'course', slug: 'hq1', draft: {}, status: 'draft', review_note: null, source: '', source_confirmed: false, author_id: 'me', updated_by: null, created_at: 'x', updated_at: 'x' } }) },
  })
  renderAdmin('/content/new?kind=course', fake)
  return fake
}

const draftSent = (fake: ReturnType<typeof setup>) =>
  (fake.calls.find((c) => c.type === 'rpc' && c.name === 'create_content')!.args as { p_draft: { language?: string } }).p_draft

describe('NewCoursePage', () => {
  it('creates a Chinese course unless told otherwise', async () => {
    const user = userEvent.setup()
    const fake = setup()
    await user.type(await screen.findByLabelText('Slug'), 'hsk9')
    expect(screen.getByRole('radio', { name: 'Tiếng Trung' })).toBeChecked()
    await user.click(screen.getByRole('button', { name: 'Tạo bản nháp' }))
    expect(draftSent(fake).language).toBe('zh')
  })

  it('creates a Korean course', async () => {
    const user = userEvent.setup()
    const fake = setup()
    await user.type(await screen.findByLabelText('Slug'), 'hq1')
    await user.click(screen.getByRole('radio', { name: 'Tiếng Hàn' }))
    await user.click(screen.getByRole('button', { name: 'Tạo bản nháp' }))
    expect(draftSent(fake).language).toBe('ko')
  })
})
