import { screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { renderWithProviders } from '../../../test/renderWithProviders.tsx'
import { LessonRow } from './LessonRow.tsx'

describe('LessonRow', () => {
  it('a locked lesson is still a link, and says it is locked', () => {
    renderWithProviders(<LessonRow status="locked" title="Bài 4 · Nghề nghiệp" to="/courses/k/lessons/l4" />)
    const link = screen.getByRole('link', { name: /Bài 4 · Nghề nghiệp.*Locked/ })
    expect(link).toHaveAttribute('href', '/courses/k/lessons/l4')
  })
  it('without a target it is not a link, and shows count and score', () => {
    renderWithProviders(<LessonRow status="done" title="Từ vựng 1" sub="你, 好" count="8 words" score="92%" />)
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Từ vựng 1, Done, 你, 好, 8 words, 92%' })).toBeInTheDocument()
    expect(screen.getByText('8 words')).toBeInTheDocument()
    expect(screen.getByText('92%')).toBeInTheDocument()
  })
  it('names the current part', () => {
    renderWithProviders(<LessonRow status="current" title="Từ vựng 2" />)
    expect(screen.getByRole('group', { name: 'Từ vựng 2, in progress' })).toBeInTheDocument()
  })
})
