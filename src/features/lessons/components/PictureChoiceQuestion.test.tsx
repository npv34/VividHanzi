import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { LessonExercise } from '../types.ts'
import { renderWithProviders } from '../../../test/renderWithProviders.tsx'
import type { StudyItem } from '../../dictionary/studyItem.ts'
import { PictureChoiceQuestion } from './PictureChoiceQuestion.tsx'

const speech = vi.hoisted(() => ({ canSpeak: vi.fn(() => true), speak: vi.fn() }))
vi.mock('../../speech/speech.ts', () => ({ ...speech, SLOW_RATE: 0.6 }))

const word = (hanzi: string, pinyin: string, meaning: string): StudyItem => ({
  kind: 'word',
  entry: { id: hanzi, hanzi, pinyin, meanings: { en: [meaning] }, hskLevel: 1 } as never,
})
const [a, b, c, d] = [word('苹果', 'píng guǒ', 'apple'), word('猫', 'māo', 'cat'), word('书', 'shū', 'book'), word('茶', 'chá', 'tea')]
const exercise: Extract<LessonExercise, { type: 'picture-choice' }> = { type: 'picture-choice', item: b, options: [a, b, c, d] }

beforeEach(() => {
  speech.canSpeak.mockReturnValue(true)
  speech.speak.mockClear()
})

describe('PictureChoiceQuestion', () => {
  it('shows the hanzi, speaks it, and names each picture by its meaning', () => {
    const { container } = renderWithProviders(<PictureChoiceQuestion exercise={exercise} onAnswer={() => {}} />)
    expect(screen.getByText('猫')).toBeInTheDocument()
    expect(speech.speak).toHaveBeenCalledWith('猫')
    for (const name of ['apple', 'cat', 'book', 'tea']) expect(screen.getByRole('button', { name: new RegExp(name) })).toBeInTheDocument()
    const images = container.querySelectorAll('li img')
    expect(images).toHaveLength(4)
    expect(images[0]).toHaveAttribute('alt', '')
  })

  it('a right pick says so then continues with true', async () => {
    const user = userEvent.setup()
    const onAnswer = vi.fn()
    renderWithProviders(<PictureChoiceQuestion exercise={exercise} onAnswer={onAnswer} />)
    await user.click(screen.getByRole('button', { name: /cat/ }))
    await user.click(screen.getByRole('button', { name: 'Check' }))
    expect(screen.getByText('Correct!')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(onAnswer).toHaveBeenCalledWith(true)
  })

  it('a wrong pick shows the answer and answers false', async () => {
    const user = userEvent.setup()
    const onAnswer = vi.fn()
    renderWithProviders(<PictureChoiceQuestion exercise={exercise} onAnswer={onAnswer} />)
    await user.click(screen.getByRole('button', { name: /book/ }))
    await user.click(screen.getByRole('button', { name: 'Check' }))
    expect(screen.getByText('Correct answer')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(onAnswer).toHaveBeenCalledWith(false)
  })

  it('without a voice nothing is spoken', () => {
    speech.canSpeak.mockReturnValue(false)
    renderWithProviders(<PictureChoiceQuestion exercise={exercise} onAnswer={() => {}} />)
    expect(speech.speak).not.toHaveBeenCalled()
  })
})
