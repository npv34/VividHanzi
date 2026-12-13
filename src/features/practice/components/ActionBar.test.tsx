import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { ActionBar } from './ActionBar.tsx'

describe('ActionBar', () => {
  it('renders in place outside a session frame', () => {
    render(
      <div data-testid="here">
        <ActionBar>
          <button type="button">Check</button>
        </ActionBar>
      </div>,
    )
    expect(screen.getByTestId('here')).toContainElement(screen.getByRole('button', { name: 'Check' }))
  })
})
