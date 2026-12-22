import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { DictionaryStoreContext } from './dictionaryContext.ts'
import { createDictionaryStore } from './dictionaryStore.ts'
import { HskGate } from './HskGate.tsx'

describe('HskGate', () => {
  it('shows the page once the HSK dataset is in', async () => {
    // The first visit: the store starts without the dataset
    const store = createDictionaryStore(null, () => Promise.reject(new Error('no chunks')))
    render(
      <DictionaryStoreContext value={store}>
        <HskGate>
          <p>The page</p>
        </HskGate>
      </DictionaryStoreContext>,
    )
    expect(screen.queryByText('The page')).not.toBeInTheDocument()
    expect(await screen.findByText('The page')).toBeInTheDocument()
    expect(store.hasBase()).toBe(true)
  })
})
