import { act, cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { createFakeSupabase, type FakeCall } from '../../test/fakeSupabase.ts'
import { loadAnnotate } from '../reading/pinyinEngine.ts'
import { renderAdmin } from '../../test/renderAdmin.tsx'

const lesson = {
  id: 'l1',
  title: { vi: 'Bài một' },
  words: [] as string[],
  grammar: [] as string[],
  sentences: [] as unknown[],
  dialogue: null,
  questions: [] as unknown[],
}
const draft = {
  title: { vi: 'Khoá' },
  description: { vi: '' },
  level: 1,
  chapters: [{ id: 'ch1', title: { vi: 'Chương' }, lessons: [lesson] }],
}
const row = {
  id: 'c1',
  kind: 'course',
  slug: 'hsk1',
  draft: draft as Record<string, unknown>,
  status: 'draft',
  review_note: null,
  source: '',
  source_confirmed: false,
  author_id: 'me',
  updated_by: 'me',
  created_at: '2026-12-01T00:00:00.000001+00:00',
  updated_at: '2026-12-05T10:00:00.123456+00:00',
}

async function open(listError = false, lessonOverride: Record<string, unknown> = {}, functions: NonNullable<Parameters<typeof createFakeSupabase>[0]>['functions'] = {}, courseOverride: Record<string, unknown> = {}) {
  const tableErrors: Record<string, { code: string; message: string }> = {}
  const user = userEvent.setup()
  const fake = createFakeSupabase({
    session: { userId: 'me', email: 'me@example.com' },
    role: 'teacher',
    tables: { content: [{ ...row, draft: { ...draft, ...courseOverride, chapters: [{ ...draft.chapters[0], lessons: [{ ...lesson, ...lessonOverride }] }] } }], content_published: [], content_revisions: [] },
    tableErrors,
    functions,
    rpc: {
      save_content: (args) => ({
        data: { ...row, draft: (args as { p_draft: unknown }).p_draft },
      }),
    },
  })
  renderAdmin('/content/c1', fake)
  const lessonButton = await screen.findByRole('button', { name: /^Bài 1 · Bài một/ })
  if (listError) tableErrors.content = { code: 'X', message: 'down' }
  await user.click(lessonButton)
  return { user, fake }
}

async function saved(user: ReturnType<typeof userEvent.setup>, fake: { calls: FakeCall[] }) {
  await user.click(screen.getByRole('button', { name: 'Lưu nháp' }))
  await waitFor(() => expect(fake.calls.some((c) => c.type === 'rpc' && c.name === 'save_content')).toBe(true))
  const call = fake.calls.find((c) => c.type === 'rpc' && c.name === 'save_content')!
  const d = (call.args as { p_draft: typeof draft }).p_draft
  return d.chapters[0]!.lessons[0] as Record<string, any>
}

const tab = (user: ReturnType<typeof userEvent.setup>, name: RegExp) => user.click(screen.getByRole('tab', { name }))

describe('LessonEditor', () => {
  it('adds a word and its meaning', async () => {
    const { user, fake } = await open()
    await user.type(await screen.findByRole('searchbox', { name: 'Tìm từ' }), '水')
    const results = await screen.findByRole('list', {
      name: 'Kết quả tìm kiếm',
    })
    await user.click((await within(results).findAllByRole('button', { name: /^Thêm 水 / }))[0]!)
    await user.type(await screen.findByLabelText(/^Nghĩa tiếng Việt: /), 'nước')
    const saved1 = await saved(user, fake)
    expect(saved1.words).toHaveLength(1)
    expect(Object.values(saved1.meanings)).toEqual([{ vi: 'nước' }])
    expect(Object.keys(saved1)).toEqual(['id', 'title', 'words', 'meanings', 'grammar', 'sentences', 'dialogue', 'questions'])
  })

  it('has the lecture tab first; a draft block reaches the saved lesson, and removing the last one removes the key', async () => {
    const { user, fake } = await open()
    expect(screen.getAllByRole('tab')[0]).toHaveTextContent('Bài giảng (0)')
    await tab(user, /^Bài giảng/)
    await user.click(screen.getByRole('button', { name: 'Thêm lời giảng' }))
    await user.click(screen.getByRole('button', { name: 'Thêm ví dụ' }))
    await user.type(screen.getByLabelText('Khối 1, ví dụ 1: nghĩa (tiếng Việt)'), 'nước')
    // Typing before the pinyin engine is in gives no pinyin, and a retry would type again
    await loadAnnotate()
    await act(async () => {})
    await user.type(screen.getByLabelText('Khối 1, ví dụ 1: chữ Hán'), '水')
    await waitFor(() => expect(screen.getByLabelText('Khối 1, ví dụ 1: pinyin')).toHaveValue('shuǐ'))
    expect(screen.getByRole('tab', { name: 'Bài giảng (1)' })).toBeInTheDocument()
    const l = await saved(user, fake)
    expect(l.lecture).toStrictEqual([{ type: 'say', text: { vi: '' }, examples: [{ zh: '水', pinyin: 'shuǐ', meaning: { vi: 'nước' } }] }])
  })

  it('removes the lecture key with the last block', async () => {
    const { user, fake } = await open(false, { lecture: [{ type: 'say', text: { vi: 'x' }, examples: [] }] })
    await tab(user, /^Bài giảng/)
    await user.click(screen.getByRole('button', { name: 'Xoá khối 1' }))
    expect(Object.keys(await saved(user, fake))).not.toContain('lecture')
  })

  it('drafts a sentence with pinyin and sets its blank', async () => {
    const { user, fake } = await open()
    await tab(user, /^Câu mẫu/)
    const add = screen.getByRole('button', { name: 'Thêm câu' })
    expect(add).toBeDisabled()
    await user.type(screen.getByLabelText('Câu mẫu (mỗi câu một dòng, chữ Hán)'), '我喝水。')
    await waitFor(() => expect(add).toBeEnabled())
    await user.click(add)
    await user.selectOptions(await screen.findByLabelText('Ô trống câu 1'), '水')
    const l = await saved(user, fake)
    expect(l.sentences[0].words).toContainEqual({ text: '水', pinyin: 'shuǐ' })
    expect(l.sentences[0].blank).toBe(l.sentences[0].words.findIndex((w: { text: string }) => w.text === '水'))
  })

  it('offers only Han-only words as the blank', async () => {
    const { user } = await open()
    await tab(user, /^Câu mẫu/)
    await user.type(screen.getByLabelText('Câu mẫu (mỗi câu một dòng, chữ Hán)'), '我有3个苹果。')
    const add = screen.getByRole('button', { name: 'Thêm câu' })
    await waitFor(() => expect(add).toBeEnabled())
    await user.click(add)
    const options = within(await screen.findByLabelText('Ô trống câu 1')).getAllByRole('option')
    expect(options.length).toBeGreaterThan(1)
    for (const option of options.slice(1)) expect(option.textContent).toMatch(/^\p{Script=Han}+$/u)
  })

  it('does not hand the open word panel of a deleted sentence to the next one', async () => {
    const { user } = await open()
    await tab(user, /^Câu mẫu/)
    await user.type(screen.getByLabelText('Câu mẫu (mỗi câu một dòng, chữ Hán)'), '你好。{Enter}我好。')
    const add = screen.getByRole('button', { name: 'Thêm câu' })
    await waitFor(() => expect(add).toBeEnabled())
    await user.click(add)
    await user.click(within((await screen.findAllByRole('group', { name: 'Các từ' }))[0]!).getAllByRole('button')[0]!)
    expect(screen.getAllByLabelText('Pinyin')).toHaveLength(1)
    await user.click(screen.getByRole('button', { name: 'Xoá câu mẫu 1' }))
    expect(screen.queryByLabelText('Pinyin')).not.toBeInTheDocument()
  })

  it('drafts a dialogue with no questions, and removes it', async () => {
    const { user, fake } = await open()
    await tab(user, /^Hội thoại/)
    await user.click(screen.getByRole('button', { name: 'Thêm hội thoại' }))
    await user.type(screen.getByLabelText('Văn bản tiếng Trung'), '小王：你去哪儿？')
    await user.click(screen.getByRole('button', { name: 'Tạo bản nháp' }))
    await screen.findByRole('button', { name: 'Bỏ người nói' })
    const l = await saved(user, fake)
    expect(l.dialogue.questions).toEqual([])
    expect(l.dialogue.paragraphs).toHaveLength(1)
    await user.click(screen.getByRole('button', { name: 'Xoá hội thoại' }))
    expect(screen.queryByLabelText('Văn bản tiếng Trung')).not.toBeInTheDocument()
  })

  it('shows an existing dialogue first, the paste boxes only behind "Thay bằng văn bản mới"', async () => {
    const w = (t: string) => ({ words: [{ text: t }], translation: { vi: 'x' } })
    const dialogue = { title: w(''), level: null, tags: [], paragraphs: [{ speaker: w('王'), sentences: [w('你好')] }], questions: [], vocabulary: [] }
    const { user } = await open(false, { dialogue })
    await tab(user, /^Hội thoại/)
    expect(screen.getByRole('button', { name: 'Bỏ người nói' })).toBeInTheDocument()
    expect(screen.queryByLabelText('Văn bản tiếng Trung')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Thay bằng văn bản mới' }))
    expect(screen.getByLabelText('Văn bản tiếng Trung')).toBeInTheDocument()
  })

  it('adds a question and picks the second option', async () => {
    const { user, fake } = await open()
    await tab(user, /^Câu hỏi/)
    await user.click(screen.getByRole('button', { name: 'Thêm câu hỏi' }))
    await user.type(screen.getByLabelText('Câu hỏi 1 (tiếng Việt)'), 'Ai?')
    await user.type(screen.getByLabelText('Câu hỏi 1 đáp án 1 (tiếng Việt)'), 'A')
    await user.type(screen.getByLabelText('Câu hỏi 1 đáp án 2 (tiếng Việt)'), 'B')
    await user.click(screen.getByLabelText('Câu hỏi 1: chọn đáp án 2 là đúng'))
    const l = await saved(user, fake)
    expect(l.questions).toEqual([{ prompt: { vi: 'Ai?' }, options: [{ vi: 'A' }, { vi: 'B' }], answer: 1 }])
  })

  const addSlug = async (user: ReturnType<typeof userEvent.setup>, slug: string) => {
    await user.type(screen.getByLabelText(/^Thêm ghi chú ngữ pháp/), slug)
    await user.keyboard('{Enter}')
  }

  it('lists the grammar notes of the lesson by title, adds one and removes one', async () => {
    const { user, fake } = await open(false, { grammar: ['de-possession'] })
    await tab(user, /^Ngữ pháp/)
    const list = screen.getByRole('list', { name: 'Ghi chú ngữ pháp của bài' })
    expect(within(list).getByText(/\(de-possession\)/)).toBeInTheDocument()
    await addSlug(user, 'ba-disposal')
    expect(within(list).getAllByRole('listitem')).toHaveLength(2)
    expect(screen.getByLabelText(/^Thêm ghi chú ngữ pháp/)).toHaveValue('')
    await user.click(screen.getByRole('button', { name: 'Bỏ ghi chú de-possession khỏi bài' }))
    const l = await saved(user, fake)
    expect(l.grammar).toEqual(['ba-disposal'])
  })

  it('warns about an unknown grammar slug only', async () => {
    const { user } = await open()
    await tab(user, /^Ngữ pháp/)
    await addSlug(user, 'de-possession')
    await addSlug(user, 'khong-co')
    expect(screen.getByText('Chưa có ghi chú ngữ pháp: khong-co')).toBeInTheDocument()
  })

  it('refuses an invalid grammar slug with an error', async () => {
    const { user } = await open()
    await tab(user, /^Ngữ pháp/)
    await addSlug(user, 'Ba ba')
    expect(screen.getByRole('alert', { name: '' })).toHaveTextContent('Slug không hợp lệ')
    expect(screen.getByRole('alert', { name: '' })).toHaveTextContent('Ba ba')
    expect(screen.queryByRole('list', { name: 'Ghi chú ngữ pháp của bài' })).not.toBeInTheDocument()
  })

  it('still opens when the grammar list fails to load', async () => {
    const { user } = await open(true)
    await tab(user, /^Ngữ pháp/)
    expect(screen.getByLabelText(/^Thêm ghi chú ngữ pháp/)).toBeInTheDocument()
  })

  it('shows counts on the tabs', async () => {
    await open()
    expect(screen.getByRole('tab', { name: 'Từ mới (0)' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('tab', { name: 'Câu mẫu (0)' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Câu hỏi (0)' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Ngữ pháp (0)' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Hội thoại' })).toBeInTheDocument()
  })

  it('keeps pasted sentence text when switching tabs', async () => {
    const { user } = await open()
    await tab(user, /^Câu mẫu/)
    await user.type(screen.getByLabelText('Câu mẫu (mỗi câu một dòng, chữ Hán)'), '我是学生。')
    await tab(user, /^Từ mới/)
    expect(screen.getByLabelText('Câu mẫu (mỗi câu một dòng, chữ Hán)')).not.toBeVisible()
    await tab(user, /^Câu mẫu/)
    expect(screen.getByLabelText('Câu mẫu (mỗi câu một dòng, chữ Hán)')).toHaveValue('我是学生。')
  })

  it('keeps a half-typed grammar slug when switching tabs', async () => {
    const { user } = await open()
    await tab(user, /^Ngữ pháp/)
    await user.type(screen.getByLabelText(/^Thêm ghi chú ngữ pháp/), 'de-poss')
    await tab(user, /^Hội thoại/)
    await tab(user, /^Ngữ pháp/)
    expect(screen.getByLabelText(/^Thêm ghi chú ngữ pháp/)).toHaveValue('de-poss')
  })

  describe('AI questions', () => {
    const w = (t: string, vi: string) => ({ words: [{ text: t }], translation: { vi } })
    const dialogue = { title: w('', ''), level: null, tags: [], paragraphs: [{ speaker: w('王', 'Vương'), sentences: [w('你好', 'Xin chào')] }], questions: [], vocabulary: [] }
    const q = (n: number) => ({ prompt: { vi: `Q${n}` }, options: [{ vi: 'a' }, { vi: 'b' }], answer: 0 })
    const aiQuestions = { name: 'AI viết câu hỏi' }

    it('shows the button only with a dialogue and fewer than 4 questions', async () => {
      const a = await open()
      await tab(a.user, /^Câu hỏi/)
      expect(screen.queryByRole('button', aiQuestions)).not.toBeInTheDocument()
      cleanup()
      const b = await open(false, { dialogue, questions: [1, 2, 3, 4].map(q) })
      await tab(b.user, /^Câu hỏi/)
      expect(screen.queryByRole('button', aiQuestions)).not.toBeInTheDocument()
      cleanup()
      const c = await open(false, { dialogue, questions: [q(1)] })
      await tab(c.user, /^Câu hỏi/)
      expect(screen.getByRole('button', aiQuestions)).toBeInTheDocument()
    })

    it('appends the returned questions', async () => {
      let sent: unknown
      const { user, fake } = await open(false, { dialogue, questions: [q(1)] }, {
        'ai-fill': (body) => {
          sent = body
          return { data: { questions: [{ prompt: 'Ai nói?', options: ['Vương', 'Lý', 'Trần'], answer: 2 }] } }
        },
      })
      await tab(user, /^Câu hỏi/)
      await user.click(screen.getByRole('button', aiQuestions))
      expect(await screen.findByText('Đã thêm 1 câu hỏi.')).toBeInTheDocument()
      expect(sent).toEqual({
        kind: 'questions',
        dialogue: [{ speaker: '王', zh: '你好', vi: 'Xin chào' }],
        existing: ['Q1'],
        count: 3,
      })
      expect(screen.getByLabelText('Câu hỏi 2 (tiếng Việt)')).toHaveValue('Ai nói?')
      expect(screen.getByLabelText('Câu hỏi 2: chọn đáp án 3 là đúng')).toBeChecked()
      expect(await saved(user, fake)).toMatchObject({ questions: [q(1), { prompt: { vi: 'Ai nói?' }, answer: 2 }] })
    })

    it('sends only the turns that fit the server bounds, speaker cut to 20', async () => {
      let sent: { dialogue: { speaker: string; zh: string; vi: string }[]; existing: string[] } | undefined
      const long = {
        ...dialogue,
        paragraphs: [{ speaker: w('S'.repeat(25), ''), sentences: Array.from({ length: 70 }, () => w('a'.repeat(300), 'b'.repeat(300))) }],
      }
      const { user } = await open(false, { dialogue: long, questions: [q(1)] }, {
        'ai-fill': (body) => {
          sent = body as typeof sent
          return { data: { questions: [] } }
        },
      })
      await tab(user, /^Câu hỏi/)
      await user.click(screen.getByRole('button', aiQuestions))
      await waitFor(() => expect(sent).toBeDefined())
      const total = [...sent!.dialogue.flatMap((t) => [t.speaker, t.zh, t.vi]), ...sent!.existing].join('').length
      expect(sent!.dialogue[0]!.speaker).toBe('S'.repeat(20))
      expect(sent!.dialogue.length).toBeLessThan(60)
      expect(total).toBeLessThanOrEqual(20000)
      expect(total).toBeGreaterThan(20000 - 621)
    })

    it('skips returned questions that repeat an existing prompt', async () => {
      const { user } = await open(false, { dialogue, questions: [q(1)] }, {
        'ai-fill': () => ({ data: { questions: [{ prompt: ' q1 ', options: ['x', 'y', 'z'], answer: 0 }, { prompt: 'Mới?', options: ['x', 'y', 'z'], answer: 1 }] } }),
      })
      await tab(user, /^Câu hỏi/)
      await user.click(screen.getByRole('button', aiQuestions))
      expect(await screen.findByText('Đã thêm 1 câu hỏi.')).toBeInTheDocument()
      expect(screen.getByLabelText('Câu hỏi 2 (tiếng Việt)')).toHaveValue('Mới?')
      expect(screen.queryByLabelText('Câu hỏi 3 (tiếng Việt)')).not.toBeInTheDocument()
    })

    it('shows the error and adds nothing', async () => {
      const { user } = await open(false, { dialogue, questions: [] }, {
        'ai-fill': () => ({ error: { context: new Response(JSON.stringify({ error: 'daily_limit' }), { status: 429 }) } } as never),
      })
      await tab(user, /^Câu hỏi/)
      await user.click(screen.getByRole('button', aiQuestions))
      expect(await screen.findByText('Đã hết lượt AI hôm nay.')).toBeInTheDocument()
      expect(screen.queryByLabelText('Câu hỏi 1 (tiếng Việt)')).not.toBeInTheDocument()
    })
  })
})

describe('LessonEditor, Korean course', () => {
  const apple = { text: '사과', meaning: { vi: 'quả táo' } }
  const openKo = (lessonOverride: Record<string, unknown> = {}) => open(false, { vocab: [apple], ...lessonOverride }, {}, { language: 'ko' })

  it('edits its own vocabulary instead of searching the dictionary, and has no grammar tab', async () => {
    const { user } = await openKo()
    expect(screen.getByRole('tab', { name: 'Từ mới (1)' })).toBeInTheDocument()
    expect(screen.queryByRole('tab', { name: /^Ngữ pháp/ })).not.toBeInTheDocument()
    await tab(user, /^Từ mới/)
    expect(screen.queryByRole('searchbox', { name: 'Tìm từ' })).not.toBeInTheDocument()
    expect(screen.getByLabelText('Từ 1: từ')).toHaveValue('사과')
  })

  it('drafts a Korean sentence linked to its vocabulary word, edited with a base instead of pinyin', async () => {
    const { user, fake } = await openKo()
    await tab(user, /^Câu mẫu/)
    await user.type(screen.getByLabelText('Câu mẫu (mỗi câu một dòng, tiếng Hàn)'), '사과를 먹어요.')
    await user.click(screen.getByRole('button', { name: 'Thêm câu' }))
    await user.click(screen.getByRole('button', { name: '사과를' }))
    expect(screen.getByLabelText('Từ gốc')).toHaveValue('사과')
    expect(screen.queryByLabelText('Pinyin')).not.toBeInTheDocument()
    const l = await saved(user, fake)
    expect(l.sentences[0].words).toEqual([{ text: '사과를', base: '사과' }, { text: ' ' }, { text: '먹어요' }, { text: '.' }])
    // The space is kept but is no word button
    expect(within(screen.getAllByRole('group', { name: 'Các từ' })[0]!).getAllByRole('button').map((b) => b.textContent)).toEqual(['사과를', '먹어요', '.'])
  })

  it('links sentence words to a vocabulary word added later', async () => {
    const { user, fake } = await openKo({ vocab: [], sentences: [{ words: [{ text: '사과를' }], translation: { vi: 'x' } }] })
    await tab(user, /^Từ mới/)
    await user.click(screen.getByRole('button', { name: 'Thêm từ' }))
    await user.type(screen.getByLabelText('Từ 1: từ'), '사과')
    const l = await saved(user, fake)
    expect(l.sentences[0].words).toEqual([{ text: '사과를', base: '사과' }])
  })

  it('drafts a Korean dialogue from pasted text', async () => {
    const { user, fake } = await openKo()
    await tab(user, /^Hội thoại/)
    await user.click(screen.getByRole('button', { name: 'Thêm hội thoại' }))
    await user.type(screen.getByLabelText('Tiêu đề tiếng Hàn'), '인사')
    await user.type(screen.getByLabelText('Văn bản tiếng Hàn'), '민수: 사과를 먹어요.')
    await user.click(screen.getByRole('button', { name: 'Tạo bản nháp' }))
    const l = await saved(user, fake)
    expect(l.dialogue.paragraphs[0].speaker.words[0].text).toBe('민수')
    expect(l.dialogue.paragraphs[0].sentences[0].words[0]).toEqual({ text: '사과를', base: '사과' })
  })

  it('writes lecture examples in Korean, with no pinyin, and can show how to write the first', async () => {
    const { user, fake } = await openKo()
    await tab(user, /^Bài giảng/)
    await user.click(screen.getByRole('button', { name: 'Thêm lời giảng' }))
    await user.click(screen.getByRole('button', { name: 'Thêm ví dụ' }))
    await user.type(screen.getByLabelText('Khối 1, ví dụ 1: tiếng Hàn'), '사과')
    expect(screen.queryByLabelText('Khối 1, ví dụ 1: pinyin')).not.toBeInTheDocument()
    expect(screen.getByLabelText(/^Khối 1: hiện cách viết/)).toBeInTheDocument()
    // AI drafts Korean lectures too (step 4b-1)
    expect(screen.getByRole('button', { name: 'AI soạn bài giảng' })).toBeInTheDocument()
    const l = await saved(user, fake)
    expect(l.lecture[0].examples).toEqual([{ zh: '사과', pinyin: '' }])
  })

  it('asks AI for questions about a Korean dialogue, saying it is Korean', async () => {
    const dialogue = { title: { words: [{ text: '인사' }], translation: { vi: 'Chào' } }, level: null, tags: [], paragraphs: [{ sentences: [{ words: [{ text: '안녕' }], translation: { vi: 'Chào' } }] }], questions: [], vocabulary: [] }
    const { user, fake } = await openKo({ dialogue })
    await tab(user, /^Câu hỏi/)
    await user.click(screen.getByRole('button', { name: 'AI viết câu hỏi' }))
    await waitFor(() => expect(fake.calls.some((c) => c.type === 'invoke' && (c.args as { kind?: string }).kind === 'questions')).toBe(true))
    expect(fake.calls.find((c) => c.type === 'invoke' && (c.args as { kind?: string }).kind === 'questions')!.args).toMatchObject({ language: 'ko' })
  })

  it('keeps a base the teacher cleared when a vocabulary meaning is edited', async () => {
    const { user, fake } = await openKo({ vocab: [{ text: '이', meaning: { vi: 'này' } }], sentences: [{ words: [{ text: '이름' }], translation: { vi: 'tên' } }] })
    await tab(user, /^Từ mới/)
    await user.type(screen.getByLabelText('Từ 1: nghĩa tiếng Anh'), 'this')
    const l = await saved(user, fake)
    expect(l.sentences[0].words).toEqual([{ text: '이름' }])
  })

  it('follows a vocabulary word the teacher retypes, keeping a hand-picked base', async () => {
    const { user, fake } = await openKo({ vocab: [{ text: '먹다', meaning: { vi: 'ăn' } }], sentences: [{ words: [{ text: '먹어요', base: '먹다' }], translation: { vi: 'ăn' } }] })
    await tab(user, /^Từ mới/)
    await user.type(screen.getByLabelText('Từ 1: từ'), '!')
    const l = await saved(user, fake)
    expect(l.sentences[0].words).toEqual([{ text: '먹어요', base: '먹다!' }])
  })

  it('names the listening of a Korean quiz Korean', async () => {
    const { user } = await openKo({ lecture: [{ type: 'ask', question: { prompt: { vi: 'Nghe' }, options: [{ vi: 'a' }, { vi: 'b' }], answer: 0 } }] })
    await tab(user, /^Bài giảng/)
    expect(screen.getByLabelText('Khối 1: tiếng Hàn để nghe')).toBeInTheDocument()
  })
})
