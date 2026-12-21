import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { AppRoutes } from '../../app/AppRoutes.tsx'
import type { ReadingContent } from '../../features/content/reading.ts'
import { createMemoryCache } from '../../features/dictionary/runtime/dictionaryCache.ts'
import { TEST_READING_CONTENT } from '../../features/readings/testReading.ts'
import { createFakeFetch, jsonResponse } from '../../test/fakeFetch.ts'
import { DEFAULT_SETTINGS, saveSettings } from '../../features/settings/settings.ts'
import { memoryStorage } from '../../test/memoryStorage.ts'
import { renderWithProviders } from '../../test/renderWithProviders.tsx'

const config = { url: 'https://x.supabase.co', publishableKey: 'k' }

const hsk1: ReadingContent = { ...TEST_READING_CONTENT, level: 1, tags: ['daily life'] }
const hsk3: ReadingContent = {
  ...TEST_READING_CONTENT,
  level: 3,
  tags: ['shopping'],
  title: { words: [{ text: '价格', pinyin: 'jià gé', meaning: { vi: 'giá' } }], translation: { vi: 'Giá cả' } },
}
const old: ReadingContent = {
  ...TEST_READING_CONTENT,
  level: 1,
  title: { words: [{ text: '再见' }], translation: { vi: 'Tạm biệt' } },
}

function publishedFetch(rows: [slug: string, data: ReadingContent][]) {
  return createFakeFetch([
    [
      /select=content_id,kind/,
      jsonResponse(rows.map(([slug], index) => ({ content_id: `c${index}`, kind: 'reading', slug, version: 1 }))),
    ],
    [/select=content_id,data/, jsonResponse(rows.map(([, data], index) => ({ content_id: `c${index}`, data })))],
  ]).fetch
}

/** A cache where `old` was published and has been unpublished since. */
async function cacheWithRetired() {
  const cache = createMemoryCache()
  await cache.set({
    key: 'content:manifest',
    data: [{ contentId: 'old', kind: 'reading', slug: 'old', version: 1, data: old, retired: false }],
    fetchedAt: 1,
    source: 'vividhanzi-content-v1',
  })
  return cache
}

function storageWith(meaningLanguage: 'vi' | 'en') {
  const storage = memoryStorage()
  saveSettings({ ...DEFAULT_SETTINGS, meaningLanguage }, storage)
  return storage
}

const twoReadings = () => publishedFetch([['uno', hsk1], ['tres', hsk3]])

describe('Readings', () => {
  it('lists the published readings by HSK level, without the retired ones, and filters by tag', async () => {
    const user = userEvent.setup()
    renderWithProviders(<AppRoutes />, {
      path: '/readings',
      storage: storageWith('vi'),
      contentConfig: config,
      cache: await cacheWithRetired(),
      fetchFn: twoReadings(),
    })
    expect(await screen.findByRole('heading', { name: 'HSK 1' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'HSK 3' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /我喜欢“快”/ })).toBeInTheDocument()
    expect(screen.getByText('I like "fast" (vi)')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /价格/ })).toBeInTheDocument()
    expect(screen.queryByText(/再见/)).not.toBeInTheDocument()
    expect(screen.queryByText(/Add readings/)).not.toBeInTheDocument()

    const filter = screen.getByRole('group', { name: 'Filter by tag' })
    expect(within(filter).getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'true')
    await user.click(within(filter).getByRole('button', { name: 'shopping' }))
    expect(within(filter).getByRole('button', { name: 'shopping' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.queryByRole('link', { name: /我喜欢“快”/ })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: /价格/ })).toBeInTheDocument()
    await user.click(within(filter).getByRole('button', { name: 'All' }))
    expect(screen.getByRole('link', { name: /我喜欢“快”/ })).toBeInTheDocument()
  })

  it('shows the English translations when the meaning language is English', async () => {
    renderWithProviders(<AppRoutes />, { path: '/readings', storage: storageWith('en'), contentConfig: config, fetchFn: twoReadings() })
    expect(await screen.findByText('I like "fast"')).toBeInTheDocument()
    expect(screen.queryByText('I like "fast" (vi)')).not.toBeInTheDocument()
  })

  it('opens a reading and reads it word by word, in Vietnamese', async () => {
    const user = userEvent.setup()
    renderWithProviders(<AppRoutes />, { path: '/readings', storage: storageWith('vi'), contentConfig: config, fetchFn: twoReadings() })
    await user.click(await screen.findByRole('link', { name: /我喜欢“快”/ }))

    expect(await screen.findByText(/Tap a word/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '← Readings' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /很/ }))
    expect(screen.getByText('I am very busy. (vi)')).toBeInTheDocument()
    expect(screen.getByText('very (vi)')).toBeInTheDocument()
  })

  it('adds a word to learn to the book set of its HSK level', async () => {
    const user = userEvent.setup()
    renderWithProviders(<AppRoutes />, { path: '/readings/tres', contentConfig: config, fetchFn: twoReadings() })
    await user.click((await screen.findAllByRole('button', { name: /价格/ }))[0]!)
    await user.click(screen.getByRole('button', { name: '+ Learn: add to Book words · HSK 3' }))
    expect(screen.getByRole('button', { name: '✓ In Book words · HSK 3 (remove)' })).toBeInTheDocument()

    await user.click(screen.getByRole('link', { name: 'Study' }))
    const [setLink] = await screen.findAllByRole('link', { name: /Book words · HSK 3/ })
    await user.click(setLink!)
    expect((await screen.findAllByText('giá')).length).toBeGreaterThan(0)
  })

  it('a retired reading is not listed but still opens', async () => {
    renderWithProviders(<AppRoutes />, {
      path: '/readings/old',
      contentConfig: config,
      cache: await cacheWithRetired(),
      fetchFn: twoReadings(),
    })
    expect(await screen.findByRole('heading', { name: /再见/ })).toBeInTheDocument()
  })

  it('a deep link shows loading, not Not found, while the sync is pending; then Not found', async () => {
    let release: () => void = () => {}
    const gate = new Promise<void>((resolve) => (release = resolve))
    const inner = twoReadings()
    const fetchFn = (async (input: RequestInfo | URL, init?: RequestInit) => {
      await gate
      return inner(input, init)
    }) as typeof fetch
    const storage = memoryStorage()
    saveSettings({ ...DEFAULT_SETTINGS, studyLanguage: 'zh' }, storage)
    renderWithProviders(<AppRoutes />, { path: '/readings/khong-co', storage, contentConfig: config, fetchFn })
    expect(await screen.findByRole('status')).toHaveTextContent('Loading readings…')
    expect(screen.queryByRole('heading', { name: 'Page not found' })).not.toBeInTheDocument()
    release()
    expect(await screen.findByRole('heading', { level: 1, name: 'Page not found' })).toBeInTheDocument()
  })

  it('shows that there are no readings without Supabase, and Study is the active section', async () => {
    renderWithProviders(<AppRoutes />, { path: '/readings' })
    expect(await screen.findByText('No readings yet.')).toBeInTheDocument()
    expect(within(screen.getByRole('navigation', { name: 'Main navigation' })).getByRole('link', { name: /Study/ })).toHaveAttribute('aria-current', 'page')
  })
})
