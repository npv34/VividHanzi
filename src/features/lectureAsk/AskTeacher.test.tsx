import { useEffect, useState } from 'react'
import { act, cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setUiLocale } from '../../i18n/index.ts'
import { renderWithProviders } from '../../test/renderWithProviders.tsx'
import { getLanguagePack } from '../../languages/index.ts'
import { LanguagePackContext } from '../../languages/LanguagePackContext.ts'
import { AccountContext } from '../account/accountContext.ts'
import type { AskBlock, LectureBlock, SayBlock } from '../content/lecture.ts'
import { LectureQuestion } from '../lessons/components/LectureQuestion.tsx'
import { AskTeacher } from './AskTeacher.tsx'
import { LectureAskProvider } from './LectureAskProvider.tsx'

const config = vi.hoisted(() => ({ value: { url: 'u', publishableKey: 'k' } as { url: string; publishableKey: string } | null }))
const invoke = vi.hoisted(() => vi.fn())
vi.mock('../account/supabase.ts', async (original) => ({
  ...(await original<typeof import('../account/supabase.ts')>()),
  getSupabaseConfig: () => config.value,
  loadSupabaseClient: () => Promise.resolve({ functions: { invoke } }),
}))
const speech = vi.hoisted(() => ({ stopSpeaking: vi.fn() }))
vi.mock('../speech/speech.ts', async (original) => ({ ...(await original<typeof import('../speech/speech.ts')>()), ...speech }))

const say = (vi_: string): SayBlock => ({ type: 'say', text: { vi: vi_ }, examples: [] })
const first = say('Thanh 3 xuống rồi lên.')
const second = say('Thanh 4 đi xuống.')
const quiz: AskBlock = { type: 'ask', question: { prompt: { vi: 'Thanh mấy?' }, options: [{ vi: 'Thanh 3' }, { vi: 'Thanh 4' }], answer: 0 }, explain: { vi: 'Xuống rồi lên.' } }

const noop = () => Promise.resolve()
const account = (signedIn: boolean, enabled = true) => ({
  enabled, loading: false, user: signedIn ? { id: 'u', email: null } : null, syncStatus: 'idle' as const, signInWithGoogle: noop, sendEmailLink: noop, signOut: noop,
})

function setup(block: LectureBlock = first, { signedIn = true, wrap = true, korean = false }: { signedIn?: boolean; wrap?: boolean; korean?: boolean } = {}) {
  let show!: (b: LectureBlock) => void
  function Harness() {
    const [b, setB] = useState(block)
    useEffect(() => {
      show = setB
    }, [])
    return (
      <AccountContext value={account(signedIn)}>
        <LanguagePackContext value={getLanguagePack(korean ? 'ko' : 'zh')}>
        {wrap ? (
          <LectureAskProvider lesson="Thanh điệu">
            <AskTeacher key={JSON.stringify(b)} block={b} />
          </LectureAskProvider>
        ) : (
          <AskTeacher block={b} />
        )}
        </LanguagePackContext>
      </AccountContext>
    )
  }
  const r = renderWithProviders(<Harness />)
  return { ...r, show: (b: LectureBlock) => act(() => show(b)) }
}

const reply = (answer: string, remaining: number) => ({ data: { answer, remaining }, error: null })
const failure = (status: number, code?: string) => ({
  data: null,
  error: { context: new Response(code ? JSON.stringify({ error: code }) : 'x', { status }) },
})
const asks = () => invoke.mock.calls.filter(([, o]) => !o.body.peek)
const open = async (user: ReturnType<typeof userEvent.setup>) => user.click(await screen.findByRole('button', { name: 'Hỏi giảng viên' }))
const ask = async (user: ReturnType<typeof userEvent.setup>, question: string) => {
  await user.type(screen.getByRole('textbox', { name: 'Câu hỏi của bạn' }), question)
  await user.click(screen.getByRole('button', { name: /^Gửi/ }))
}

let online = true
beforeEach(() => {
  setUiLocale('vi')
  config.value = { url: 'u', publishableKey: 'k' }
  online = true
  vi.spyOn(navigator, 'onLine', 'get').mockImplementation(() => online)
  speech.stopSpeaking.mockClear()
  invoke.mockReset().mockImplementation((_name: string, o: { body: { peek?: boolean } }) =>
    Promise.resolve(o.body.peek ? { data: { enabled: true, remaining: 8 }, error: null } : reply('Thanh 3 thấp và dài. (nǐ)', 7)),
  )
})
afterEach(() => {
  cleanup()
  setUiLocale('en')
  vi.restoreAllMocks()
})

describe('AskTeacher: the language taught', () => {
  it('tells the teacher a Korean lecture is Korean, and says nothing for Chinese', async () => {
    const user = userEvent.setup()
    setup(first, { korean: true })
    await open(user)
    await ask(user, 'Một')
    await waitFor(() => expect(asks()).toHaveLength(1))
    expect(asks()[0]![1].body).toMatchObject({ studied: 'ko' })
    cleanup()
    invoke.mockClear()
    setup()
    await open(user)
    await ask(user, 'Hai')
    await waitFor(() => expect(asks()).toHaveLength(1))
    expect('studied' in asks()[0]![1].body).toBe(false)
  })
})

describe('AskTeacher: where the reply lands', () => {
  it('brings each new reply into view: a long panel grows below the fold', async () => {
    const scrolled: string[] = []
    Element.prototype.scrollIntoView = function () {
      scrolled.push(this.textContent ?? '')
    }
    try {
      const user = userEvent.setup()
      setup()
      await open(user)
      await ask(user, 'Một')
      await screen.findByText('Thanh 3 thấp và dài. (nǐ)')
      expect(scrolled.at(-1)).toMatch(/Một.*Thanh 3 thấp/)
      await ask(user, 'Hai')
      await waitFor(() => expect(scrolled.at(-1)).toMatch(/Hai.*Thanh 3 thấp/))
    } finally {
      Reflect.deleteProperty(Element.prototype, 'scrollIntoView')
    }
  })
})

describe('AskTeacher: whether there is a button', () => {
  it('renders nothing outside a lecture (the admin preview)', () => {
    setup(first, { wrap: false })
    expect(screen.queryByRole('button', { name: 'Hỏi giảng viên' })).not.toBeInTheDocument()
    expect(invoke).not.toHaveBeenCalled()
  })

  it('has none without a Supabase project', async () => {
    config.value = null
    setup()
    await act(async () => {})
    expect(screen.queryByRole('button', { name: 'Hỏi giảng viên' })).not.toBeInTheDocument()
    expect(invoke).not.toHaveBeenCalled()
  })

  it('has none when the admin turned it off', async () => {
    invoke.mockResolvedValue({ data: { enabled: false }, error: null })
    setup()
    await waitFor(() => expect(invoke).toHaveBeenCalledTimes(1))
    expect(screen.queryByRole('button', { name: 'Hỏi giảng viên' })).not.toBeInTheDocument()
  })

  it('has none when the first peek fails while online', async () => {
    invoke.mockResolvedValue(failure(500, 'server_error'))
    setup()
    await waitFor(() => expect(invoke).toHaveBeenCalledTimes(1))
    await act(async () => {})
    expect(screen.queryByRole('button', { name: 'Hỏi giảng viên' })).not.toBeInTheDocument()
  })

  it('links a guest to the profile page', async () => {
    invoke.mockResolvedValue({ data: { enabled: true }, error: null })
    setup(first, { signedIn: false })
    expect(await screen.findByRole('link', { name: /Đăng nhập/ })).toHaveAttribute('href', '/profile')
  })

  it('is disabled offline, and peeks again when the network is back', async () => {
    online = false
    setup()
    expect(await screen.findByRole('button', { name: /Cần có mạng để hỏi/ })).toBeDisabled()
    expect(invoke).not.toHaveBeenCalled()
    online = true
    act(() => window.dispatchEvent(new Event('online')))
    expect(await screen.findByRole('button', { name: 'Hỏi giảng viên' })).toBeEnabled()
    expect(invoke).toHaveBeenCalledTimes(1)
  })

  it('peeks once per lecture, not once per block', async () => {
    const { show } = setup()
    await screen.findByRole('button', { name: 'Hỏi giảng viên' })
    show(second)
    await screen.findByRole('button', { name: 'Hỏi giảng viên' })
    expect(invoke).toHaveBeenCalledTimes(1)
  })

  it('invites a guest to sign in on one block only; someone signed in can ask on every block', async () => {
    const both = (signedIn: boolean) => (
      <AccountContext value={account(signedIn)}>
        <LectureAskProvider lesson="L" inviteOn={second}>
          <div data-testid="first"><AskTeacher block={first} /></div>
          <div data-testid="second"><AskTeacher block={second} /></div>
        </LectureAskProvider>
      </AccountContext>
    )
    const guest = renderWithProviders(both(false))
    expect(await within(screen.getByTestId('second')).findByRole('link', { name: 'Đăng nhập để hỏi giảng viên' })).toBeInTheDocument()
    expect(screen.getByTestId('first')).toBeEmptyDOMElement()
    guest.unmount()
    renderWithProviders(both(true))
    expect(await screen.findAllByRole('button', { name: 'Hỏi giảng viên' })).toHaveLength(2)
  })

  it('in a quiz appears only after checking', async () => {
    const user = userEvent.setup()
    renderWithProviders(
      <AccountContext value={account(true)}>
        <LectureAskProvider lesson="L">
          <LectureQuestion block={quiz} onAnswer={() => {}} />
        </LectureAskProvider>
      </AccountContext>,
    )
    await act(async () => {})
    expect(screen.queryByRole('button', { name: 'Hỏi giảng viên' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Thanh 3' }))
    await user.click(screen.getByRole('button', { name: 'Kiểm tra' }))
    expect(await screen.findByRole('button', { name: 'Hỏi giảng viên' })).toBeInTheDocument()
  })
})

const quizView = (onAnswer: () => void, acct = account(true)) => (
  <AccountContext value={acct}>
    <LectureAskProvider lesson="L">
      <LectureQuestion block={quiz} onAnswer={onAnswer} />
    </LectureAskProvider>
  </AccountContext>
)
const checkedQuiz = async (user: ReturnType<typeof userEvent.setup>, onAnswer: () => void) => {
  renderWithProviders(quizView(onAnswer))
  await user.click(screen.getByRole('button', { name: 'Thanh 3' }))
  await user.click(screen.getByRole('button', { name: 'Kiểm tra' }))
  await open(user)
}

describe('AskTeacher: fix round 1', () => {
  it('going offline and back keeps the typed question; sending waits for the network', async () => {
    const user = userEvent.setup()
    setup()
    await open(user)
    await user.type(screen.getByRole('textbox', { name: 'Câu hỏi của bạn' }), 'abc')
    online = false
    act(() => window.dispatchEvent(new Event('offline')))
    expect(screen.getByRole('textbox', { name: 'Câu hỏi của bạn' })).toHaveValue('abc')
    expect(screen.getByRole('button', { name: 'Gửi' })).toBeDisabled()
    expect(screen.getByText('Cần có mạng để hỏi')).toBeInTheDocument()
    online = true
    act(() => window.dispatchEvent(new Event('online')))
    expect(screen.getByRole('textbox', { name: 'Câu hỏi của bạn' })).toHaveValue('abc')
    expect(screen.getByRole('button', { name: 'Gửi' })).toBeEnabled()
  })

  it('a closed panel offline is a disabled button', async () => {
    setup()
    await screen.findByRole('button', { name: 'Hỏi giảng viên' })
    online = false
    act(() => window.dispatchEvent(new Event('offline')))
    expect(screen.getByRole('button', { name: /Cần có mạng để hỏi/ })).toBeDisabled()
  })

  it('an offline guest is not invited to sign in', async () => {
    online = false
    setup(first, { signedIn: false })
    expect(await screen.findByRole('button', { name: /Cần có mạng để hỏi/ })).toBeDisabled()
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
  })

  it('while the account loads, nothing peeks and no sign-in link shows; then one peek', async () => {
    let setAcct!: (a: ReturnType<typeof account>) => void
    function Harness() {
      const [a, setA] = useState({ ...account(false), loading: true })
      useEffect(() => {
        setAcct = setA
      }, [])
      return (
        <AccountContext value={a}>
          <LectureAskProvider lesson="L">
            <AskTeacher block={first} />
          </LectureAskProvider>
        </AccountContext>
      )
    }
    renderWithProviders(<Harness />)
    await act(async () => {})
    expect(invoke).not.toHaveBeenCalled()
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
    act(() => setAcct(account(true)))
    expect(await screen.findByRole('button', { name: 'Hỏi giảng viên' })).toBeInTheDocument()
    expect(invoke).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
  })

  it('keeps focus in the panel after sending, so Enter does not leave the quiz', async () => {
    const user = userEvent.setup()
    const onAnswer = vi.fn()
    await checkedQuiz(user, onAnswer)
    await user.type(screen.getByRole('textbox', { name: 'Câu hỏi của bạn' }), 'x')
    await user.click(screen.getByRole('button', { name: 'Gửi' }))
    expect(screen.getByRole('textbox', { name: 'Câu hỏi của bạn' })).toHaveFocus()
    await screen.findByText('Thanh 3 thấp và dài. (nǐ)')
    await user.keyboard('{Enter}')
    expect(onAnswer).not.toHaveBeenCalled()
  })

  it.each([
    ['app_limit', 429],
    ['daily_limit', 429],
    ['unauthorized', 401],
    ['provider_error', 502],
  ])('Enter and Space after a %s do not leave the quiz', async (code, status) => {
    const user = userEvent.setup()
    const onAnswer = vi.fn()
    await checkedQuiz(user, onAnswer)
    invoke.mockResolvedValueOnce(failure(status, code))
    await ask(user, 'x')
    await act(async () => {})
    await user.keyboard('{Enter}')
    await user.keyboard(' ')
    expect(onAnswer).not.toHaveBeenCalled()
  })

  it.each([
    ['a reply', reply('ok', 6)],
    ['a failure', failure(502, 'provider_error')],
    ['a daily limit', failure(429, 'daily_limit')],
  ])('keeps focus on Tiếp tục when %s arrives after the learner closed the chat', async (_name, result) => {
    const user = userEvent.setup()
    let resolve!: (v: unknown) => void
    await checkedQuiz(user, vi.fn())
    invoke.mockReturnValueOnce(new Promise((r) => (resolve = r)))
    await ask(user, 'x')
    await user.click(screen.getByRole('button', { name: 'Đóng' }))
    expect(screen.getByRole('button', { name: 'Hỏi giảng viên' })).toHaveFocus()
    const next = screen.getByRole('button', { name: 'Tiếp tục' })
    act(() => next.focus())
    await act(async () => resolve(result))
    expect(next).toHaveFocus()
  })

  it('stops the lecture voice when the panel opens or a question is asked, and the voice that arrives late', async () => {
    const user = userEvent.setup()
    setup()
    await open(user)
    speech.stopSpeaking.mockClear()
    await ask(user, 'x')
    await screen.findByText('Thanh 3 thấp và dài. (nǐ)')
    expect(speech.stopSpeaking).toHaveBeenCalled()
  })

  it('shows a waiting text, announced politely, and does not take typing away: the box is read-only while waiting', async () => {
    const user = userEvent.setup()
    let resolve!: (v: unknown) => void
    setup()
    await open(user)
    invoke.mockReturnValueOnce(new Promise((r) => (resolve = r)))
    await ask(user, 'x')
    const box = screen.getByRole('textbox', { name: 'Câu hỏi của bạn' })
    expect(box).toHaveAttribute('readonly')
    const log = within(screen.getByRole('log'))
    expect(log.getByText('Giảng viên đang trả lời…')).toBeInTheDocument()
    expect(log.getByText('x')).toBeInTheDocument()
    await user.type(box, 'zzz')
    expect(box).toHaveValue('')
    await act(async () => resolve(reply('ok', 6)))
    expect(await screen.findByText('ok')).toBeInTheDocument()
    expect(screen.queryByText('Giảng viên đang trả lời…')).not.toBeInTheDocument()
  })
})

describe('AskTeacher: asking', () => {
  it('shows question, answer, the warning and the count; sends what the learner sees', async () => {
    const user = userEvent.setup()
    setup()
    await open(user)
    expect(screen.getByText(/còn 8 câu hôm nay/)).toBeInTheDocument()
    expect(speech.stopSpeaking).toHaveBeenCalled()
    await ask(user, 'Thanh 3 là gì?')
    expect(await screen.findByText('Thanh 3 thấp và dài. (nǐ)')).toBeInTheDocument()
    expect(screen.getByText('Thanh 3 là gì?')).toBeInTheDocument()
    expect(screen.getByText('AI trả lời, có thể sai. Chưa chắc thì hỏi giáo viên.')).toBeInTheDocument()
    expect(screen.getByText(/còn 7 câu hôm nay/)).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Câu hỏi của bạn' })).toHaveValue('')
    expect(asks()[0]).toEqual(['lecture-ask', { body: { language: 'en', lesson: 'Thanh điệu', block: 'Thanh 3 xuống rồi lên.', question: 'Thanh 3 là gì?', history: [] } }])
  })

  it('sends at most the last 2 exchanges, and shows HTML as text', async () => {
    const user = userEvent.setup()
    invoke.mockImplementation((_n: string, o: { body: { peek?: boolean; question?: string } }) =>
      Promise.resolve(o.body.peek ? { data: { enabled: true, remaining: 8 }, error: null } : reply(o.body.question === 'q1' ? '<b>a1</b>' : `a-${o.body.question}`, 5)),
    )
    setup()
    await open(user)
    for (const q of ['q1', 'q2', 'q3', 'q4']) {
      await ask(user, q)
      await screen.findByText(q === 'q1' ? '<b>a1</b>' : `a-${q}`)
    }
    expect(asks()[3]![1].body.history).toEqual([{ question: 'q2', answer: 'a-q2' }, { question: 'q3', answer: 'a-q3' }])
    expect(document.querySelector('b')).toBeNull()
  })

  it('keeps the question after a failure and sends again only when asked', async () => {
    const user = userEvent.setup()
    setup()
    await open(user)
    invoke.mockResolvedValueOnce(failure(502, 'provider_error'))
    await ask(user, 'Hỏi gì đó')
    expect(await screen.findByRole('button', { name: 'Gửi lại' })).toBeInTheDocument()
    expect(screen.getByText('Chưa nhận được câu trả lời. Bạn gửi lại nhé.')).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Câu hỏi của bạn' })).toHaveValue('Hỏi gì đó')
    await act(async () => {})
    expect(asks()).toHaveLength(1)
    await user.click(screen.getByRole('button', { name: 'Gửi lại' }))
    expect(await screen.findByText('Thanh 3 thấp và dài. (nǐ)')).toBeInTheDocument()
    expect(asks()).toHaveLength(2)
  })

  it('treats a 413 and a missing response as ordinary failures', async () => {
    const user = userEvent.setup()
    setup()
    await open(user)
    invoke.mockResolvedValueOnce(failure(413, 'too_large'))
    await ask(user, 'x')
    expect(await screen.findByRole('button', { name: 'Gửi lại' })).toBeInTheDocument()
    invoke.mockRejectedValueOnce(new Error('network'))
    await user.click(screen.getByRole('button', { name: 'Gửi lại' }))
    await waitFor(() => expect(asks()).toHaveLength(2))
    expect(await screen.findByRole('button', { name: 'Gửi lại' })).toBeInTheDocument()
  })

  it('says so when the learner has asked enough', async () => {
    const user = userEvent.setup()
    setup()
    await open(user)
    invoke.mockResolvedValueOnce(failure(429, 'daily_limit'))
    await ask(user, 'x')
    expect(await screen.findByText('Hôm nay bạn đã hỏi đủ 10 câu')).toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: 'Câu hỏi của bạn' })).not.toBeInTheDocument()
  })

  it('says so when the whole app is out of questions', async () => {
    const user = userEvent.setup()
    setup()
    await open(user)
    invoke.mockResolvedValueOnce(failure(429, 'app_limit'))
    await ask(user, 'x')
    expect(await screen.findByText('Giảng viên AI hôm nay đã hết lượt, mai bạn hỏi lại nhé')).toBeInTheDocument()
  })

  it('shows a true message instead of an input when the peek says 0 left', async () => {
    const user = userEvent.setup()
    invoke.mockResolvedValue({ data: { enabled: true, remaining: 0 }, error: null })
    setup()
    await open(user)
    expect(screen.getByText('Hôm nay đã hết lượt hỏi, mai bạn hỏi lại nhé')).toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: 'Câu hỏi của bạn' })).not.toBeInTheDocument()
  })

  it('hides the feature when the admin turned it off meanwhile, and links to sign-in on a 401, without signing out', async () => {
    const user = userEvent.setup()
    const signOut = vi.fn(noop)
    renderWithProviders(
      <AccountContext value={{ ...account(true), signOut }}>
        <LectureAskProvider lesson="L">
          <AskTeacher block={first} />
        </LectureAskProvider>
      </AccountContext>,
    )
    await open(user)
    invoke.mockResolvedValueOnce(failure(401, 'unauthorized'))
    await ask(user, 'x')
    expect(await screen.findByRole('link', { name: /Đăng nhập/ })).toHaveAttribute('href', '/profile')
    expect(signOut).not.toHaveBeenCalled()
  })

  it('hides the button on a 409 disabled', async () => {
    const user = userEvent.setup()
    setup()
    await open(user)
    invoke.mockResolvedValueOnce(failure(409, 'disabled'))
    await ask(user, 'x')
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Hỏi giảng viên' })).not.toBeInTheDocument())
  })

  it('two clicks on Gửi make one call', async () => {
    const user = userEvent.setup()
    let resolve!: (v: unknown) => void
    setup()
    await open(user)
    invoke.mockReturnValueOnce(new Promise((r) => (resolve = r)))
    await user.type(screen.getByRole('textbox', { name: 'Câu hỏi của bạn' }), 'x')
    const send = screen.getByRole('button', { name: 'Gửi' })
    await user.dblClick(send)
    expect(asks()).toHaveLength(1)
    await act(async () => resolve(reply('ok', 6)))
    expect(await screen.findByText('ok')).toBeInTheDocument()
  })

  it('shows an empty panel on another block, and never the late answer', async () => {
    const user = userEvent.setup()
    let resolve!: (v: unknown) => void
    const { show } = setup()
    await open(user)
    invoke.mockReturnValueOnce(new Promise((r) => (resolve = r)))
    await ask(user, 'x')
    show(second)
    await act(async () => resolve(reply('late answer', 6)))
    expect(screen.queryByText('late answer')).not.toBeInTheDocument()
    await open(user)
    expect(screen.queryByText('late answer')).not.toBeInTheDocument()
    expect(screen.queryByText('x')).not.toBeInTheDocument()
  })

  it('moves focus to the input when it opens', async () => {
    const user = userEvent.setup()
    setup()
    await open(user)
    expect(screen.getByRole('textbox', { name: 'Câu hỏi của bạn' })).toHaveFocus()
    expect(screen.getByRole('textbox', { name: 'Câu hỏi của bạn' })).toHaveAttribute('maxlength', '300')
  })

  it('typing, Enter and Space in the panel do not answer or leave the quiz block', async () => {
    const user = userEvent.setup()
    const onAnswer = vi.fn()
    renderWithProviders(
      <AccountContext value={account(true)}>
        <LectureAskProvider lesson="L">
          <LectureQuestion block={quiz} onAnswer={onAnswer} />
        </LectureAskProvider>
      </AccountContext>,
    )
    await user.click(screen.getByRole('button', { name: 'Thanh 3' }))
    await user.click(screen.getByRole('button', { name: 'Kiểm tra' }))
    await user.click(await screen.findByRole('button', { name: 'Hỏi giảng viên' }))
    await user.keyboard('1 2 ')
    expect(screen.getByRole('textbox', { name: 'Câu hỏi của bạn' })).toHaveValue('1 2 ')
    await user.keyboard('{Enter}')
    await screen.findByText('Thanh 3 thấp và dài. (nǐ)')
    expect(asks()).toHaveLength(1)
    // Keys never reach the lesson, wherever the focus is; Escape closes the chat only
    act(() => (document.activeElement as HTMLElement).blur())
    await user.keyboard('{Enter} 1')
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(onAnswer).not.toHaveBeenCalled()
  })

  it('a quiz question sends the right answer and explanation', async () => {
    const user = userEvent.setup()
    renderWithProviders(
      <AccountContext value={account(true)}>
        <LectureAskProvider lesson="L">
          <LectureQuestion block={quiz} onAnswer={() => {}} />
        </LectureAskProvider>
      </AccountContext>,
    )
    await user.click(screen.getByRole('button', { name: 'Thanh 4' }))
    await user.click(screen.getByRole('button', { name: 'Kiểm tra' }))
    await open(user)
    await ask(user, 'Vì sao?')
    await screen.findByText('Thanh 3 thấp và dài. (nǐ)')
    expect(asks()[0]![1].body.block).toContain('Explanation: Xuống rồi lên.')
  })
})

describe('AskTeacher: the full-screen chat', () => {
  it('covers the page, which is inert until it closes, and keeps the conversation', async () => {
    const user = userEvent.setup()
    const { container } = setup()
    await open(user)
    expect(screen.getByRole('dialog', { name: 'Hỏi giảng viên' })).toHaveAttribute('aria-modal', 'true')
    expect(container).toHaveAttribute('inert')
    expect(screen.getByText('Thanh 3 xuống rồi lên.')).toBeInTheDocument()
    await ask(user, 'Vì sao?')
    await screen.findByText('Thanh 3 thấp và dài. (nǐ)')
    await user.click(screen.getByRole('button', { name: 'Đóng' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(container).not.toHaveAttribute('inert')
    await open(user)
    expect(screen.getByText('Vì sao?')).toBeInTheDocument()
  })

  it('follows the keyboard, and zooming in does not squeeze it', async () => {
    const view = Object.assign(new EventTarget(), { height: 667, offsetTop: 0, scale: 1 })
    vi.stubGlobal('visualViewport', view)
    try {
      const user = userEvent.setup()
      setup()
      await open(user)
      const chat = screen.getByRole('dialog')
      const change = (to: Partial<typeof view>) => act(() => void Object.assign(view, to).dispatchEvent(new Event('resize')))
      change({ height: 400, offsetTop: 30 })
      expect(chat).toHaveStyle({ height: '400px', top: '30px' })
      change({ height: 200, offsetTop: 90, scale: 2 })
      expect(chat).toHaveStyle({ height: '400px', top: '30px' })
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('opens at the end, and stays there when the keyboard takes room, unless the learner scrolled up', async () => {
    const view = Object.assign(new EventTarget(), { height: 667, offsetTop: 0, scale: 1 })
    vi.stubGlobal('visualViewport', view)
    // jsdom has no layout: 1000 px of messages in a chat with 150 px of bars
    vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockReturnValue(1000)
    vi.spyOn(Element.prototype, 'clientHeight', 'get').mockImplementation(() => parseFloat(screen.getByRole('dialog').style.height) - 150)
    try {
      const user = userEvent.setup()
      setup()
      await open(user)
      const messages = screen.getByRole('log').parentElement!.parentElement!
      expect(messages.scrollTop).toBe(1000)
      const keyboard = (height: number) => act(() => void Object.assign(view, { height }).dispatchEvent(new Event('resize')))
      messages.scrollTop = 1000 - 517 // the end, as a browser clamps it
      keyboard(360)
      expect(messages.scrollTop).toBe(1000)
      messages.scrollTop = 100
      keyboard(667)
      expect(messages.scrollTop).toBe(100)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('keeps the focus inside when the form goes away', async () => {
    const user = userEvent.setup()
    setup()
    await open(user)
    invoke.mockResolvedValueOnce(failure(429, 'app_limit'))
    await ask(user, 'x')
    await screen.findByText('Giảng viên AI hôm nay đã hết lượt, mai bạn hỏi lại nhé')
    expect(screen.getByRole('dialog').contains(document.activeElement)).toBe(true)
  })

  it('offline, a conversation can still be opened and read', async () => {
    const user = userEvent.setup()
    setup()
    await open(user)
    await ask(user, 'Vì sao?')
    await screen.findByText('Thanh 3 thấp và dài. (nǐ)')
    online = false
    act(() => window.dispatchEvent(new Event('offline')))
    await user.click(screen.getByRole('button', { name: 'Đóng' }))
    expect(screen.getByRole('button', { name: 'Hỏi giảng viên' })).toHaveFocus()
    await open(user)
    expect(screen.getByText('Vì sao?')).toBeInTheDocument()
    expect(screen.getByText('Cần có mạng để hỏi')).toBeInTheDocument()
  })

  it('an Escape that ends an input method composition does not close it', async () => {
    const user = userEvent.setup()
    setup()
    await open(user)
    act(() => void window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', keyCode: 229, bubbles: true })))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })
})
