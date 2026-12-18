import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { StudyItem } from '../../dictionary/studyItem.ts'
import type { Character } from '../../dictionary/types.ts'
import type { ChoiceExercise, ChoiceExerciseType } from '../types.ts'
import { createDictionary } from '../../dictionary/dictionary.ts'
import { renderWithProviders } from '../../../test/renderWithProviders.tsx'
import { MeaningResolverContext } from '../../meanings/meaningContext.ts'
import { playSound } from '../../sounds/sounds.ts'
import type { MeaningResolver } from '../../meanings/resolveMeaning.ts'
import { inSessionFrame } from '../../../test/inSessionFrame.tsx'
import { ChoiceQuestion } from './ChoiceQuestion.tsx'

function character(hanzi: string, pinyin: string, meaning: string): StudyItem {
  return { kind: 'character', entry: { id: hanzi, hanzi, pinyin: [pinyin], meanings: { en: [meaning] }, hskLevel: 1 } }
}

const [one, two, three, four] = [
  character('一', 'yī', 'one'),
  character('二', 'èr', 'two'),
  character('三', 'sān', 'three'),
  character('四', 'sì', 'four'),
] as const

function exerciseOf(type: ChoiceExerciseType): ChoiceExercise {
  return { type, item: two, options: [one, two, three, four], meaningSource: 'dictionary' }
}

function renderQuestion(type: ChoiceExerciseType, onAnswer = vi.fn()) {
  const dictionary = createDictionary([one, two, three, four].map((item) => item.entry as Character), [])
  renderWithProviders(
    <ChoiceQuestion exercise={exerciseOf(type)} dictionary={dictionary} onAnswer={onAnswer} onLookUp={() => {}} />,
  )
  return onAnswer
}

function getOptions() {
  return within(screen.getByRole('list', { name: 'Options' })).getAllByRole('button')
}

/** An option's text without its keyboard shortcut hint. */
function optionText(option: HTMLElement) {
  return option.textContent.replace(option.querySelector('kbd')?.textContent ?? '', '')
}


vi.mock('../../sounds/sounds.ts', () => ({ playSound: vi.fn() }))
const speech = vi.hoisted(() => ({ canSpeak: vi.fn(() => true), speak: vi.fn() }))
vi.mock('../../speech/speech.ts', async (original) => ({ ...(await original<object>()), ...speech }))
describe('ChoiceQuestion', () => {
  beforeEach(() => speech.speak.mockClear())

  it('meaning-choice: reads the word on show, offers Listen, and reads it again once answered', async () => {
    renderQuestion('meaning-choice')
    expect(speech.speak).toHaveBeenCalledWith('二')
    expect(screen.getByRole('button', { name: 'Listen again' })).toBeInTheDocument()
    speech.speak.mockClear()
    await userEvent.setup().click(getOptions()[1]!)
    await userEvent.setup().click(screen.getByRole('button', { name: /check/i }))
    expect(speech.speak).toHaveBeenCalledWith('二')
  })

  it('pinyin-choice: no sound and no Listen before answering, the word is read once answered', async () => {
    renderQuestion('pinyin-choice')
    expect(speech.speak).not.toHaveBeenCalled()
    expect(screen.queryByRole('button', { name: 'Listen again' })).not.toBeInTheDocument()
    await userEvent.setup().click(getOptions()[0]!)
    await userEvent.setup().click(screen.getByRole('button', { name: /check/i }))
    expect(speech.speak).toHaveBeenCalledWith('二')
  })

  it('meaning-choice: shows the hanzi and the meanings as options', () => {
    renderQuestion('meaning-choice')

    expect(screen.getByText('二')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'What does it mean?' })).toBeInTheDocument()
    expect(getOptions().map(optionText)).toEqual(['one', 'two', 'three', 'four'])
  })

  it('is compact on phones: smaller prompt hanzi and tighter gaps', () => {
    renderQuestion('meaning-choice')
    expect(screen.getByText('二').closest('.text-6xl')).toHaveClass('sm:text-8xl')
    expect(screen.getByRole('list', { name: 'Options' })).toHaveClass('gap-2', 'sm:gap-3')
  })

  it('pinyin-choice: the options are pinyin', () => {
    renderQuestion('pinyin-choice')

    expect(screen.getByRole('heading', { name: 'How is it pronounced?' })).toBeInTheDocument()
    expect(getOptions().map(optionText)).toEqual(['yī', 'èr', 'sān', 'sì'])
  })

  it('hanzi-choice: shows the meaning and the hanzi as options', () => {
    renderQuestion('hanzi-choice')

    expect(screen.getByText('two')).toBeInTheDocument()
    // The hanzi only appears in the options, not in the question
    expect(screen.getAllByText('二')).toHaveLength(1)
    expect(getOptions().map(optionText)).toEqual(['一', '二', '三', '四'])
  })

  it('on a correct answer says so, marks the option and "Continue" answers true', async () => {
    const user = userEvent.setup()
    const onAnswer = renderQuestion('meaning-choice')

    await user.click(screen.getByRole('button', { name: 'two' }))
    // A tap only picks; "Check" grades
    expect(screen.queryByText('Correct!')).not.toBeInTheDocument()
    vi.mocked(playSound).mockClear()
    await user.click(screen.getByRole('button', { name: 'Check' }))
    expect(playSound).toHaveBeenCalledExactlyOnceWith('correct')

    // Focus moves to "Continue", which carries the feedback as its description
    const continueButton = screen.getByRole('button', { name: 'Continue' })
    expect(continueButton).toHaveFocus()
    expect(continueButton).toHaveAccessibleDescription('Correct! 二 èr two')
    expect(screen.getByRole('button', { name: 'two (correct answer)' })).toBeDisabled()
    expect(onAnswer).not.toHaveBeenCalled()

    await user.keyboard('{Enter}')
    expect(onAnswer).toHaveBeenCalledWith(true)
  })

  it('on a wrong answer marks the picked and the correct one, and "Continue" answers false', async () => {
    const user = userEvent.setup()
    const onAnswer = renderQuestion('meaning-choice')

    await user.click(screen.getByRole('button', { name: 'four' }))
    await user.click(screen.getByRole('button', { name: 'Check' }))

    expect(screen.getByText('Not quite')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'four (your answer)' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'two (correct answer)' })).toBeInTheDocument()
    // The answer cannot be changed
    expect(getOptions().every((option) => option.hasAttribute('disabled'))).toBe(true)

    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(onAnswer).toHaveBeenCalledWith(false)
  })

  it('keys 1-4 pick an option, Enter checks, then Enter continues', async () => {
    const user = userEvent.setup()
    const onAnswer = renderQuestion('meaning-choice')

    await user.keyboard('3')
    await user.keyboard('2')
    expect(screen.queryByText('Correct!')).not.toBeInTheDocument()
    await user.keyboard('{Enter}')
    expect(screen.getByText('Correct!')).toBeInTheDocument()

    // Focus is on "Continue": the browser presses it, and nothing answers twice
    await user.keyboard('{Enter}')
    expect(onAnswer).toHaveBeenCalledExactlyOnceWith(true)
  })

  it('Enter continues even if focus is not on "Continue"', async () => {
    const user = userEvent.setup()
    const onAnswer = renderQuestion('meaning-choice')

    await user.keyboard('3')
    await user.keyboard('{Enter}')
    ;(document.activeElement as HTMLElement).blur()
    await user.keyboard('{Enter}')
    expect(onAnswer).toHaveBeenCalledExactlyOnceWith(false)
  })

  it('Enter on a clicked option picks it and checks', async () => {
    const user = userEvent.setup()
    const onAnswer = renderQuestion('meaning-choice')

    await user.click(screen.getByRole('button', { name: 'three' }))
    await user.click(screen.getByRole('button', { name: 'two' }))
    await user.keyboard('{Enter}')
    expect(screen.getByText('Correct!')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Continue' })).toHaveFocus()
    await user.keyboard('{Enter}')
    expect(onAnswer).toHaveBeenCalledExactlyOnceWith(true)
  })

  it('in a session the verdict is in the bottom bar and the look-up buttons stay above it', async () => {
    const user = userEvent.setup()
    const dictionary = createDictionary([one, two, three, four].map((item) => item.entry as Character), [])
    renderWithProviders(
      inSessionFrame(
        <ChoiceQuestion exercise={exerciseOf('meaning-choice')} dictionary={dictionary} onAnswer={() => {}} onLookUp={() => {}} />,
      ),
    )
    const bar = screen.getByTestId('action-bar')

    await user.click(screen.getByRole('button', { name: 'four' }))
    await user.click(within(bar).getByRole('button', { name: 'Check' }))

    expect(within(bar).getByText('Not quite')).toBeInTheDocument()
    expect(within(bar).getByRole('button', { name: 'Continue' })).toHaveFocus()
    const lookUp = screen.getByRole('button', { name: 'Look up 二 in the dictionary' })
    expect(bar).not.toContainElement(lookUp)
  })

  it('short options sit two per row on a phone, long ones one per row', () => {
    const { unmount } = renderWithProviders(
      <ChoiceQuestion exercise={exerciseOf('pinyin-choice')} dictionary={createDictionary([], [])} onAnswer={() => {}} onLookUp={() => {}} />,
    )
    expect(screen.getByRole('list', { name: 'Options' })).toHaveClass('grid-cols-2')
    unmount()

    const long = { ...exerciseOf('meaning-choice'), options: [one, two, three, character('五', 'wǔ', 'five, the number after four')] }
    renderWithProviders(<ChoiceQuestion exercise={long} dictionary={createDictionary([], [])} onAnswer={() => {}} onLookUp={() => {}} />)
    expect(screen.getByRole('list', { name: 'Options' })).toHaveClass('grid-cols-1')
  })

  it('shows the set meanings when the exercise is built from them', () => {
    const dictionary = createDictionary([one, two, three, four].map((item) => item.entry as Character), [])
    const labels: Record<string, string> = { 一: 'một', 二: 'hai', 三: 'ba', 四: 'bốn' }
    const meanings: MeaningResolver = (item) => ({ text: labels[item.entry.hanzi] ?? '', source: 'set', lang: 'vi' })
    renderWithProviders(
      <MeaningResolverContext value={meanings}>
        <ChoiceQuestion
          exercise={{ ...exerciseOf('meaning-choice'), meaningSource: 'set' }}
          dictionary={dictionary}
          onAnswer={() => {}}
          onLookUp={() => {}}
        />
      </MeaningResolverContext>,
    )

    expect(getOptions().map(optionText)).toEqual(['một', 'hai', 'ba', 'bốn'])
  })
})
