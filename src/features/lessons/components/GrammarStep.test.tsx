import { screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import { renderWithProviders } from '../../../test/renderWithProviders.tsx'
import type { GrammarNote } from '../../grammar/types.ts'
import { GrammarStep } from './GrammarStep.tsx'

it('shows the pinyin of the examples: a beginner cannot read them yet', async () => {
  const note = { title: 'Câu hỏi với 吗', pattern: 'Câu + 吗？', explanation: 'x', examples: [{ zh: '您有手机吗？', translation: 'Bạn có điện thoại không?' }] } as unknown as GrammarNote
  renderWithProviders(<GrammarStep note={note} onContinue={() => {}} />)
  expect(screen.getByText('Bạn có điện thoại không?')).toBeInTheDocument()
  expect(await screen.findByText((_, el) => el?.tagName === 'P' && /nín yǒu shǒu ?jī ma/.test(el.textContent ?? ''), undefined, { timeout: 5000 })).toBeInTheDocument()
})
