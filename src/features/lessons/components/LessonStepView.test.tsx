import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../../../test/renderWithProviders.tsx'
import type { LessonStep } from '../steps.ts'
import { LessonStepView } from './LessonStepView.tsx'

const speech = vi.hoisted(() => ({ canSpeak: vi.fn(() => false), speak: vi.fn(), speakLines: vi.fn(), stopSpeaking: vi.fn() }))
vi.mock('../../speech/speech.ts', () => ({ ...speech, SLOW_RATE: 0.6 }))

const item = { kind: 'word', entry: { id: '爱', hanzi: '爱', pinyin: 'ài', meanings: { en: ['love'] }, hskLevel: 1 } }
const note = { title: 'Note', pattern: 'A 是 B', explanation: 'Explained', examples: [{ zh: '我是人', translation: 'I am a person' }] }
const line = (text: string) => ({ words: [{ text }], translation: { vi: text } })
const reading = { title: line('对话'), level: null, tags: [], paragraphs: [{ sentences: [line('你好')] }], questions: [], vocabulary: [] }
const sentence = { words: [{ text: '我' }, { text: '爱' }, { text: '你' }], translation: { vi: 'Tôi yêu bạn', en: 'I love you' } }

const steps: [string, LessonStep][] = [
  ['intro', { kind: 'intro', item, section: 'vocab' } as never],
  ['grammar', { kind: 'grammar', note, section: 'grammar' } as never],
  ['dialogue', { kind: 'dialogue', reading, section: 'dialogue' } as never],
  ['speak', { kind: 'speak', sentence, section: 'sentences' } as never],
]

function renderStep(step: LessonStep, onExit = () => {}, onContinue = () => {}) {
  renderWithProviders(
    <LessonStepView step={step} stepKey={0} progressText="Step 1 of 3" value={0} max={3} onAnswer={() => {}} onContinue={onContinue} onExit={onExit} />,
  )
}

describe('LessonStepView', () => {
  it.each(steps)('the %s step puts Continue in the bottom bar and has no Leave button in the body', async (_kind, step) => {
    const onContinue = vi.fn()
    renderStep(step, undefined, onContinue)
    const bar = screen.getByTestId('action-bar')
    await userEvent.click(within(bar).getByRole('button', { name: _kind === 'dialogue' ? 'Skip the dialogue' : 'Continue' }))
    expect(onContinue).toHaveBeenCalled()
    expect(screen.queryByRole('button', { name: 'Leave lesson' })).toBeNull()
  })

  it('✕ leaves the lesson', async () => {
    const onExit = vi.fn()
    renderStep(steps[0]![1], onExit)
    await userEvent.click(screen.getByRole('button', { name: 'Exit' }))
    expect(onExit).toHaveBeenCalled()
  })

  it('a sentence to order puts Check in the bottom bar', () => {
    const exercise = { type: 'sentence-order', sentence, tiles: ['你', '我', '爱'], listen: false }
    renderStep({ kind: 'lesson', exercise, section: 'sentences' } as never)
    expect(within(screen.getByTestId('action-bar')).getByRole('button', { name: 'Check' })).toBeDisabled()
  })
})
