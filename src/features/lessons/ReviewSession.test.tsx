import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../../test/renderWithProviders.tsx'
import { hskDictionary } from '../dictionary/hskDictionary.ts'
import { getStudyItem } from '../dictionary/studyItem.ts'
import { ReviewSession, type ReviewStep } from './ReviewSession.tsx'

const item = (hanzi: string) => getStudyItem(hskDictionary, `word:${hanzi}`)!
const step = (type: 'writing' | 'flashcard', hanzi: string): ReviewStep => ({ step: { kind: 'practice', exercise: { type, item: item(hanzi) }, section: 'check' } })

afterEach(() => vi.unstubAllGlobals())

/** The strokes could not load and the buttons have settled: the skip is no longer the one of tracing. */
const strokesFailed = () => waitFor(() => expect(screen.queryByRole('button', { name: /Show the stroke again/ })).not.toBeInTheDocument())

describe('ReviewSession', () => {
  it('an exercise that cannot be done leaves the session, so the count stays right', async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new Error('offline')))
    const user = userEvent.setup()
    renderWithProviders(<ReviewSession steps={[step('writing', '水'), step('writing', '书'), step('flashcard', '谢谢')]} onRestart={() => {}} onExit={() => {}} />)
    expect(screen.getByText('Card 1 of 3')).toBeInTheDocument()
    await strokesFailed()
    await user.click(screen.getByRole('button', { name: 'Skip this one' }))
    expect(screen.getByText('Card 1 of 2')).toBeInTheDocument()
    await strokesFailed()
    await user.click(screen.getByRole('button', { name: 'Skip this one' }))
    expect(screen.getByText('Card 1 of 1')).toBeInTheDocument()

    // Missed, it is a retry although the session is shorter than it began
    await user.click(screen.getByRole('button', { name: 'Show answer' }))
    await user.click(screen.getByRole('button', { name: 'Neither' }))
    expect(screen.getByText('Redoing 1 of 1')).toBeInTheDocument()
    expect(screen.getByText('Once more: you missed this one earlier.')).toBeInTheDocument()
  })

  it('praises the fifth right answer in a row; undoing it takes the count back too', async () => {
    const user = userEvent.setup()
    const question = (n: number): ReviewStep => ({
      step: { kind: 'lesson', exercise: { type: 'comprehension', question: { prompt: { vi: `Q${n}` }, options: [{ vi: 'Yes' }, { vi: 'No' }], answer: 0 } }, section: 'check' },
    })
    renderWithProviders(<ReviewSession steps={[1, 2, 3, 4, 5, 6].map(question)} onRestart={() => {}} onExit={() => {}} />)
    const answerRight = async () => {
      await user.click(screen.getByRole('button', { name: 'Yes' }))
      await user.click(screen.getByRole('button', { name: 'Check' }))
    }
    const next = () => user.click(screen.getByRole('button', { name: 'Continue' }))
    for (let n = 1; n < 5; n++) {
      await answerRight()
      expect(screen.queryByText(/in a row!/)).not.toBeInTheDocument()
      await next()
    }
    await answerRight()
    expect(screen.getByText('5 in a row!')).toBeInTheDocument()
    await next()
    await user.click(screen.getByRole('button', { name: /^Undo/ }))
    await answerRight()
    expect(screen.getByText('5 in a row!')).toBeInTheDocument()
  })
})
