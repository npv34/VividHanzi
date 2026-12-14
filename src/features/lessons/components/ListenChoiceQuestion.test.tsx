import { fireEvent, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { LessonExercise } from '../types.ts'
import { renderWithProviders } from '../../../test/renderWithProviders.tsx'
import type { StudyItem } from '../../dictionary/studyItem.ts'
import { SessionFrame } from '../../practice/components/SessionFrame.tsx'
import { inSessionFrame } from '../../../test/inSessionFrame.tsx'
import { ListenChoiceQuestion } from './ListenChoiceQuestion.tsx'

const speech = vi.hoisted(() => ({ canSpeak: vi.fn(() => true), speak: vi.fn() }))
vi.mock('../../speech/speech.ts', () => ({ ...speech, SLOW_RATE: 0.6 }))

const word = (hanzi: string, pinyin: string, meaning: string): StudyItem => ({
  kind: 'word',
  entry: { id: hanzi, hanzi, pinyin, meanings: { en: [meaning] }, hskLevel: 1 } as never,
})
const [a, b, c, d] = [word('你好', 'nǐ hǎo', 'hello'), word('谢谢', 'xiè xie', 'thanks'), word('再见', 'zài jiàn', 'bye'), word('学校', 'xué xiào', 'school')]
const exercise: Extract<LessonExercise, { type: 'listen-choice' }> = { type: 'listen-choice', item: b, options: [a, b, c, d] }

beforeEach(() => {
  speech.canSpeak.mockReturnValue(true)
  speech.speak.mockClear()
})

describe('ListenChoiceQuestion', () => {
  it('speaks the answer, and a right pick says so then continues with true', async () => {
    const user = userEvent.setup()
    const onAnswer = vi.fn()
    renderWithProviders(<ListenChoiceQuestion exercise={exercise} onAnswer={onAnswer} />)
    expect(speech.speak).toHaveBeenCalledWith('谢谢')

    const check = screen.getByRole('button', { name: 'Check' })
    expect(check).toBeDisabled()
    // A tap only picks: another tap changes the pick, nothing is graded yet
    await user.click(screen.getByRole('button', { name: /再见/ }))
    await user.click(screen.getByRole('button', { name: /谢谢/ }))
    expect(screen.queryByText('Correct!')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /谢谢/ })).toHaveAttribute('aria-pressed', 'true')
    await user.click(check)
    expect(screen.getByText('Correct!')).toBeInTheDocument()
    expect(onAnswer).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(onAnswer).toHaveBeenCalledWith(true)
  })

  it('a wrong pick shows the answer and answers false', async () => {
    const user = userEvent.setup()
    const onAnswer = vi.fn()
    renderWithProviders(<ListenChoiceQuestion exercise={exercise} onAnswer={onAnswer} />)
    await user.click(screen.getByRole('button', { name: /再见/ }))
    await user.click(screen.getByRole('button', { name: 'Check' }))
    expect(screen.getByText('Correct answer')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(onAnswer).toHaveBeenCalledWith(false)
  })

  it('without a voice there are no listen buttons', () => {
    speech.canSpeak.mockReturnValue(false)
    renderWithProviders(<ListenChoiceQuestion exercise={exercise} onAnswer={() => {}} />)
    expect(screen.queryByRole('button', { name: 'Listen again' })).not.toBeInTheDocument()
    expect(speech.speak).not.toHaveBeenCalled()
  })

  it('in a session: Check, then the verdict and a focused "Continue" in the bottom bar', async () => {
    const user = userEvent.setup()
    const onAnswer = vi.fn()
    renderWithProviders(inSessionFrame(<ListenChoiceQuestion exercise={exercise} onAnswer={onAnswer} />))
    const bar = screen.getByTestId('action-bar')

    await user.keyboard('2')
    await user.click(within(bar).getByRole('button', { name: 'Check' }))

    expect(within(bar).getByText('Correct!')).toBeInTheDocument()
    expect(within(bar).getByRole('button', { name: 'Continue' })).toHaveFocus()
    await user.keyboard('{Enter}')
    expect(onAnswer).toHaveBeenCalledExactlyOnceWith(true)
  })

  it('after Check, Enter moves on once even with focus off "Continue"', async () => {
    const user = userEvent.setup()
    const onAnswer = vi.fn()
    renderWithProviders(inSessionFrame(<ListenChoiceQuestion exercise={exercise} onAnswer={onAnswer} />))
    await user.click(screen.getByRole('button', { name: /再见/ }))
    await user.keyboard('{Enter}')
    expect(screen.getByText('Correct answer')).toBeInTheDocument()
    ;(document.activeElement as HTMLElement).blur()
    await user.keyboard('{Enter}')
    expect(onAnswer).toHaveBeenCalledExactlyOnceWith(false)
  })

  it('Enter twice quickly grades once, then continues once', () => {
    const onAnswer = vi.fn()
    renderWithProviders(inSessionFrame(<ListenChoiceQuestion exercise={exercise} onAnswer={onAnswer} />))
    fireEvent.keyDown(document, { key: '3' })
    fireEvent.keyDown(document, { key: 'Enter' })
    expect(onAnswer).not.toHaveBeenCalled()
    fireEvent.keyDown(document, { key: 'Enter' })
    expect(screen.getAllByText('Correct answer')).toHaveLength(1)
    expect(onAnswer).toHaveBeenCalledExactlyOnceWith(false)
  })

  it('keys 1-4 do not pick while the dictionary is open', async () => {
    const user = userEvent.setup()
    renderWithProviders(
      <SessionFrame progressText="Card 1 of 1" value={0} max={1} onExit={() => {}}>
        {(lookUp) => (
          <>
            <button type="button" onClick={() => lookUp(exercise.item)}>
              Look up
            </button>
            <ListenChoiceQuestion exercise={exercise} onAnswer={() => {}} />
          </>
        )}
      </SessionFrame>,
    )
    await user.click(screen.getByRole('button', { name: 'Look up' }))
    fireEvent.keyDown(document, { key: '2' })
    expect(screen.getByRole('button', { name: /谢谢/, hidden: true })).toHaveAttribute('aria-pressed', 'false')
  })

  it('short options sit two per row on a phone', () => {
    renderWithProviders(<ListenChoiceQuestion exercise={exercise} onAnswer={() => {}} />)
    expect(screen.getByRole('list', { name: 'Options' })).toHaveClass('grid-cols-2')
  })
})
