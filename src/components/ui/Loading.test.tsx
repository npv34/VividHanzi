import { act, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { Loading } from './Loading.tsx'

afterEach(() => vi.useRealTimers())

it('tells screen readers what is loading, shows only the outline, and says when the network is slow', () => {
  vi.useFakeTimers()
  const { container } = render(<Loading label="Loading courses…" shape="courses" />)
  expect(screen.getByRole('status')).toHaveTextContent('Loading courses…')
  expect(screen.getByRole('status')).toHaveClass('sr-only')
  expect(container.querySelector('[data-shape="courses"]')).toHaveAttribute('aria-hidden', 'true')
  act(() => vi.advanceTimersByTime(6000))
  expect(screen.getByRole('status')).not.toHaveClass('sr-only')
  expect(screen.getByRole('status')).toHaveTextContent('The network is slow, just a moment longer…')
})
