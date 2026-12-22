import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { DictionaryStoreContext } from '../../features/dictionary/dictionaryContext.ts'
import { createDictionaryStore } from '../../features/dictionary/dictionaryStore.ts'
import { AppLayout } from './AppLayout.tsx'

// The frame around the pages is not what is tested here
vi.mock('./MainNavigation.tsx', () => ({ MainNavigation: () => null }))
vi.mock('../../features/install/components/InstallBanner.tsx', () => ({ InstallBanner: () => null }))
vi.mock('../../features/install/components/UpdateBanner.tsx', () => ({ UpdateBanner: () => null }))

// A first visit: the HSK data has not arrived (and never does here)
function open(path: string) {
  const store = createDictionaryStore(null, () => new Promise(() => {}))
  store.hasBase = () => false
  store.setBase = () => {}
  render(
    <DictionaryStoreContext value={store}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route element={<AppLayout />}>
            <Route index element={<p>Home</p>} />
            <Route path="dictionary" element={<p>Dictionary</p>} />
          </Route>
        </Routes>
      </MemoryRouter>
    </DictionaryStoreContext>,
  )
}

describe('AppLayout without the HSK data', () => {
  it('shows Home at once', () => {
    open('/')
    expect(screen.getByText('Home')).toBeInTheDocument()
  })

  it('has the other pages wait for it', () => {
    open('/dictionary')
    expect(screen.queryByText('Dictionary')).not.toBeInTheDocument()
  })
})
