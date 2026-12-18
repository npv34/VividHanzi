import { primaryButtons } from '../test/primaryButtons.ts'
import { cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { createFakeSupabase } from '../test/fakeSupabase.ts'
import { text } from '../text.ts'
import { renderAdmin } from '../test/renderAdmin.tsx'

const successToast = () => within(screen.getByRole('status', { name: text.toast.successRegion }))
const errorToast = () => within(screen.getByRole('alert', { name: text.toast.errorRegion }))

const provider = {
  id: 'p1', name: 'OpenAI', base_url: 'https://api.openai.com/v1', model: 'gpt-4o-mini',
  key_secret: 'AI_KEY_OPENAI', is_active: false, created_at: '2026-12-01T00:00:00Z',
}

function setup(role: 'admin' | 'teacher' = 'admin', path = '/ai/providers') {
  const inserted: unknown[] = []
  const limitUpdates: unknown[] = []
  const fake = createFakeSupabase({
    session: { userId: 'me', email: 'me@example.com' },
    role,
    tables: { ai_providers: [provider], ai_settings: [{ id: true, daily_limit: 50 }] },
    rpc: {
      set_active_ai_provider: () => ({ data: null }),
      ai_usage_today: () => ({
        data: [
          { user_id: 't1', display_name: 'Cô Lan', email: 'lan@x.vn', kind: 'content_review', calls: 12 },
          { user_id: 't1', display_name: 'Cô Lan', email: 'lan@x.vn', kind: 'pinyin', calls: 3 },
          { user_id: 't2', display_name: null, email: 'minh@x.vn', kind: null, calls: 50 },
        ],
      }),
      lecture_ask_today: () => ({ data: 40 }),
    },
  })
  const from = fake.from.bind(fake)
  fake.from = ((table: string) =>
    table === 'ai_providers'
      ? Object.assign(from(table), { insert: async (v: unknown) => (inserted.push(v), { error: null }) })
      : table === 'ai_settings'
        ? Object.assign(from(table) as object, {
            update: (v: unknown) => ({ eq: async () => (limitUpdates.push(v), { error: null }) }),
          })
        : from(table)) as unknown as typeof fake.from
  renderAdmin(path, fake)
  return { fake, inserted, limitUpdates }
}

describe('Cấu hình AI', () => {
  it('lists its parts under it in the menu; the old address opens the first one', async () => {
    setup('admin', '/ai')
    expect(await screen.findByRole('heading', { level: 1, name: 'Nhà cung cấp AI' })).toBeInTheDocument()
    expect(primaryButtons().map((b) => b.textContent)).toEqual(['+ Thêm nhà cung cấp'])
    const menu = screen.getByRole('navigation')
    expect(within(menu).getByText('Cấu hình AI')).toBeInTheDocument()
    expect(['Nhà cung cấp AI', 'Lượt dùng', 'Tính năng cho học viên', 'Giọng đọc'].map((name) => within(menu).getByRole('link', { name }).getAttribute('href'))).toEqual(['/ai/providers', '/ai/usage', '/ai/learners', '/ai/voice'])
    expect(within(menu).getByRole('link', { name: 'Nhà cung cấp AI' })).toHaveAttribute('aria-current', 'page')
  })

  it('each part has only its own settings', async () => {
    setup('admin', '/ai/usage')
    expect(await screen.findByRole('heading', { level: 1, name: 'Lượt dùng' })).toBeInTheDocument()
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '+ Thêm nhà cung cấp' })).not.toBeInTheDocument()
  })
})

describe('AiProvidersPage', () => {
  it('shows each person\'s calls today against the limit, what for, and the learners\' questions', async () => {
    setup('admin', '/ai/usage')
    const lan = await screen.findByRole('progressbar', { name: 'Lượt AI hôm nay của Cô Lan' })
    expect(lan).toHaveAttribute('aria-valuenow', '15')
    expect(lan).toHaveAttribute('aria-valuemax', '50')
    expect(screen.getByText('Soát nội dung: 12 · Sửa pinyin: 3')).toBeInTheDocument()
    expect(screen.getByText('còn 35', { exact: false })).toBeInTheDocument()
    // Named by email without a display name; most used first; calls before tasks were counted
    const bars = screen.getAllByRole('progressbar')
    expect(bars.map((b) => b.getAttribute('aria-label'))).toEqual(['Lượt AI hôm nay của minh@x.vn', 'Lượt AI hôm nay của Cô Lan', 'Học viên hỏi giảng viên AI (cả app)'])
    expect(screen.getByText('Chưa rõ việc: 50')).toBeInTheDocument()
    expect(bars[2]).toHaveAttribute('aria-valuenow', '40')
    expect(bars[2]).toHaveAttribute('aria-valuemax', '500')
  })

  it('shows the daily AI call limit and saves a new one', async () => {
    const user = userEvent.setup()
    const { limitUpdates } = setup('admin', '/ai/usage')
    const input = await screen.findByLabelText('Số lượt mỗi người mỗi ngày')
    await waitFor(() => expect(input).toHaveValue(50))
    const save = screen.getByRole('button', { name: 'Lưu giới hạn' })
    expect(save).toBeDisabled()
    await user.clear(input)
    expect(save).toBeDisabled()
    await user.type(input, '120')
    await user.click(save)
    expect(await successToast().findByText('Đã lưu giới hạn.')).toBeInTheDocument()
    expect(limitUpdates).toEqual([{ daily_limit: 120 }])
    expect(save).toBeDisabled()
  })

  it('shows the weekly learner note switch and saves a change', async () => {
    const user = userEvent.setup()
    const { fake, limitUpdates } = setup('admin', '/ai/learners')
    const box = await screen.findByRole('checkbox', { name: 'Nhận xét học tập hằng tuần cho học viên' })
    await waitFor(() => expect(box).not.toBeDisabled())
    expect(box).not.toBeChecked()
    expect(screen.getByText('Mỗi học viên có học trong tuần tốn tối đa một lượt AI mỗi tuần.')).toBeInTheDocument()
    await user.click(box)
    await waitFor(() => expect(limitUpdates).toEqual([{ learner_insights: true }]))
    expect(box).toBeChecked()
    void fake
  })

  it('shows the lecture questions switch, off by default, naming both limits, and saves a change', async () => {
    const user = userEvent.setup()
    const { limitUpdates } = setup('admin', '/ai/learners')
    const box = await screen.findByRole('checkbox', { name: 'Học viên hỏi giảng viên AI trong bài giảng' })
    await waitFor(() => expect(box).not.toBeDisabled())
    expect(box).not.toBeChecked()
    expect(screen.getByText(/10 câu mỗi học viên mỗi ngày/)).toHaveTextContent(/500 câu mỗi ngày cho cả app/)
    await user.click(box)
    await waitFor(() => expect(limitUpdates).toEqual([{ lecture_ask: true }]))
    expect(box).toBeChecked()
  })

  it('lists providers and activates one through the rpc', async () => {
    const user = userEvent.setup()
    const { fake } = setup()
    expect(await screen.findByText(/gpt-4o-mini/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Dùng OpenAI' }))
    await waitFor(() => expect(fake.calls).toContainEqual({ type: 'rpc', name: 'set_active_ai_provider', args: { p_id: 'p1' } }))
    expect(await successToast().findByText(text.ai.activated('OpenAI'))).toBeInTheDocument()
  })

  it('has one primary button behind the dialog', async () => {
    const user = userEvent.setup()
    setup()
    await screen.findByText(/gpt-4o-mini/)
    expect(primaryButtons().map((b) => b.textContent)).toEqual(['+ Thêm nhà cung cấp'])
    await user.click(screen.getByRole('button', { name: '+ Thêm nhà cung cấp' }))
    const dialog = screen.getByRole('dialog', { name: 'Thêm nhà cung cấp' })
    expect(primaryButtons(dialog).map((b) => b.textContent)).toEqual(['Lưu'])
    await user.click(within(dialog).getByRole('button', { name: 'Huỷ' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Xoá OpenAI' })).toHaveAttribute('data-variant', 'danger-quiet')
  })

  it('marks the provider in use', async () => {
    setup()
    await screen.findByText(/gpt-4o-mini/)
    expect(screen.getByRole('list', { name: 'Nhà cung cấp AI' })).toBeInTheDocument()
    expect(screen.queryByText('Đang dùng')).not.toBeInTheDocument()
    cleanup()
    const fake = createFakeSupabase({ session: { userId: 'me', email: 'me@example.com' }, role: 'admin', tables: { ai_providers: [{ ...provider, is_active: true }], ai_settings: [{ id: true, daily_limit: 50 }] } })
    renderAdmin('/ai/providers', fake)
    const card = within(await screen.findByRole('list', { name: 'Nhà cung cấp AI' })).getByRole('listitem')
    expect(within(card).getByText('Đang dùng')).toBeInTheDocument()
    expect(within(card).queryByRole('button', { name: 'Dùng OpenAI' })).not.toBeInTheDocument()
  })

  it('shows a short explanation when there is no provider', async () => {
    const fake = createFakeSupabase({ session: { userId: 'me', email: 'me@example.com' }, role: 'admin', tables: { ai_providers: [], ai_settings: [{ id: true, daily_limit: 50 }] } })
    renderAdmin('/ai/providers', fake)
    expect(await screen.findByText(/Chưa có nhà cung cấp AI nào/)).toBeInTheDocument()
  })

  it('closes the dialog after saving and on Escape without saving', async () => {
    const user = userEvent.setup()
    const updates: unknown[] = []
    const fake = createFakeSupabase({ session: { userId: 'me', email: 'me@example.com' }, role: 'admin', tables: { ai_providers: [provider], ai_settings: [{ id: true, daily_limit: 50 }] } })
    const from = fake.from.bind(fake) as unknown as (t: string) => object
    fake.from = ((table: string) =>
      Object.assign(from(table), {
        update: (v: unknown) => ({ eq: async () => (updates.push(v), { error: null }) }),
      })) as unknown as typeof fake.from
    renderAdmin('/ai/providers', fake)
    await user.click(await screen.findByRole('button', { name: 'Sửa OpenAI' }))
    expect(screen.getByRole('dialog', { name: 'Sửa OpenAI' })).toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(updates).toEqual([])
    await user.click(screen.getByRole('button', { name: 'Sửa OpenAI' }))
    await user.click(screen.getByRole('button', { name: 'Lưu' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(updates).toHaveLength(1)
  })

  it('keeps delete quiet', async () => {
    setup()
    await screen.findByText(/gpt-4o-mini/)
    expect(screen.getByRole('button', { name: 'Xoá OpenAI' })).toHaveAttribute('data-variant', 'danger-quiet')
  })

  it('adds a provider with exactly the typed fields', async () => {
    const user = userEvent.setup()
    const { inserted } = setup()
    await screen.findByText(/gpt-4o-mini/)
    await user.click(screen.getByRole('button', { name: '+ Thêm nhà cung cấp' }))
    await user.type(screen.getByLabelText('Tên'), 'DeepSeek')
    await user.type(screen.getByLabelText('Địa chỉ API'), 'https://api.deepseek.com/v1')
    await user.type(screen.getByLabelText('Model'), 'deepseek-chat')
    await user.type(screen.getByLabelText('Tên secret (AI_KEY_…)'), 'AI_KEY_DEEPSEEK')
    await user.click(screen.getByRole('button', { name: 'Lưu' }))
    await waitFor(() =>
      expect(inserted).toEqual([
        { name: 'DeepSeek', base_url: 'https://api.deepseek.com/v1', model: 'deepseek-chat', key_secret: 'AI_KEY_DEEPSEEK' },
      ]),
    )
  })

  it('edits a provider: sends an update with its id and shows the new model', async () => {
    const user = userEvent.setup()
    const updates: unknown[][] = []
    const fake = createFakeSupabase({ session: { userId: 'me', email: 'me@example.com' }, role: 'admin', tables: { ai_providers: [provider], ai_settings: [{ id: true, daily_limit: 50 }] } })
    const from = fake.from.bind(fake) as unknown as (t: string) => object
    fake.from = ((table: string) =>
      Object.assign(from(table), {
        update: (v: unknown) => ({ eq: async (c: string, id: string) => (updates.push([v, c, id]), { error: null }) }),
      })) as unknown as typeof fake.from
    renderAdmin('/ai/providers', fake)
    await user.click(await screen.findByRole('button', { name: 'Sửa OpenAI' }))
    expect(screen.getByRole('button', { name: 'Huỷ' })).toBeInTheDocument()
    expect(primaryButtons(screen.getByRole('dialog'))).toHaveLength(1)
    const model = screen.getByLabelText('Model')
    await user.clear(model)
    await user.type(model, 'gpt-5')
    await user.click(screen.getByRole('button', { name: 'Lưu' }))
    await waitFor(() =>
      expect(JSON.stringify(updates)).toBe(
        JSON.stringify([[{ name: 'OpenAI', base_url: provider.base_url, model: 'gpt-5', key_secret: 'AI_KEY_OPENAI' }, 'id', 'p1']]),
      ),
    )
  })

  it('blocks a bad secret name on the client', async () => {
    const user = userEvent.setup()
    const { inserted } = setup()
    await screen.findByText(/gpt-4o-mini/)
    await user.click(screen.getByRole('button', { name: '+ Thêm nhà cung cấp' }))
    await user.type(screen.getByLabelText('Tên'), 'X')
    await user.type(screen.getByLabelText('Địa chỉ API'), 'https://x.test/v1')
    await user.type(screen.getByLabelText('Model'), 'm')
    await user.type(screen.getByLabelText('Tên secret (AI_KEY_…)'), 'sk-abc')
    expect(screen.getByRole('button', { name: 'Lưu' })).toBeDisabled()
    expect(screen.getByRole('alert', { name: '' })).toHaveTextContent('AI_KEY_')
    expect(inserted).toEqual([])
  })

  it('hides the AI menu from teachers and turns them away', async () => {
    setup('teacher')
    expect(await screen.findByText(text.noAccess)).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'AI' })).not.toBeInTheDocument()
  })

  it('shows no AI link to a teacher on a normal page', async () => {
    const fake = createFakeSupabase({ session: { userId: 'me', email: 'me@example.com' }, role: 'teacher' })
    renderAdmin('/', fake)
    expect(await screen.findByRole('link', { name: text.navDashboard })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'AI' })).not.toBeInTheDocument()
  })

  it('rejects a non-https base url with a message', async () => {
    const user = userEvent.setup()
    setup()
    await screen.findByText(/gpt-4o-mini/)
    await user.click(screen.getByRole('button', { name: '+ Thêm nhà cung cấp' }))
    await user.type(screen.getByLabelText('Tên'), 'X')
    await user.type(screen.getByLabelText('Địa chỉ API'), 'http://x.test/v1')
    await user.type(screen.getByLabelText('Model'), 'm')
    await user.type(screen.getByLabelText('Tên secret (AI_KEY_…)'), 'AI_KEY_X')
    expect(screen.getByRole('button', { name: 'Lưu' })).toBeDisabled()
    expect(screen.getByRole('alert', { name: '' })).toHaveTextContent('Địa chỉ API phải bắt đầu bằng https://')
  })

  it('leaves edit mode when the row being edited is deleted', async () => {
    const user = userEvent.setup()
    const fake = createFakeSupabase({ session: { userId: 'me', email: 'me@example.com' }, role: 'admin', tables: { ai_providers: [provider], ai_settings: [{ id: true, daily_limit: 50 }] } })
    const from = fake.from.bind(fake) as unknown as (t: string) => object
    fake.from = ((table: string) =>
      Object.assign(from(table), { delete: () => ({ eq: async () => ({ error: null }) }) })) as unknown as typeof fake.from
    renderAdmin('/ai/providers', fake)
    await user.click(await screen.findByRole('button', { name: 'Sửa OpenAI' }))
    expect(screen.getByRole('button', { name: 'Huỷ' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Xoá OpenAI' }))
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Huỷ' })).not.toBeInTheDocument())
  })

  it('shows a failed save inside the dialog', async () => {
    const user = userEvent.setup()
    const fake = createFakeSupabase({ session: { userId: 'me', email: 'me@example.com' }, role: 'admin', tables: { ai_providers: [provider], ai_settings: [{ id: true, daily_limit: 50 }] } })
    const from = fake.from.bind(fake) as unknown as (t: string) => object
    fake.from = ((table: string) =>
      table === 'ai_providers' ? Object.assign(from(table), { update: () => ({ eq: async () => ({ error: { message: 'boom' } }) }) }) : from(table)) as unknown as typeof fake.from
    renderAdmin('/ai/providers', fake)
    await user.click(await screen.findByRole('button', { name: 'Sửa OpenAI' }))
    await user.click(screen.getByRole('button', { name: 'Lưu' }))
    const dialog = screen.getByRole('dialog')
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(text.ai.actionError)
    expect(screen.getAllByRole('alert', { name: '' })).toHaveLength(1)
  })

  it('reports a failed activation in an error toast, outside the dialog', async () => {
    const user = userEvent.setup()
    const fake = createFakeSupabase({ session: { userId: 'me', email: 'me@example.com' }, role: 'admin', tables: { ai_providers: [provider], ai_settings: [{ id: true, daily_limit: 50 }] }, rpc: { set_active_ai_provider: () => ({ error: { code: 'XX000', message: 'boom' } }) } })
    renderAdmin('/ai/providers', fake)
    await user.click(await screen.findByRole('button', { name: 'Dùng OpenAI' }))
    expect(await errorToast().findByText(text.ai.actionError)).toBeInTheDocument()
  })
})
