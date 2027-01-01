import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { LessonExercise } from '../types.ts'
import { renderWithProviders } from '../../../test/renderWithProviders.tsx'
import { FillBlankQuestion } from './FillBlankQuestion.tsx'

const exercise: Extract<LessonExercise, { type: 'fill-blank' }> = {
  type: 'fill-blank',
  sentence: { words: [{ text: '我' }, { text: '爱' }, { text: '你' }], translation: { vi: 'x', en: 'I love you' }, blank: 1 },
  options: ['爱', '吃', '看', '喝'],
  answer: '爱',
}

describe('FillBlankQuestion', () => {
  it('shows the blank, grades a right pick', async () => {
    const user = userEvent.setup()
    const onAnswer = vi.fn()
    renderWithProviders(<FillBlankQuestion exercise={exercise} onAnswer={onAnswer} />)
    expect(screen.getByText('我＿＿你')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '爱' }))
    await user.click(screen.getByRole('button', { name: 'Check' }))
    expect(screen.getByText('Correct!')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(onAnswer).toHaveBeenCalledWith(true)
  })

  it('a wrong pick shows the full sentence and its translation', async () => {
    const user = userEvent.setup()
    const onAnswer = vi.fn()
    renderWithProviders(<FillBlankQuestion exercise={exercise} onAnswer={onAnswer} />)
    await user.click(screen.getByRole('button', { name: '吃' }))
    await user.click(screen.getByRole('button', { name: 'Check' }))
    expect(screen.getByText('我爱你')).toBeInTheDocument()
    expect(screen.getAllByText('I love you').length).toBeGreaterThan(0)
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(onAnswer).toHaveBeenCalledWith(false)
  })

  it('a word of the sentence can be tapped for its meaning, the missing one cannot, and nothing is answered by it', async () => {
    const user = userEvent.setup()
    const onAnswer = vi.fn()
    const tea = { ...exercise, sentence: { words: [{ text: '我', pinyin: 'wǒ' }, { text: '爱', pinyin: 'ài' }, { text: '喝', pinyin: 'hē' }, { text: '茶', pinyin: 'chá', meaning: { vi: 'trà', en: 'tea' } }, { text: '。' }], translation: { vi: 'x', en: 'I love tea' }, blank: 1 } }
    renderWithProviders(<FillBlankQuestion exercise={tea} onAnswer={onAnswer} />)
    expect(screen.getByText('＿＿').tagName).toBe('SPAN')
    await user.click(screen.getByRole('button', { name: /茶/ }))
    expect(screen.getByText('tea')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Check' })).toBeDisabled()
    // Nothing leads out of the lesson from here
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Close the word meaning' }))
    expect(screen.queryByText('tea')).not.toBeInTheDocument()
    expect(onAnswer).not.toHaveBeenCalled()
  })

  it('a word the lesson gives no meaning for shows the one of the dictionary', async () => {
    const user = userEvent.setup()
    const tea = { ...exercise, sentence: { words: [{ text: '我', pinyin: 'wǒ' }, { text: '爱', pinyin: 'ài' }, { text: '妈妈', pinyin: 'mā ma' }], translation: { vi: 'x', en: 'x' }, blank: 1 } }
    renderWithProviders(<FillBlankQuestion exercise={tea} onAnswer={vi.fn()} />)
    await user.click(screen.getByRole('button', { name: /妈/ }))
    expect(screen.getByText('mama; mommy; mother')).toBeInTheDocument()
  })
})
