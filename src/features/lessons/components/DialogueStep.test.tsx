import { act, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../../../test/renderWithProviders.tsx'
import { DialogueStep } from './DialogueStep.tsx'

const speech = vi.hoisted(() => ({ canSpeak: vi.fn(() => true), speak: vi.fn(), speakLines: vi.fn(), stopSpeaking: vi.fn() }))
vi.mock('../../speech/speech.ts', () => ({ ...speech, SLOW_RATE: 0.6 }))

type Options = { rate?: number; onLine?: (i: number) => void; onBoundary?: (i: number, c: number) => void }
const word = (text: string, pinyin?: string) => ({ text, ...(pinyin && { pinyin }), meaning: { vi: `nghĩa ${text}` } })
const line = (words: ReturnType<typeof word>[], vi: string) => ({ words, translation: { vi } })
const content = {
  title: line([word('对话')], 'Hội thoại'),
  level: null,
  tags: [],
  paragraphs: [
    { speaker: line([word('王', 'wáng')], 'Vương'), sentences: [line([word('你好', 'nǐhǎo')], 'Xin chào'), line([word('我', 'wǒ'), word('姓', 'xìng'), word('王', 'wáng')], 'Tôi họ Vương')] },
    { speaker: line([word('李')], 'Lý'), sentences: [line([word('老师', 'lǎoshī'), word('好', 'hǎo'), word('！')], 'Chào cô')] },
  ],
  questions: [],
  vocabulary: [],
}
const render = () => renderWithProviders(<DialogueStep content={content as never} onContinue={() => {}} />)
const items = () => within(screen.getByRole('list', { name: 'Listen to each line' })).getAllByRole('listitem')
const lastOptions = () => speech.speakLines.mock.calls.at(-1)![2] as Options
const showAll = (user: ReturnType<typeof userEvent.setup>) => user.click(screen.getByRole('button', { name: 'Show the whole dialogue' }))
const lastOnEnd = () => speech.speakLines.mock.calls.at(-1)![1] as (completed: boolean) => void

beforeEach(() => {
  speech.canSpeak.mockReturnValue(true)
  speech.speakLines.mockClear()
  speech.stopSpeaking.mockClear()
})

describe('DialogueStep', () => {
  it('the main button is the next line, then Continue once all are there', async () => {
    const user = userEvent.setup()
    render()
    // The first is there from the start
    for (let i = 0; i < 2; i++) {
      expect(screen.queryByRole('button', { name: 'Continue' })).not.toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Skip the dialogue' })).toBeEnabled()
      await user.click(screen.getByRole('button', { name: 'Next line' }))
    }
    expect(screen.getByRole('button', { name: 'Continue' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Skip the dialogue' })).not.toBeInTheDocument()
  })

  it('keeps punctuation on the line of its word', async () => {
    render()
    await showAll(userEvent.setup())
    expect(within(items()[2]!).getByText('！').closest('.whitespace-nowrap')).toHaveTextContent('好')
  })

  it('offers no pinyin for a Korean dialogue', () => {
    const korean = { ...content, title: line([word('대화')], 'Hội thoại'), paragraphs: [{ speaker: line([word('민수')], 'Minsu'), sentences: [line([word('안녕하세요')], 'Xin chào')] }] }
    renderWithProviders(<DialogueStep content={korean as never} onContinue={() => {}} />)
    expect(screen.queryByRole('checkbox', { name: 'Show pinyin for every word' })).not.toBeInTheDocument()
  })

  it('shows the translations of a Korean dialogue from the start; they can be hidden', async () => {
    const user = userEvent.setup()
    const korean = { ...content, title: line([word('대화')], 'Hội thoại'), paragraphs: [{ speaker: line([word('민수')], 'Minsu'), sentences: [line([word('안녕하세요')], 'Xin chào')] }] }
    renderWithProviders(<DialogueStep content={korean as never} onContinue={() => {}} />)
    expect(screen.getByText('Xin chào')).toBeInTheDocument()
    // Breaks only at spaces, never inside a word or before its punctuation
    const said = screen.getByText('안녕하세요').closest('p')!
    expect(said).toHaveClass('break-keep')
    expect(said.querySelector('wbr')).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Hide translations' }))
    expect(screen.queryByText('Xin chào')).not.toBeInTheDocument()
    // How it is read, in Latin letters, can be hidden too
    expect(screen.getByText('annyeonghaseyo')).toBeInTheDocument()
    await user.click(screen.getByRole('checkbox', { name: 'Show the reading in Latin letters' }))
    expect(screen.queryByText('annyeonghaseyo')).not.toBeInTheDocument()
  })

  it('shows each line once, as a bubble; the second speaker on the other side; names on a paragraph first line', async () => {
    const user = userEvent.setup()
    render()
    await showAll(user)
    const bubbles = items()
    expect(bubbles).toHaveLength(3)
    expect(bubbles[2]!.className).toContain('self-end')
    expect(bubbles[0]!.className).not.toContain('self-end')
    expect(within(bubbles[0]!).getByText('王')).toBeInTheDocument()
    expect(within(bubbles[1]!).queryByText('王', { selector: '[data-speaker] *, [data-speaker]' })).not.toBeInTheDocument()
    expect(within(bubbles[2]!).getByText('李')).toBeInTheDocument()
    // Each line once: no second list of the same lines
    expect(document.body.textContent!.split('你好').length - 1).toBe(1)
  })

  it('reads the whole dialogue with its speakers, marks the line and word being read, and clears on end', async () => {
    const user = userEvent.setup()
    render()
    await user.click(screen.getByRole('button', { name: /Listen from the start/ }))
    expect(speech.speakLines).toHaveBeenCalledWith(
      [
        { text: '你好', speaker: '王', role: 'female' },
        { text: '我姓王', speaker: '王', role: 'female' },
        { text: '老师好！', speaker: '李', role: 'male' },
      ],
      expect.any(Function),
      expect.any(Object),
    )
    act(() => lastOptions().onLine!(2))
    expect(items()[2]).toHaveAttribute('aria-current', 'true')
    expect(items()[0]).not.toHaveAttribute('aria-current')
    act(() => lastOptions().onBoundary!(2, 2))
    const reading = document.querySelectorAll('[data-reading="true"]')
    expect(reading).toHaveLength(1)
    expect(reading[0]).toHaveTextContent('好')
    act(() => lastOnEnd()(true))
    expect(document.querySelectorAll('[aria-current="true"], [data-reading="true"]')).toHaveLength(0)
  })

  it('stops on a second tap', async () => {
    const user = userEvent.setup()
    render()
    await user.click(screen.getByRole('button', { name: /Listen from the start/ }))
    await user.click(screen.getByRole('button', { name: 'Stop' }))
    expect(speech.stopSpeaking).toHaveBeenCalled()
  })

  it('a bubble speaker button reads that line in its speaker voice, and slowly', async () => {
    const user = userEvent.setup()
    render()
    await showAll(user)
    await user.click(within(items()[2]!).getByRole('button', { name: 'Listen again' }))
    expect(speech.speakLines.mock.calls.at(-1)![0]).toEqual([{ text: '老师好！', speaker: '李', role: 'male' }])
    act(() => lastOptions().onLine!(0))
    expect(items()[2]).toHaveAttribute('aria-current', 'true')
    await user.click(within(items()[0]!).getByRole('button', { name: 'Listen slowly' }))
    expect(lastOptions().rate).toBe(0.6)
  })

  it('hides translations until asked', async () => {
    const user = userEvent.setup()
    render()
    await showAll(user)
    expect(screen.queryByText('Tôi họ Vương')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Show translations' }))
    expect(screen.getByText('Tôi họ Vương')).toBeInTheDocument()
  })

  it('a tapped word shows its meaning, which can be closed', async () => {
    const user = userEvent.setup()
    render()
    await showAll(user)
    await user.click(within(items()[1]!).getByRole('button', { name: /姓/ }))
    expect(screen.getByText('Word meaning')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Close the word meaning' }))
    expect(screen.queryByText('Word meaning')).not.toBeInTheDocument()
  })

  it('without a Chinese voice: no listen buttons, Next line still shows lines one by one', async () => {
    speech.canSpeak.mockReturnValue(false)
    const user = userEvent.setup()
    render()
    expect(screen.queryByRole('button', { name: /Listen/ })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Next line/ }))
    expect(items()).toHaveLength(2)
    expect(speech.speakLines).not.toHaveBeenCalled()
  })

  it('leaving stops the reading', () => {
    const view = render()
    view.unmount()
    expect(speech.stopSpeaking).toHaveBeenCalled()
  })

  it('a late end of the previous reading does not clear the new line, and the whole-dialogue button resets', async () => {
    const user = userEvent.setup()
    render()
    await user.click(screen.getByRole('button', { name: /Listen from the start/ }))
    act(() => lastOptions().onLine!(2))
    const oldEnd = lastOnEnd()
    await user.click(within(items()[2]!).getByRole('button', { name: 'Listen again' }))
    expect(screen.getByRole('button', { name: /Listen from the start/ })).toBeInTheDocument()
    act(() => lastOptions().onLine!(0))
    act(() => oldEnd(false))
    expect(items()[2]).toHaveAttribute('aria-current', 'true')
  })

  it('the word being read stands out from the bubble colour', async () => {
    const user = userEvent.setup()
    render()
    await user.click(screen.getByRole('button', { name: /Listen from the start/ }))
    act(() => lastOptions().onLine!(0))
    act(() => lastOptions().onBoundary!(0, 0))
    const reading = document.querySelector('[data-reading="true"]')!
    expect(reading.className).toContain('bg-accent ')
    expect(reading.className).not.toContain('bg-accent-soft')
    // The word's pinyin and its button text stay readable on the strong colour
    expect(reading.className).toContain('[&_rt]:text-on-accent')
    expect(reading.className).toContain('[&_button]:text-on-accent')
  })

  it('shows the speaker pinyin, and all pinyin on request', async () => {
    const user = userEvent.setup()
    render()
    await showAll(user)
    expect(within(items()[0]!).getByText('wáng')).toBeInTheDocument()
    const pinyin = within(items()[1]!).getByText('xìng')
    expect(pinyin.className).toContain('invisible')
    await user.click(screen.getByRole('checkbox', { name: 'Show pinyin for every word' }))
    expect(within(items()[1]!).getByText('xìng').className).not.toContain('invisible')
  })

  describe('lines appear as they are spoken', () => {
    it('starts with the first line, read aloud, and counts the hidden ones', () => {
      render()
      expect(items()).toHaveLength(1)
      expect(speech.speakLines).toHaveBeenCalledTimes(1)
      expect(speech.speakLines.mock.calls[0]![0]).toEqual([{ text: '你好', speaker: '王', role: 'female' }])
      expect(screen.getByText('2 more lines')).toBeInTheDocument()
    })

    it('Next line shows one more line and reads it', async () => {
      const user = userEvent.setup()
      render()
      await user.click(screen.getByRole('button', { name: /Next line/ }))
      expect(items()).toHaveLength(2)
      expect(speech.speakLines.mock.calls.at(-1)![0]).toEqual([expect.objectContaining({ text: '我姓王' })])
      expect(screen.getByText('1 more lines')).toBeInTheDocument()
    })

    it('Listen from the start shows each line as it starts, and a second tap stops keeping what is shown', async () => {
      const user = userEvent.setup()
      render()
      await showAll(user)
      await user.click(screen.getByRole('button', { name: /Listen from the start/ }))
      expect(screen.queryAllByRole('listitem')).toHaveLength(0)
      act(() => lastOptions().onLine!(0))
      act(() => lastOptions().onLine!(1))
      expect(items()).toHaveLength(2)
      expect(items()[1]).toHaveAttribute('aria-current', 'true')
      await user.click(screen.getByRole('button', { name: 'Stop' }))
      expect(items()).toHaveLength(2)
    })

    it('Show the whole dialogue shows every line and the reveal buttons go away', async () => {
      const user = userEvent.setup()
      render()
      await showAll(user)
      expect(items()).toHaveLength(3)
      expect(screen.queryByRole('button', { name: /Next line/ })).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Show the whole dialogue' })).not.toBeInTheDocument()
      expect(screen.queryByText(/more lines/)).not.toBeInTheDocument()
    })
  })
})
