import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { StrictMode, useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { memoryStorage } from '../../../test/memoryStorage.ts'
import { paragraphWithText } from '../../../test/text.ts'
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
const recorder = vi.hoisted(() => ({ startRecording: vi.fn(async () => ({ stop: async () => new Blob(['a']), ended: new Promise<Blob>(() => {}) })) }))
vi.mock('../../speech/recorder.ts', () => ({ ...recorder, canRecord: () => true }))

type Utterance = { text: string; lang: string; rate: number; onstart?: (e: object) => void; onend?: (e: object) => void; onerror?: (e: object) => void; onboundary?: (e: object) => void }
/** The device's voices, what was heard, and what still waits: the first one plays. */
let voices: { lang: string }[]
let spoken: Utterance[]
let line: Utterance[]
let cancel: ReturnType<typeof vi.fn>
let voicesChanged: (() => void)[]

beforeEach(() => {
  voices = [{ lang: 'zh-CN' }, { lang: 'vi-VN' }]
  spoken = []
  line = []
  cancel = vi.fn(() => {
    const [cut] = line
    line = []
    cut?.onerror?.({ error: 'interrupted' })
  })
  voicesChanged = []
  vi.stubGlobal('speechSynthesis', {
    getVoices: () => voices,
    addEventListener: (_: string, fn: () => void) => voicesChanged.push(fn),
    removeEventListener() {},
    cancel,
    resume() {},
    get speaking() {
      return line.length > 0
    },
    speak: (u: Utterance) => {
      line.push(u)
      if (line.length === 1) hear()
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

/** The first one waiting starts. */
const hear = () => {
  if (!line[0]) return
  spoken.push(line[0])
  line[0].onstart?.({})
}
/** What plays is read to its end, `n` times. */
const finish = (n = 1) =>
  act(() => {
    for (; n > 0; n--) {
      line.shift()!.onend?.({})
      hear()
    }
  })
const boundary = (charIndex: number, charLength?: number) => act(() => line[0]!.onboundary?.({ name: 'word', charIndex, charLength }))
/** The text on green. */
const green = () => document.querySelector('[data-reading]')?.textContent
const press = (name: string) => userEvent.click(screen.getByRole('button', { name }))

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
    expect(within(hello!).getByText('你好')).toBeInTheDocument()
    expect(within(hello!).getByText(paragraphWithText('nǐ hǎo'))).toBeInTheDocument()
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

  it('does not read English text, only the samples; without any it has no voice buttons', () => {
    const english = { text: { vi: 'Lời giảng', en: 'The talk' } }
    const view = show(english)
    expect(screen.getByText('The talk')).toBeInTheDocument()
    finish(4)
    expect(texts()).toEqual(['马', '马', '你好', '你好'])
    expect(toggle()).toBeInTheDocument()
    view.unmount()
    spoken = []
    show({ ...english, examples: [] })
    expect(spoken).toEqual([])
    expect(screen.queryByRole('button', { name: /^Teacher's voice/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Listen to the teacher' })).not.toBeInTheDocument()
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
    await waitFor(() => expect(texts()).toEqual([block.text.vi, block.text.vi]))
  })

  it('without a Vietnamese voice presents the samples, and starts over when one arrives late', async () => {
    voices = [{ lang: 'zh-CN' }]
    show()
    expect(toggle()).toBeInTheDocument()
    expect(texts()).toEqual(['马'])
    arrive([{ lang: 'zh-CN' }, { lang: 'vi-VN' }])
    await waitFor(() => expect(texts()).toEqual(['马', block.text.vi]))
  })

  it('without a Chinese voice presents the Vietnamese parts; without any voice has no voice buttons', () => {
    voices = [{ lang: 'vi-VN' }]
    const view = show({ examples: [{ ...block.examples[1]!, note: { vi: 'Chào.' } }] })
    finish(2)
    expect(texts()).toEqual([block.text.vi, 'Chào.'])
    view.unmount()
    voices = []
    show()
    expect(screen.queryByRole('button', { name: /^Teacher's voice/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Listen to the teacher' })).not.toBeInTheDocument()
  })

  it('a voice that arrives late does not talk over an example', async () => {
    voices = [{ lang: 'zh-CN' }]
    show()
    await userEvent.click(screen.getAllByRole('button', { name: 'Listen again' })[1]!)
    await waitFor(() => expect(texts()).toEqual(['马', '你好']))
    arrive([{ lang: 'zh-CN' }, { lang: 'vi-VN' }])
    await new Promise((done) => setTimeout(done, 100))
    expect(texts()).toEqual(['马', '你好'])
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
    await new Promise((done) => setTimeout(done, 100))
    expect(texts()).toEqual(['马'])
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

  describe('presenting', () => {
    const noted = { examples: [{ ...block.examples[0]!, note: { vi: 'Con ngựa, nhớ bốn chân.' } }, block.examples[1]!] }
    const item = (i: number) => within(screen.getByRole('list', { name: 'Examples' })).getAllByRole('listitem')[i]!

    it('reads the talk, then each example, its note, and the example again slowly', () => {
      show(noted)
      expect(screen.getByText('Con ngựa, nhớ bốn chân.')).toBeInTheDocument()
      finish(6)
      expect(spoken.map((u) => [u.text, u.rate])).toEqual([
        [block.text.vi, 1],
        ['马', 1],
        ['Con ngựa, nhớ bốn chân.', 1],
        ['马', 0.6],
        ['你好', 1],
        ['你好', 0.6],
      ])
      expect(green()).toBeUndefined()
      expect(screen.getByRole('button', { name: 'Explain again' })).toBeInTheDocument()
    })

    it('puts the word being read on green, all of the segment when the voice does not say where it is', () => {
      show(noted)
      expect(green()).toBe(block.text.vi)
      boundary(8, 2)
      expect(green()).toBe('đi')
      finish()
      expect(green()).toBe('马')
      finish()
      boundary(4)
      expect(green()).toBe('ngựa')
      expect(item(0)).toHaveTextContent('Con ngựa, nhớ bốn chân.')
    })

    it('marks the example being presented and brings it into view', () => {
      const scroll = vi.fn()
      HTMLElement.prototype.scrollIntoView = scroll
      show(noted)
      expect(item(0)).not.toHaveAttribute('aria-current')
      finish()
      expect(item(0)).toHaveAttribute('aria-current', 'true')
      expect(scroll.mock.contexts.at(-1)).toBe(item(0))
      finish(3)
      expect(item(0)).not.toHaveAttribute('aria-current')
      expect(scroll.mock.contexts.at(-1)).toBe(item(1))
      Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView')
    })

    it('stops, goes on from the start of the segment that was cut, and starts over when done', async () => {
      show(noted)
      finish(2)
      boundary(4)
      await press('Stop')
      expect(green()).toBeUndefined()
      await press('Keep listening')
      await waitFor(() => expect(texts().slice(3)).toEqual(['Con ngựa, nhớ bốn chân.']))
      expect(green()).toBe('Con ngựa, nhớ bốn chân.')
      finish(4)
      await press('Explain again')
      await waitFor(() => expect(texts().at(-1)).toBe(block.text.vi))
    })

    it('presents on demand when the voice is off', async () => {
      show(noted, settings({ lectureVoice: false }))
      expect(spoken).toEqual([])
      await press('Listen to the teacher')
      expect(texts()).toEqual([block.text.vi])
      // Turning the voice on meanwhile does not start over
      await userEvent.click(toggle())
      expect(texts()).toEqual([block.text.vi])
      expect(screen.getByRole('button', { name: 'Stop' })).toBeInTheDocument()
    })

    it('listening to an example stops it at once, and it does not go on by itself', async () => {
      show(noted)
      finish()
      await userEvent.click(screen.getAllByRole('button', { name: 'Listen slowly' })[1]!)
      expect(screen.getByRole('button', { name: 'Keep listening' })).toBeInTheDocument()
      expect(green()).toBeUndefined()
      await waitFor(() => expect(texts().slice(2)).toEqual(['你好']))
      finish()
      expect(spoken).toHaveLength(3)
      expect(line).toEqual([])
    })

    it('recording stops it, and it cannot be started over the recording', async () => {
      show({ ...noted, repeat: true })
      await press('Record')
      expect(line).toEqual([])
      expect(screen.getByRole('button', { name: 'Keep listening' })).toBeDisabled()
    })

    it('another block starts from its beginning, and late events of the one before are ignored', async () => {
      function Blocks() {
        const [current, setCurrent] = useState<SayBlock>({ ...block, ...noted })
        return <LectureStep block={current} onContinue={() => setCurrent({ type: 'say', text: { vi: 'Khối hai.' }, examples: [] })} />
      }
      renderWithProviders(<Blocks />)
      finish(2)
      const late = line[0]!
      await press('Continue')
      act(() => {
        late.onboundary?.({ charIndex: 0, charLength: 3 })
        late.onend?.({})
      })
      await waitFor(() => expect(texts().at(-1)).toBe('Khối hai.'))
      expect(green()).toBe('Khối hai.')
    })

    it('a page that may not speak yet shows it as not started, and presents at the first tap', async () => {
      const heard = speechSynthesis.speak
      speechSynthesis.speak = (u) => void setTimeout(() => act(() => u.onerror?.({ error: 'not-allowed' } as SpeechSynthesisErrorEvent)))
      renderWithProviders(<StrictMode><LectureStep block={block} onContinue={() => {}} /></StrictMode>)
      await new Promise((done) => setTimeout(done, 150))
      expect(screen.getByRole('button', { name: 'Listen to the teacher' })).toBeInTheDocument()
      speechSynthesis.speak = heard
      await userEvent.click(screen.getByText(block.text.vi))
      await waitFor(() => expect(green()).toBe(block.text.vi))
      expect(screen.getByRole('button', { name: 'Stop' })).toBeInTheDocument()
    })
  })

  it('shows no empty brackets under a Korean example, which has no pinyin', () => {
    const view = show({ examples: [{ zh: '모음', pinyin: '', meaning: { vi: 'nguyên âm' } }] }, settings({ toneNumbers: true }))
    expect(view.container.textContent).not.toContain('()')
  })
})
