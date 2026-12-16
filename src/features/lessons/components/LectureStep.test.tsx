import { act, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { memoryStorage } from '../../../test/memoryStorage.ts'
import { renderWithProviders } from '../../../test/renderWithProviders.tsx'
import type { SayBlock } from '../../content/lecture.ts'
import { AccountContext } from '../../account/accountContext.ts'
import { LectureAskProvider } from '../../lectureAsk/LectureAskProvider.tsx'
import { loadSettings } from '../../settings/settings.ts'
import { LectureStep } from './LectureStep.tsx'

vi.mock('../../account/supabase.ts', async (original) => ({
  ...(await original<typeof import('../../account/supabase.ts')>()),
  getSupabaseConfig: () => ({ url: 'u', publishableKey: 'k' }),
  loadSupabaseClient: () => Promise.resolve({ functions: { invoke: async () => ({ data: { enabled: true, remaining: 5 }, error: null }) } }),
}))
const recorder = vi.hoisted(() => ({ startRecording: vi.fn(async () => ({ stop: async () => new Blob(['a']) })) }))
vi.mock('../../speech/recorder.ts', () => ({ ...recorder, canRecord: () => true }))

/** The device's voices, and what was read. */
let voices: { lang: string }[]
let spoken: { text: string; lang: string }[]
let cancel: ReturnType<typeof vi.fn>
let voicesChanged: (() => void)[]

beforeEach(() => {
  voices = [{ lang: 'zh-CN' }, { lang: 'vi-VN' }]
  spoken = []
  cancel = vi.fn()
  voicesChanged = []
  vi.stubGlobal('speechSynthesis', {
    getVoices: () => voices,
    addEventListener: (_: string, fn: () => void) => voicesChanged.push(fn),
    removeEventListener() {},
    cancel,
    resume() {},
    speak: (u: SpeechSynthesisUtterance) => {
      spoken.push(u)
      u.onstart?.({} as SpeechSynthesisEvent) // heard at once
    },
  })
  vi.stubGlobal(
    'SpeechSynthesisUtterance',
    class {
      text: string
      constructor(text: string) {
        this.text = text
      }
    },
  )
  vi.stubGlobal('Audio', class { play = async () => {}; pause() {} })
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:x'), revokeObjectURL: vi.fn() }))
})

const block: SayBlock = {
  type: 'say',
  text: { vi: 'Thanh 3 đi xuống rồi lên.' },
  examples: [
    { zh: '马', pinyin: 'mǎ', meaning: { vi: 'ngựa', en: 'horse' } },
    { zh: '你好', pinyin: 'nǐ hǎo' },
  ],
}
const settings = (saved: object) => memoryStorage({ 'hanzivocab.settings': JSON.stringify({ version: 1, ...saved }) })
const show = (over: Partial<SayBlock> = {}, storage = memoryStorage(), onContinue = () => {}) =>
  renderWithProviders(<LectureStep block={{ ...block, ...over }} onContinue={onContinue} />, { storage })
const texts = () => spoken.map((u) => u.text)
const toggle = () => screen.getByRole('button', { name: /^Teacher's voice/ })
const arrive = (list: typeof voices) => {
  voices = list
  act(() => voicesChanged.forEach((fn) => fn()))
}

describe('LectureStep', () => {
  it('shows the talk and each example with its pinyin and meaning, and goes on with Continue', async () => {
    const onContinue = vi.fn()
    show({}, undefined, onContinue)
    expect(screen.getByText('AI teacher')).toBeInTheDocument()
    expect(screen.getByText('Thanh 3 đi xuống rồi lên.')).toBeInTheDocument()
    const [horse, hello] = within(screen.getByRole('list', { name: 'Examples' })).getAllByRole('listitem')
    for (const text of ['马', 'mǎ', 'horse']) expect(within(horse!).getByText(text)).toBeInTheDocument()
    for (const text of ['你好', 'nǐ hǎo']) expect(within(hello!).getByText(text)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Continue' }))
    expect(onContinue).toHaveBeenCalledOnce()
  })

  it('has a recorder and a stroke order only when asked, for the first example only', async () => {
    const first = show()
    expect(screen.queryByRole('button', { name: 'Record' })).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Stroke order' })).not.toBeInTheDocument()
    first.unmount()

    show({ repeat: true, strokes: true, examples: [{ zh: '马。', pinyin: 'mǎ' }, { zh: '好', pinyin: 'hǎo' }] })
    expect(screen.getAllByRole('button', { name: 'Record' })).toHaveLength(1)
    expect(await screen.findAllByRole('heading', { name: 'Stroke order' })).toHaveLength(1)
  })

  it('plays the learner back after recording', async () => {
    show({ repeat: true })
    await userEvent.click(screen.getByRole('button', { name: 'Record' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Stop' }))
    expect(await screen.findByRole('button', { name: 'Play my voice' })).toBeInTheDocument()
  })

  it('reads the Vietnamese talk when shown, in a Vietnamese voice', () => {
    show()
    expect(spoken).toEqual([expect.objectContaining({ text: 'Thanh 3 đi xuống rồi lên.', lang: 'vi-VN' })])
  })

  it('stays silent when the voice is off: by its own setting, else by the one for new words', () => {
    show({}, settings({ lectureVoice: false })).unmount()
    show({}, settings({ autoSpeak: false })).unmount()
    expect(spoken).toEqual([])
    show({}, settings({ autoSpeak: false, lectureVoice: true }))
    expect(spoken).toHaveLength(1)
  })

  it('does not read English text, and then has no voice button', () => {
    show({ text: { vi: 'Lời giảng', en: 'The talk' } })
    expect(screen.getByText('The talk')).toBeInTheDocument()
    expect(spoken).toEqual([])
    expect(screen.queryByRole('button', { name: /^Teacher's voice/ })).not.toBeInTheDocument()
  })

  it('the button stops the voice and reads again, and the choice is saved', async () => {
    const storage = memoryStorage()
    show({}, storage)
    expect(toggle()).toHaveAccessibleName("Teacher's voice: On")
    cancel.mockClear()
    await userEvent.click(toggle())
    expect(cancel).toHaveBeenCalled()
    expect(toggle()).toHaveAccessibleName("Teacher's voice: Off")
    expect(loadSettings(storage).lectureVoice).toBe(false)
    expect(spoken).toHaveLength(1)
    await userEvent.click(toggle())
    expect(loadSettings(storage).lectureVoice).toBe(true)
    expect(spoken).toHaveLength(2)
  })

  it('has no voice button without a Vietnamese voice, until one arrives late', () => {
    voices = [{ lang: 'zh-CN' }]
    show()
    expect(screen.queryByRole('button', { name: /^Teacher's voice/ })).not.toBeInTheDocument()
    expect(spoken).toEqual([])
    arrive([{ lang: 'zh-CN' }, { lang: 'vi-VN' }])
    expect(toggle()).toBeInTheDocument()
    expect(texts()).toEqual([block.text.vi])
  })

  it('a voice that arrives late does not talk over an example', async () => {
    voices = [{ lang: 'zh-CN' }]
    show()
    await userEvent.click(screen.getAllByRole('button', { name: 'Listen again' })[0]!)
    arrive([{ lang: 'zh-CN' }, { lang: 'vi-VN' }])
    expect(toggle()).toBeInTheDocument()
    expect(texts()).toEqual(['马'])
  })

  it('a voice that arrives late does not talk over the open ask panel', async () => {
    voices = [{ lang: 'zh-CN' }]
    const noop = () => Promise.resolve()
    renderWithProviders(
      <AccountContext value={{ enabled: true, loading: false, user: { id: 'u', email: null }, syncStatus: 'idle', signInWithGoogle: noop, sendEmailLink: noop, signOut: noop }}>
        <LectureAskProvider lesson="L">
          <LectureStep block={block} onContinue={() => {}} />
        </LectureAskProvider>
      </AccountContext>,
    )
    await userEvent.click(await screen.findByRole('button', { name: 'Ask the teacher' }))
    arrive([{ lang: 'zh-CN' }, { lang: 'vi-VN' }])
    expect(texts()).toEqual([])
  })

  it('recording stops the voice, and turning it on while recording reads nothing', async () => {
    show({ repeat: true }, settings({ lectureVoice: false }))
    await userEvent.click(toggle())
    expect(spoken).toHaveLength(1)
    await userEvent.click(toggle())
    cancel.mockClear()
    await userEvent.click(screen.getByRole('button', { name: 'Record' }))
    expect(cancel).toHaveBeenCalled()
    await screen.findByRole('button', { name: 'Stop' })
    await userEvent.click(toggle())
    expect(toggle()).toHaveAccessibleName("Teacher's voice: On")
    expect(spoken).toHaveLength(1)
  })

  it('leaving stops the voice', () => {
    const view = show()
    cancel.mockClear()
    view.unmount()
    expect(cancel).toHaveBeenCalled()
  })
})
