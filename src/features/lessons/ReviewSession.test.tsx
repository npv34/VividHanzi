import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../../test/renderWithProviders.tsx'
import { hskDictionary } from '../dictionary/hskDictionary.ts'
import { getStudyItem } from '../dictionary/studyItem.ts'
import { ReviewSession, type ReviewStep } from './ReviewSession.tsx'

const item = (hanzi: string) => getStudyItem(hskDictionary, `word:${hanzi}`)!
const step = (type: 'writing' | 'flashcard', hanzi: string): ReviewStep => ({ step: { kind: 'practice', exercise: { type, item: item(hanzi) }, section: 'check' } })

afterEach(() => vi.unstubAllGlobals())

describe('ReviewSession', () => {
  it('an exercise that cannot be done leaves the session, so the count stays right', async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new Error('offline')))
    const user = userEvent.setup()
    renderWithProviders(<ReviewSession steps={[step('writing', '水'), step('writing', '书'), step('flashcard', '谢谢')]} onRestart={() => {}} onExit={() => {}} />)
    expect(screen.getByText('Card 1 of 3')).toBeInTheDocument()
    await user.click(await screen.findByRole('button', { name: 'Skip this one' }))
    expect(screen.getByText('Card 1 of 2')).toBeInTheDocument()
    await user.click(await screen.findByRole('button', { name: 'Skip this one' }))
    expect(screen.getByText('Card 1 of 1')).toBeInTheDocument()

    // Missed, it is a retry although the session is shorter than it began
    await user.click(screen.getByRole('button', { name: 'Show answer' }))
    await user.click(screen.getByRole('button', { name: 'Neither' }))
    expect(screen.getByText('Card 2 of 2')).toBeInTheDocument()
    expect(screen.getByText('Once more: you missed this one earlier.')).toBeInTheDocument()
  })
})
