import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../../../test/renderWithProviders.tsx'
import type { StudyItem } from '../../dictionary/studyItem.ts'
import type { LessonExercise } from '../types.ts'
import { DictationQuestion } from './DictationQuestion.tsx'
import { ListenTonesQuestion } from './ListenTonesQuestion.tsx'

const speech = vi.hoisted(() => ({ canSpeak: vi.fn(() => true), speak: vi.fn() }))
vi.mock('../../speech/speech.ts', () => ({ ...speech, SLOW_RATE: 0.6 }))

const teacher: StudyItem = { kind: 'word', entry: { id: '老师', hanzi: '老师', pinyin: 'lǎo shī', meanings: { en: ['teacher'] }, hskLevel: 1 } as never }
const tones: Extract<LessonExercise, { type: 'listen-tones' }> = { type: 'listen-tones', item: teacher, answer: '3-1', options: ['2-1', '3-1', '3-5', '4-1'] }
const dictation: Extract<LessonExercise, { type: 'dictation' }> = {
  type: 'dictation',
  sentence: { words: [{ text: '我', pinyin: 'wǒ' }, { text: '是', pinyin: 'shì' }, { text: '老师', pinyin: 'lǎo shī' }, { text: '。' }], translation: { vi: 'Tôi là giáo viên.', en: 'I am a teacher.' } },
}

beforeEach(() => speech.speak.mockClear())

describe('ListenTonesQuestion', () => {
  it('says the word, offers tone pairs and keeps the word hidden until the answer', async () => {
    const user = userEvent.setup()
    const onAnswer = vi.fn()
    renderWithProviders(<ListenTonesQuestion exercise={tones} onAnswer={onAnswer} />)
    expect(speech.speak).toHaveBeenCalledWith('老师')
    expect(screen.queryByText('老')).not.toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: /Tone \d, then tone/ })).toHaveLength(4)
    expect(screen.getByRole('button', { name: /Tone 3, then tone neutral/ })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Tone 3, then tone 1/ }))
    await user.click(screen.getByRole('button', { name: 'Check' }))
    expect(screen.getByText('Correct!')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(onAnswer).toHaveBeenCalledWith(true)
  })
})

describe('DictationQuestion', () => {
  it('says the sentence and takes pinyin without tones', async () => {
    const user = userEvent.setup()
    const onAnswer = vi.fn()
    renderWithProviders(<DictationQuestion exercise={dictation} onAnswer={onAnswer} />)
    expect(speech.speak).toHaveBeenCalledWith('我是老师。')
    expect(screen.getByRole('button', { name: 'Check' })).toBeDisabled()
    await user.type(screen.getByRole('textbox', { name: /Type the characters/ }), 'wo shi lao shi{Enter}')
    expect(screen.getByText('Correct!')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(onAnswer).toHaveBeenCalledWith(true)
  })

  it('a wrong sentence shows the right one next to what was written', async () => {
    const user = userEvent.setup()
    const onAnswer = vi.fn()
    renderWithProviders(<DictationQuestion exercise={dictation} onAnswer={onAnswer} />)
    await user.type(screen.getByRole('textbox'), '我是学生')
    await user.click(screen.getByRole('button', { name: 'Check' }))
    expect(screen.getByText('You wrote: 我是学生')).toBeInTheDocument()
    expect(screen.getByText('I am a teacher.')).toBeInTheDocument()
    expect(screen.getByRole('textbox')).toHaveAttribute('readonly')
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(onAnswer).toHaveBeenCalledWith(false)
  })
})
