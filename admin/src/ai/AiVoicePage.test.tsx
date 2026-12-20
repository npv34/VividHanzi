import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createFakeSupabase } from '../test/fakeSupabase.ts'
import { primaryButtons } from '../test/primaryButtons.ts'
import { renderAdmin } from '../test/renderAdmin.tsx'
import { text } from '../text.ts'

const settings = {
  id: true, enabled: false, provider: 'azure', azure_region: 'southeastasia', elevenlabs_model: 'eleven_multilingual_v2',
  voice_zh: null, voice_dialogue_female: null, voice_dialogue_male: null, voice_vi: null, voice_ko: null, voice_ko_dialogue_female: null, voice_ko_dialogue_male: null, slow_rate: '0.70', monthly_char_limit: 450000,
}
const voices = [
  { id: 'zh-CN-XiaoxiaoNeural', name: '晓晓', gender: 'female', lang: 'zh' },
  { id: 'zh-CN-YunxiNeural', name: '云希', gender: 'male', lang: 'zh' },
  { id: 'vi-VN-HoaiMyNeural', name: 'Hoài My', gender: 'female', lang: 'vi' },
]
const successToast = () => within(screen.getByRole('status', { name: text.toast.successRegion }))
const errorToast = () => within(screen.getByRole('alert', { name: text.toast.errorRegion }))

function setup({ overrides = [] as unknown[], published = [] as unknown[], files = [] as string[], savedSettings = settings as Record<string, unknown>, keys = [{ provider: 'azure', last4: 'WXYZ', updated_at: '2026-12-17T08:00:00Z' }] as unknown[], tts = (() => ({ data: { voices } })) as (b: unknown) => { data?: unknown; error?: { code: string; message: string } } } = {}) {
  const updates: unknown[] = []
  const keyCalls: unknown[] = []
  const fake = createFakeSupabase({
    session: { userId: 'me', email: 'me@example.com' },
    role: 'admin',
    tables: { tts_settings: [savedSettings], tts_usage: [], content_published: published, tts_overrides: overrides },
    rpc: { tts_key_status: () => ({ data: keys }), set_tts_key: (args) => (keyCalls.push(args), { data: null }) },
    functions: { tts: tts },
  })
  const from = fake.from.bind(fake)
  const fixes: unknown[] = []
  fake.from = ((table: string) =>
    table === 'tts_settings'
      ? Object.assign(from(table) as object, { update: (v: unknown) => ({ eq: async () => (updates.push(v), { error: null }) }) })
      : table === 'tts_overrides'
        ? Object.assign(from(table) as object, { upsert: async (v: unknown) => (fixes.push(v), { error: null }) })
        : from(table)) as unknown as typeof fake.from
  ;(fake as unknown as { storage: unknown }).storage = {
    from: () => ({
      list: async (_: string, { offset }: { offset: number }) => ({ data: offset === 0 ? files.map((name) => ({ name })) : [], error: null }),
      getPublicUrl: (path: string) => ({ data: { publicUrl: `https://files/${path}` } }),
    }),
  }
  renderAdmin('/ai/voice', fake)
  return { fake, updates, keyCalls, fixes }
}

afterEach(() => vi.unstubAllGlobals())

const voiced = { ...settings, provider: 'elevenlabs', voice_zh: 'zh1', voice_dialogue_female: 'f1', voice_dialogue_male: 'm1', voice_vi: 'vi1' }
const elevenKey = [{ provider: 'elevenlabs', last4: 'abcd', updated_at: '2026-12-17T08:00:00Z' }]
const topic = { content_id: 't1', kind: 'topic_set', data: { name: { vi: 'Ăn' }, description: { vi: 'x' }, icon: '食', itemIds: ['word:茶', 'word:水'], meanings: {} } }

describe('lesson audio', () => {
  it('counts the clips with a file and makes the rest, a few per call', async () => {
    const user = userEvent.setup()
    const { clipKey } = await import('../../../supabase/functions/tts/clipKey.ts')
    const done = await clipKey({ ...voiced, provider: 'elevenlabs' } as never, { lang: 'zh', text: '茶', role: 'zh', slow: false })
    const { fake } = setup({
      savedSettings: voiced, keys: elevenKey, published: [topic], files: [`${done}.mp3`, `${done}.json`],
      tts: (body) => ((body as { action: string }).action === 'generate' ? { data: { made: 1, skipped: 0 } } : { data: { voices: [], models: [] } }),
    })
    expect(await screen.findByText('1 / 2 đoạn có âm thanh với giọng đang lưu.')).toBeInTheDocument()
    expect(screen.getByText('Phần còn thiếu khoảng 1 ký tự.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Tạo âm thanh còn thiếu (1 đoạn)' }))
    expect(await screen.findByText('Đã tạo 1 đoạn.')).toBeInTheDocument()
    const sent = fake.calls.filter((c) => c.type === 'invoke' && (c.args as { action: string }).action === 'generate')
    expect(sent.map((c) => (c.args as { clips: { text: string; slow: boolean }[] }).clips.map((clip) => `${clip.text}${clip.slow ? ' chậm' : ''}`))).toEqual([['水']])
  })

  it('counts and makes one piece of content at a time', async () => {
    const user = userEvent.setup()
    const grammar = { content_id: 'g1', kind: 'grammar', data: { word: '把', pinyin: 'bǎ', alsoShownOn: [], title: { vi: 'Câu chữ 把' }, pattern: '', explanation: { vi: '' }, examples: [{ zh: '把书给我。', translation: { vi: '' } }], reference: null } }
    const { fake } = setup({ savedSettings: voiced, keys: elevenKey, published: [grammar, topic], tts: (body) => ((body as { action: string }).action === 'generate' ? { data: { made: 1 } } : { data: { voices: [], models: [] } }) })
    const scope = await screen.findByLabelText('Phạm vi')
    expect(within(scope).getAllByRole('option').map((o) => o.textContent)).toEqual(['Tất cả nội dung đã đăng', 'Chủ đề: Ăn', 'Ngữ pháp: 把 · Câu chữ 把'])
    expect(screen.getByText('0 / 3 đoạn có âm thanh với giọng đang lưu.')).toBeInTheDocument()
    await user.selectOptions(scope, 'g1')
    expect(await screen.findByText('0 / 1 đoạn có âm thanh với giọng đang lưu.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Tạo âm thanh còn thiếu (1 đoạn)' }))
    expect(await screen.findByText('Đã tạo 1 đoạn.')).toBeInTheDocument()
    const sent = fake.calls.filter((c) => c.type === 'invoke' && (c.args as { action: string }).action === 'generate')
    expect(sent.flatMap((c) => (c.args as { clips: { text: string }[] }).clips.map((clip) => clip.text))).toEqual(['把书给我。'])
  })

  it('lists words with a polyphonic character to listen to, and fixes how one is read', async () => {
    const user = userEvent.setup()
    const play = vi.fn(async () => {})
    vi.stubGlobal('Audio', class { play = play; pause() {}; addEventListener() {} })
    const words = { content_id: 't2', kind: 'topic_set', data: { name: { vi: 'Chữ' }, description: { vi: 'x' }, icon: '字', itemIds: ['word:长', 'word:茶'], meanings: {} } }
    const { clipKey } = await import('../../../supabase/functions/tts/clipKey.ts')
    const made = await clipKey(voiced as never, { lang: 'zh', text: '长', role: 'zh', slow: false })
    const { fake, fixes } = setup({ savedSettings: voiced, keys: elevenKey, published: [words], files: [`${made}.mp3`], tts: (body) => ({ data: (body as { action: string }).action === 'generate' ? { made: 1 } : { voices: [], models: [] } }) })
    await user.click(await screen.findByText('Nghe lại và sửa cách đọc'))
    expect(screen.getByText('1 đoạn')).toBeInTheDocument() // 茶 has one reading
    expect(screen.getByText('cháng')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Nghe 长' }))
    expect(play).toHaveBeenCalled()
    // The row being heard shows it, and its button stops it
    expect(screen.getByRole('button', { name: 'Dừng nghe 长' })).toHaveTextContent('■ Đang nghe')
    await user.click(screen.getByRole('button', { name: 'Sửa cách đọc' }))
    await user.type(screen.getByLabelText('Đọc thành'), 'zhǎng')
    await user.click(screen.getByRole('button', { name: 'Lưu và tạo lại' }))
    expect(await successToast().findByText('Đã lưu cách đọc và tạo lại đoạn này.')).toBeInTheDocument()
    expect(fixes).toEqual([expect.objectContaining({ lang: 'zh', text: '长', say: 'zhǎng' })])
    expect(fake.calls).toContainEqual({ type: 'invoke', name: 'tts', args: { action: 'generate', clips: [{ lang: 'zh', text: '长', role: 'zh', slow: false, say: 'zhǎng' }] } })
  })

  it('lists every Korean clip to listen to: no polyphone filter, a Korean example, labelled Korean', async () => {
    const user = userEvent.setup()
    const korean = { content_id: 'k1', kind: 'course', data: { title: { vi: 'Hàn' }, description: { vi: '' }, level: null, language: 'ko', chapters: [{ id: 'c', title: { vi: 'C' }, lessons: [{ id: 'l', title: { vi: 'B' }, words: [], vocab: [{ text: '사과', meaning: { vi: 'táo' } }], grammar: [], sentences: [], dialogue: null, questions: [] }] }] } }
    setup({ savedSettings: { ...voiced, voice_ko: 'ko1' }, keys: elevenKey, published: [korean] })
    await user.click(await screen.findByText('Nghe lại và sửa cách đọc'))
    expect(screen.queryByRole('checkbox', { name: text.tts.reviewPolyphones })).not.toBeInTheDocument()
    expect(screen.getByText(text.tts.reviewHintKo)).toBeInTheDocument()
    const row = screen.getByText('사과').closest('li')!
    expect(row).toHaveTextContent('tiếng Hàn')
    expect(within(row).getByText('사과')).toHaveAttribute('lang', 'ko')
  })

  it('waits for every voice the content needs, saved', async () => {
    setup({ savedSettings: { ...voiced, voice_zh: null }, keys: elevenKey, published: [topic] })
    expect(await screen.findByText('Chọn giọng cho các đoạn này rồi lưu trước.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Tạo âm thanh còn thiếu/ })).not.toBeInTheDocument()
  })

  it('makes the Chinese files without Korean voices, and says how many Korean ones wait', async () => {
    const korean = { content_id: 'k1', kind: 'course', data: { title: { vi: 'Hàn' }, description: { vi: '' }, level: null, language: 'ko', chapters: [{ id: 'c', title: { vi: 'C' }, lessons: [{ id: 'l', title: { vi: 'B' }, words: [], vocab: [{ text: '사과', meaning: { vi: 'táo' } }], grammar: [], sentences: [], dialogue: null, questions: [] }] }] } }
    setup({ savedSettings: voiced, keys: elevenKey, published: [topic, korean] })
    expect(await screen.findByRole('button', { name: 'Tạo âm thanh còn thiếu (2 đoạn)' })).toBeEnabled()
    expect(screen.getByText('1 đoạn chưa có giọng (chọn giọng cho ngôn ngữ của nó để tạo).')).toBeInTheDocument()
  })

  it('waits for a key', async () => {
    setup({ savedSettings: voiced, keys: [], published: [topic] })
    expect(await screen.findByText('Nhập khoá của nhà cung cấp đang lưu trước.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Tạo âm thanh còn thiếu (2 đoạn)' })).toBeDisabled()
  })

  it('reports a failure with how many were made', async () => {
    const user = userEvent.setup()
    const refused = { error: Object.assign(new Error('x'), { context: new Response(JSON.stringify({ error: 'quota_exceeded', made: 1 }), { status: 502 }) }) as never }
    setup({ savedSettings: voiced, keys: elevenKey, published: [topic], tts: (body) => ((body as { action: string }).action === 'generate' ? refused : { data: { voices: [], models: [] } }) })
    await user.click(await screen.findByRole('button', { name: 'Tạo âm thanh còn thiếu (2 đoạn)' }))
    expect(await screen.findByText(/^Đã tạo 1 đoạn\. Tài khoản của nhà cung cấp đã hết hạn mức ký tự\.$/)).toBeInTheDocument()
  })
})

describe('AiVoicePage', () => {
  it('is in Cấu hình AI, with one main button, and saves the voices picked by gender', async () => {
    const user = userEvent.setup()
    const { updates } = setup()
    expect(await screen.findByRole('heading', { level: 1, name: 'Giọng đọc' })).toBeInTheDocument()
    await screen.findByRole('checkbox', { name: 'Dùng giọng đọc tạo sẵn' })
    expect(within(screen.getByRole('navigation')).getByRole('link', { name: 'Giọng đọc' })).toHaveAttribute('aria-current', 'page')
    expect(primaryButtons().map((b) => b.textContent)).toEqual(['Lưu cấu hình'])
    expect(screen.getByRole('button', { name: 'Lưu cấu hình' })).toBeDisabled()

    const female = await screen.findByLabelText('Hội thoại: giọng nữ')
    expect(within(female).getAllByRole('option').map((o) => o.textContent)).toEqual(['Chưa chọn', '晓晓 (nữ)'])
    expect(within(screen.getByLabelText('Tiếng Việt: lời giảng')).getAllByRole('option').map((o) => o.textContent)).toEqual(['Chưa chọn', 'Hoài My (nữ)'])
    await user.selectOptions(female, 'zh-CN-XiaoxiaoNeural')
    await user.selectOptions(screen.getByLabelText('Hội thoại: giọng nam'), 'zh-CN-YunxiNeural')
    await user.click(screen.getByRole('checkbox', { name: 'Dùng giọng đọc tạo sẵn' }))
    await user.click(screen.getByRole('button', { name: 'Lưu cấu hình' }))
    expect(await successToast().findByText('Đã lưu cấu hình giọng đọc.')).toBeInTheDocument()
    expect(updates).toEqual([expect.objectContaining({ enabled: true, voice_dialogue_female: 'zh-CN-XiaoxiaoNeural', voice_dialogue_male: 'zh-CN-YunxiNeural', slow_rate: 0.7 })])
  })

  it('takes a key without ever showing it back, and checks it', async () => {
    const user = userEvent.setup()
    const { keyCalls } = setup()
    const eleven = (await screen.findByRole('radio', { name: 'ElevenLabs' })).closest('div')!
    expect(within(eleven).getByText('Chưa có khoá')).toBeInTheDocument()
    await user.click(within(eleven).getByRole('button', { name: 'Nhập khoá' }))
    const input = within(eleven).getByLabelText('Khoá ElevenLabs')
    expect(input).toHaveAttribute('type', 'password')
    await user.type(input, '  sk_secret_123  ')
    await user.click(within(eleven).getByRole('button', { name: 'Lưu khoá' }))
    expect(keyCalls).toEqual([{ p_provider: 'elevenlabs', p_key: 'sk_secret_123' }])
    expect(screen.queryByDisplayValue(/sk_secret/)).not.toBeInTheDocument()

    const azure = screen.getByRole('radio', { name: 'Azure (Microsoft)' }).closest('div')!
    expect(within(azure).getByText('Đã có khoá · …WXYZ (đặt 2026-12-17)')).toBeInTheDocument()
    await user.click(within(azure).getByRole('button', { name: 'Kiểm tra khoá' }))
    expect(await within(azure).findByText('Khoá dùng được: 3 giọng tiếng Trung và tiếng Việt.')).toBeInTheDocument()
  })

  it('says a refused key in plain words, and asks for a key before listing voices', async () => {
    const refused = () => ({ error: Object.assign(new Error('x'), { context: new Response(JSON.stringify({ error: 'bad_key' }), { status: 502 }) }) as never })
    setup({ tts: refused })
    expect(await screen.findByRole('alert', { name: '' })).toHaveTextContent('Khoá không đúng.')
  })

  it.each([
    ['missing_permission', 'Khoá thiếu quyền.'],
    ['free_tier_blocked', 'ElevenLabs chặn gói miễn phí gọi từ máy chủ.'],
  ])('says why ElevenLabs refused the key (%s)', async (code, message) => {
    setup({ tts: () => ({ error: Object.assign(new Error('x'), { context: new Response(JSON.stringify({ error: code }), { status: 502 }) }) as never }) })
    expect(await screen.findByRole('alert', { name: '' })).toHaveTextContent(message)
  })

  it("lists ElevenLabs' models once it has a key, saying which read both languages", async () => {
    const models = [
      { id: 'eleven_multilingual_v2', name: 'Multilingual v2', zh: true, vi: true },
      { id: 'eleven_turbo_v2_5', name: 'Turbo v2.5', zh: true, vi: false },
    ]
    const keys = [{ provider: 'elevenlabs', last4: 'abcd', updated_at: '2026-12-17T08:00:00Z' }]
    const { fake } = setup({ keys, tts: (body) => ((body as { action: string }).action === 'models' ? { data: { models } } : { data: { voices } }) })
    const select = await screen.findByLabelText('Mẫu giọng (model)')
    await waitFor(() =>
      expect(within(select).getAllByRole('option').map((o) => o.textContent)).toEqual([
        'Multilingual v2 · đọc được tiếng Trung và tiếng Việt',
        'Turbo v2.5 · chỉ đọc được tiếng Trung',
      ]),
    )
    expect(fake.calls).toContainEqual({ type: 'invoke', name: 'tts', args: { action: 'models', provider: 'elevenlabs' } })
  })

  it('without the Models permission, lists the usual models instead of an error', async () => {
    const keys = [{ provider: 'elevenlabs', last4: 'abcd', updated_at: '2026-12-17T08:00:00Z' }]
    const refused = { error: Object.assign(new Error('x'), { context: new Response(JSON.stringify({ error: 'missing_permission' }), { status: 502 }) }) as never }
    setup({ keys, tts: (body) => ((body as { action: string }).action === 'models' ? refused : { data: { voices } }) })
    const select = await screen.findByLabelText('Mẫu giọng (model)')
    await waitFor(() => expect(within(select).getAllByRole('option')).toHaveLength(4))
    expect(screen.getByText(text.tts.modelsFallback)).toBeInTheDocument()
    expect(screen.queryByText(/Khoá thiếu quyền/)).not.toBeInTheDocument()
  })

  it('without an ElevenLabs key, keeps the saved model and asks for a key', async () => {
    setup()
    const select = await screen.findByLabelText('Mẫu giọng (model)')
    expect(within(select).getAllByRole('option').map((o) => o.textContent)).toEqual(['eleven_multilingual_v2'])
    expect(screen.getByText('Nhập khoá ElevenLabs để lấy danh sách model.')).toBeInTheDocument()
  })

  it('shows the monthly limit for Azure only', async () => {
    const user = userEvent.setup()
    setup()
    expect(await screen.findByRole('heading', { name: 'Giới hạn ký tự Azure' })).toBeInTheDocument()
    expect(screen.getByText('Tháng này: 0 / 450.000 ký tự')).toBeInTheDocument()
    await user.click(screen.getByRole('radio', { name: 'ElevenLabs' }))
    expect(screen.queryByRole('heading', { name: 'Giới hạn ký tự Azure' })).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Giới hạn ký tự mỗi tháng')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Tốc độ đọc chậm')).toBeInTheDocument()
  })

  it('checks each permission of the ElevenLabs key and shows the plan', async () => {
    const user = userEvent.setup()
    const keys = [{ provider: 'elevenlabs', last4: 'abcd', updated_at: '2026-12-17T08:00:00Z' }]
    const check = {
      results: [
        { check: 'voices', ok: false, failure: 'missing_permission' },
        { check: 'models', ok: true },
        { check: 'speech', ok: false, failure: 'free_tier_blocked' },
        { check: 'plan', ok: true },
      ],
      plan: { tier: 'free', used: 120, limit: 10000 },
    }
    setup({ keys, tts: (body) => ({ check: { data: check }, models: { data: { models: [] } } })[(body as { action: string }).action as 'check'] ?? { data: { voices } } })
    const eleven = (await screen.findByRole('radio', { name: 'ElevenLabs' })).closest('div')!
    await user.click(within(eleven).getByRole('button', { name: 'Kiểm tra quyền' }))
    const report = await within(eleven).findByRole('status', { name: 'Quyền của khoá ElevenLabs' })
    expect(within(report).getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      '✗ Đọc danh sách giọng (Voices): ' + text.tts.errors.missing_permission,
      '✓ Đọc danh sách model (Models): có quyền',
      '✗ Đọc văn bản (Text to Speech, tốn 1 ký tự): ' + text.tts.errors.free_tier_blocked,
      '✓ Xem gói tài khoản (User): có quyền',
    ])
    expect(report).toHaveTextContent('Gói ElevenLabs: free. Đã dùng 120 / 10.000 ký tự trong kỳ. Gói miễn phí thường bị chặn')
  })

  it('without a key for the chosen provider, asks for one', async () => {
    setup({ keys: [] })
    expect(await screen.findByText('Nhập khoá của nhà cung cấp đang chọn để xem danh sách giọng.')).toBeInTheDocument()
  })

  it('plays a preview of the chosen voice', async () => {
    const user = userEvent.setup()
    const play = vi.fn(async () => {})
    vi.stubGlobal('Audio', class { play = play; pause() {}; addEventListener() {} })
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:x'), revokeObjectURL: vi.fn() }))
    const { fake } = setup({ tts: (body) => ((body as { action: string }).action === 'voices' ? { data: { voices } } : { data: { audio: btoa('mp3'), type: 'audio/mpeg' } }) })
    await user.selectOptions(await screen.findByLabelText('Tiếng Trung: từ, câu, ví dụ'), 'zh-CN-XiaoxiaoNeural')
    await user.click(screen.getByRole('button', { name: 'Nghe thử: Tiếng Trung: từ, câu, ví dụ' }))
    await waitFor(() => expect(play).toHaveBeenCalled())
    expect(fake.calls.at(-1)).toEqual({ type: 'invoke', name: 'tts', args: { action: 'preview', provider: 'azure', voice: 'zh-CN-XiaoxiaoNeural', lang: 'zh', text: text.tts.sampleZh } })
  })

  it('reports a preview over the monthly limit', async () => {
    const user = userEvent.setup()
    const over = (body: unknown) =>
      (body as { action: string }).action === 'voices' ? { data: { voices } } : { error: Object.assign(new Error('x'), { context: new Response(JSON.stringify({ error: 'monthly_limit' }), { status: 429 }) }) as never }
    setup({ tts: over })
    await user.selectOptions(await screen.findByLabelText('Tiếng Việt: lời giảng'), 'vi-VN-HoaiMyNeural')
    await user.click(screen.getByRole('button', { name: 'Nghe thử: Tiếng Việt: lời giảng' }))
    expect(await errorToast().findByText('Đã tới giới hạn ký tự của tháng.')).toBeInTheDocument()
  })

  it('picks the Korean voices among the Korean ones, and saves them', async () => {
    const user = userEvent.setup()
    const withKorean = [...voices, { id: 'ko-KR-SunHiNeural', name: '선히', gender: 'female', lang: 'ko' }]
    const { updates } = setup({ tts: () => ({ data: { voices: withKorean } }) })
    const korean = await screen.findByLabelText('Tiếng Hàn: từ, câu, ví dụ')
    expect(within(korean).getAllByRole('option').map((o) => o.textContent)).toEqual(['Chưa chọn', '선히 (nữ)'])
    expect(within(screen.getByLabelText('Tiếng Hàn – hội thoại: giọng nữ')).getAllByRole('option').map((o) => o.textContent)).toEqual(['Chưa chọn', '선히 (nữ)'])
    await user.selectOptions(korean, 'ko-KR-SunHiNeural')
    await user.click(screen.getByRole('button', { name: 'Lưu cấu hình' }))
    expect(await successToast().findByText('Đã lưu cấu hình giọng đọc.')).toBeInTheDocument()
    expect(updates).toEqual([expect.objectContaining({ voice_ko: 'ko-KR-SunHiNeural' })])
  })
})
