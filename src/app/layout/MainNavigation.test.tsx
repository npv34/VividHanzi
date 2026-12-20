import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import { getLanguagePack, type LanguageFeature } from '../../languages/index.ts'
import { LanguagePackContext } from '../../languages/LanguagePackContext.ts'
import { MainNavigation } from './MainNavigation.tsx'

describe('MainNavigation', () => {
  it('shows all five sections for Chinese', () => {
    render(<MemoryRouter><MainNavigation /></MemoryRouter>)
    expect(screen.getAllByRole('listitem')).toHaveLength(5)
    expect(screen.getByRole('list')).toHaveClass('grid-cols-5')
  })

  it('hides a section whose feature the language lacks, and narrows the bar', () => {
    const pack = { ...getLanguagePack('zh'), features: new Set<LanguageFeature>() }
    render(
      <LanguagePackContext value={pack}>
        <MemoryRouter><MainNavigation /></MemoryRouter>
      </LanguagePackContext>,
    )
    expect(screen.getAllByRole('listitem')).toHaveLength(4)
    expect(screen.queryByRole('link', { name: /Dictionary/ })).toBeNull()
    expect(screen.getByRole('list')).toHaveClass('grid-cols-4')
  })
})
