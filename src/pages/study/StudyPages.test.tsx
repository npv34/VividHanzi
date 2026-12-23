import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import { AppProviders } from '../../app/AppProviders.tsx'
import { AppRoutes } from '../../app/AppRoutes.tsx'
import { topicDefinitions } from '../../data/topics.ts'
import { loadMyStudies } from '../../features/myStudies/storage.ts'
import { createEmptyProgress, introduceItem, recordAnswer, recordWritingAnswer } from '../../features/progress/progress.ts'
import { saveProgress } from '../../features/progress/storage.ts'
import { DEFAULT_SETTINGS, saveSettings } from '../../features/settings/settings.ts'
import type { KeyValueStorage } from '../../lib/storage.ts'
import { createMemoryCache } from '../../features/dictionary/runtime/dictionaryCache.ts'
import { qieWord, eCharacter, qiCharacter, createChunkLoader } from '../../test/dictionaryChunks.ts'
import { TEST_READING_CONTENT } from '../../features/readings/testReading.ts'
import { createFakeFetch, jsonResponse } from '../../test/fakeFetch.ts'
import { memoryStorage } from '../../test/memoryStorage.ts'
import { renderWithProviders } from '../../test/renderWithProviders.tsx'

function renderAt(path: string, storage: KeyValueStorage = memoryStorage()) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <AppProviders storage={storage}>
        <AppRoutes />
      </AppProviders>
    </MemoryRouter>,
  )
}

describe('Study', () => {
  const region = (name: string) => screen.queryByRole('region', { name })
  const past = new Date('2026-01-01T10:00:00Z')

  it('leads someone who has learned nothing to the courses, and links what else there is', () => {
    renderAt('/study')
    expect(screen.getByRole('link', { name: 'Go to Courses' })).toHaveAttribute('href', '/courses')
    expect(screen.queryByRole('link', { name: 'Start a 10-minute session' })).not.toBeInTheDocument()
    expect(region('Practise one thing')).not.toBeInTheDocument()
    expect(region('My Studies')).not.toBeInTheDocument()
    expect(within(region('Learn more')!).getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual(['/study/hsk', '/study/topics', '/study/custom'])
  })

  it('links the readings once there is one', async () => {
    const { fetch: fetchFn } = createFakeFetch([
      [/select=content_id,kind/, jsonResponse([{ content_id: 'r', kind: 'reading', slug: 'r', version: 1 }])],
      [/select=content_id,data/, jsonResponse([{ content_id: 'r', data: TEST_READING_CONTENT }])],
    ])
    renderWithProviders(<AppRoutes />, { path: '/study', contentConfig: { url: 'https://x.supabase.co', publishableKey: 'k' }, fetchFn })
    expect(await screen.findByRole('link', { name: 'Readings' })).toHaveAttribute('href', '/readings')
  })

  it('with due words it says how many and starts the review; difficult and miswritten ones have their count', () => {
    const storage = memoryStorage()
    let progress = recordAnswer(createEmptyProgress(), 'word:学习', true, past)
    for (let i = 0; i < 3; i++) progress = recordAnswer(progress, 'word:再见', false, past)
    progress = recordWritingAnswer(progress, 'word:学习', false, past)
    saveProgress(progress, storage)
    renderAt('/study', storage)
    expect(screen.getByText('Words due: 2')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Start a 10-minute session' })).toHaveAttribute('href', '/study/practice?focus=daily')
    const tiles = within(region('Practise one thing')!)
    expect(tiles.getByRole('link', { name: 'Difficult words (1)' })).toHaveAttribute('href', '/study/practice?focus=difficult')
    expect(tiles.getByRole('link', { name: 'Written wrong (1)' })).toHaveAttribute('href', '/study/practice?focus=writing-mistakes')
    expect(tiles.getAllByRole('link')).toHaveLength(6)
  })

  it('with nothing due it says so and offers more', () => {
    const storage = memoryStorage()
    saveProgress(recordAnswer(createEmptyProgress(), 'word:学习', true, new Date()), storage)
    renderAt('/study', storage)
    expect(screen.getByText('Nothing left to review today.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Review more' })).toBeInTheDocument()
    expect(within(region('Practise one thing')!).getAllByRole('link')).toHaveLength(5)
  })

  it.each(['/study/hsk', '/study/topics', '/study/custom', '/readings'])('%s has a way back', (path) => {
    renderAt(path)
    expect(screen.getByRole('link', { name: '← Study' })).toHaveAttribute('href', '/study')
  })
})

describe('Study: HSK and topic sets', () => {
  it('the HSK page lists levels 1-4 with their size', () => {
    renderAt('/study/hsk')

    for (const [level, words] of [
      [1, 150],
      [2, 149],
      [3, 299],
      [4, 598],
    ]) {
      const card = screen.getByRole('heading', { name: `HSK ${level}` }).closest('article')!
      expect(within(card).getByText(`${words} words`)).toBeInTheDocument()
    }
  })

  it('the Topics page lists all defined topics', () => {
    renderAt('/study/topics')

    expect(screen.getAllByRole('article')).toHaveLength(topicDefinitions.length)
    expect(screen.getByRole('heading', { name: 'Food & drink' })).toBeInTheDocument()
  })

  it('adding a set shows it in My Studies and removing it takes it out, without losing progress', async () => {
    const user = userEvent.setup()
    const storage = memoryStorage()
    renderAt('/study/hsk', storage)

    await user.click(screen.getByRole('button', { name: 'Add HSK 2 to My Studies' }))
    expect(screen.getByRole('button', { name: 'Remove HSK 2 from My Studies' })).toBeInTheDocument()
    expect(loadMyStudies(storage).sets.map((set) => set.setId)).toEqual(['hsk-2'])

    await user.click(screen.getByRole('link', { name: '← Study' }))
    await user.click(within(screen.getByRole('region', { name: 'My Studies' })).getByRole('link', { name: 'HSK 2' }))
    // With nothing learned you can only learn: Study does not appear
    expect(screen.getByRole('link', { name: 'Learn HSK 2' })).toHaveAttribute('href', '/study/practice?set=hsk-2&mode=learn')
    expect(screen.queryByRole('link', { name: 'Study HSK 2' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Remove HSK 2 from My Studies' }))
    expect(loadMyStudies(storage).sets).toEqual([])
    await user.click(screen.getByRole('link', { name: 'Back to Study' }))
    expect(screen.queryByRole('region', { name: 'My Studies' })).not.toBeInTheDocument()
  })

  it('the same item counts in every set that contains it', () => {
    const storage = memoryStorage()
    // 苹果 is in HSK 1 and in Food & drink: mastering it once counts in both
    let progress = createEmptyProgress()
    for (let day = 1; day <= 6; day++) {
      progress = recordAnswer(progress, 'word:苹果', true, new Date(2026, 0, day * 10))
    }
    saveProgress(progress, storage)

    renderAt('/study/sets/hsk-1', storage)
    expect(screen.getByText(/· 1 of 150 mastered$/)).toBeInTheDocument()
  })
})

describe('Set page', () => {
  it('shows the progress, the vocabulary linked to the dictionary and the start button', () => {
    renderAt('/study/sets/topic-food')

    expect(screen.getByRole('heading', { level: 1, name: 'Food & drink' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Learn Food & drink' })).toHaveAttribute(
      'href',
      '/study/practice?set=topic-food&mode=learn',
    )
    const vocabulary = screen.getByRole('region', { name: 'Vocabulary' })
    expect(within(vocabulary).getByRole('link', { name: /苹果/ })).toHaveAttribute('href', `/vocabulary/${encodeURIComponent('苹果')}/`)
    expect(screen.getByText(/· 0 of 51 mastered$/)).toBeInTheDocument()
  })

  describe('finding items', () => {
    const vocabulary = () => within(screen.getByRole('region', { name: 'Vocabulary' })).getAllByRole('link')
    const studied = () => {
      const storage = memoryStorage()
      saveProgress(recordAnswer(createEmptyProgress(), 'word:苹果', true, new Date()), storage)
      return storage
    }

    it('filters by status', async () => {
      const user = userEvent.setup()
      renderAt('/study/sets/hsk-1', studied())
      expect(screen.queryByRole('radio', { name: 'Not learning' })).not.toBeInTheDocument()
      await user.click(screen.getByRole('radio', { name: 'Learning' }))
      expect(vocabulary()).toHaveLength(1)
      expect(vocabulary()[0]).toHaveTextContent('苹果')
      expect(screen.getByText('1 of 150 match.')).toBeInTheDocument()
      await user.click(screen.getByRole('radio', { name: 'Mastered' }))
      expect(screen.getByText('Nothing in this set matches.')).toBeInTheDocument()
      await user.click(screen.getByRole('radio', { name: 'All' }))
      expect(vocabulary()).toHaveLength(100)
    })

    it.each(['苹果', 'pingguo', 'apple', 'quả táo'])('finds a word by "%s"', async (query) => {
      renderAt('/study/sets/hsk-1')
      await userEvent.type(screen.getByRole('searchbox', { name: 'Find in this set' }), query)
      expect(vocabulary()[0]).toHaveTextContent('苹果')
    })

    it('is read from the URL, so coming back from an entry keeps it', async () => {
      renderAt('/study/sets/hsk-1?q=apple&status=learning', studied())
      expect(screen.getByRole('searchbox', { name: 'Find in this set' })).toHaveValue('apple')
      expect(screen.getByRole('radio', { name: 'Learning' })).toBeChecked()
      expect(vocabulary()).toHaveLength(1)
    })
  })

  it('the Learn and Study actions count using real progress', () => {
    const storage = memoryStorage()
    const now = new Date()
    let progress = createEmptyProgress()
    progress = introduceItem(progress, 'word:苹果', now) // learned: due for review today
    progress = recordAnswer(progress, 'word:米饭', true, now) // learned: up to date
    saveProgress(progress, storage)
    renderAt('/study/sets/topic-food', storage)

    const learn = screen.getByRole('heading', { name: 'Learn' }).closest('section')!
    expect(within(learn).getByText('49 new items to learn')).toBeInTheDocument()
    const study = screen.getByRole('heading', { name: 'Study' }).closest('section')!
    expect(within(study).getByText('1 item ready to review')).toBeInTheDocument()
    expect(within(study).getByRole('link', { name: 'Study Food & drink' })).toHaveAttribute(
      'href',
      '/study/practice?set=topic-food&mode=study',
    )
  })

  it('with nothing learned, Study says so and offers to start learning', () => {
    renderAt('/study/sets/topic-colors')

    const study = screen.getByRole('heading', { name: 'Study' }).closest('section')!
    expect(within(study).getByText("You haven't learned any words from this set yet.")).toBeInTheDocument()
    expect(within(study).getByRole('link', { name: 'Start learning' })).toHaveAttribute(
      'href',
      '/study/practice?set=topic-colors&mode=learn',
    )
  })

  it('with everything learned and up to date, Learn is up to date and Study offers to review anyway', () => {
    const storage = memoryStorage()
    const colors = topicDefinitions.find((topic) => topic.id === 'colors')!
    const progress = colors.words.reduce(
      (result, word) => recordAnswer(result, `word:${word}`, true, new Date()),
      createEmptyProgress(),
    )
    saveProgress(progress, storage)
    renderAt('/study/sets/topic-colors', storage)

    expect(screen.getByText("You're caught up. There are no new words to learn in this set.")).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Learn Colors' })).not.toBeInTheDocument()
    expect(screen.getByText('All learned items are currently up to date.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Review learned vocabulary anyway' })).toHaveAttribute(
      'href',
      '/study/practice?set=topic-colors&mode=study&scope=all',
    )
  })

  it('a nonexistent set shows the not found page', () => {
    renderAt('/study/sets/topic-nope')
    expect(screen.getByRole('heading', { level: 1, name: 'Page not found' })).toBeInTheDocument()
  })
})

describe('Published topic sets', () => {
  const config = { url: 'https://x.supabase.co', publishableKey: 'k' }
  const data = (name: string, itemIds: string[]) => ({
    name: { vi: name },
    description: { vi: 'Mô tả' },
    icon: '鹅',
    itemIds,
    meanings: {},
  })

  function publishedFetch(slug: string, content: unknown) {
    return createFakeFetch([
      [/select=content_id,kind/, jsonResponse([{ content_id: 'c1', kind: 'topic_set', slug, version: 1 }])],
      [/select=content_id,data/, jsonResponse([{ content_id: 'c1', data: content }])],
    ]).fetch
  }

  it('the Topics page shows the Vietnamese name of a published set', async () => {
    renderWithProviders(<AppRoutes />, {
      path: '/study/topics',
      contentConfig: config,
      fetchFn: publishedFetch('birds', data('Chim chóc', ['word:企鹅'])),
    })
    expect(await screen.findByRole('heading', { name: 'Chim chóc' })).toBeInTheDocument()
  })

  it('a retired set is not listed but still opens', async () => {
    const cache = createMemoryCache()
    await cache.set({
      key: 'content:manifest',
      data: [
        { contentId: 'c1', kind: 'topic_set', slug: 'birds', version: 1, data: data('Chim chóc', ['word:企鹅']), retired: true },
      ],
      fetchedAt: 1,
      source: 'vividhanzi-content-v1',
    })
    const first = renderWithProviders(<AppRoutes />, {
      path: '/study/topics',
      contentConfig: config,
      cache,
      loadChunk: createChunkLoader([qiCharacter, eCharacter], [qieWord]),
      fetchFn: createFakeFetch([[/select=content_id,kind/, jsonResponse([])]]).fetch,
    })
    expect(await screen.findByRole('heading', { name: 'Food & drink' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Chim chóc' })).not.toBeInTheDocument()
    first.unmount()

    renderWithProviders(<AppRoutes />, {
      path: '/study/sets/topic-birds',
      contentConfig: config,
      cache,
      loadChunk: createChunkLoader([qiCharacter, eCharacter], [qieWord]),
      fetchFn: createFakeFetch([[/select=content_id,kind/, jsonResponse([])]]).fetch,
    })
    expect(await screen.findByRole('heading', { level: 1, name: 'Chim chóc' })).toBeInTheDocument()
  })

  it('a deep link to a published set shows loading, not Not found, until the sync lands', async () => {
    let release: () => void = () => {}
    const gate = new Promise<void>((resolve) => (release = resolve))
    const inner = publishedFetch('birds', data('Chim chóc', ['word:企鹅']))
    const fetchFn = (async (input: RequestInfo | URL, init?: RequestInit) => {
      await gate
      return inner(input, init)
    }) as typeof fetch
    renderWithProviders(<AppRoutes />, {
      path: '/study/sets/topic-birds',
      contentConfig: config,
      loadChunk: createChunkLoader([qiCharacter, eCharacter], [qieWord]),
      fetchFn,
    })
    expect(await screen.findByRole('status')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Page not found' })).not.toBeInTheDocument()
    release()
    expect(await screen.findByRole('heading', { level: 1, name: 'Chim chóc' })).toBeInTheDocument()
  })

  it('a practice deep link to a published set shows loading, not Not found, until the sync lands', async () => {
    let release: () => void = () => {}
    const gate = new Promise<void>((resolve) => (release = resolve))
    const inner = publishedFetch('birds', data('Chim chóc', ['word:企鹅']))
    const fetchFn = (async (input: RequestInfo | URL, init?: RequestInit) => {
      await gate
      return inner(input, init)
    }) as typeof fetch
    renderWithProviders(<AppRoutes />, {
      path: '/study/practice?set=topic-birds&mode=learn',
      contentConfig: config,
      loadChunk: createChunkLoader([qiCharacter, eCharacter], [qieWord]),
      fetchFn,
    })
    expect(await screen.findByRole('status')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Page not found' })).not.toBeInTheDocument()
    release()
    expect(await screen.findByRole('heading', { level: 1, name: 'Chim chóc' })).toBeInTheDocument()
  })

  it('an unknown set is Not found once the sync is ready', async () => {
    renderWithProviders(<AppRoutes />, {
      path: '/study/sets/topic-nope',
      contentConfig: config,
      fetchFn: createFakeFetch([[/select=content_id,kind/, jsonResponse([])]]).fetch,
    })
    expect(await screen.findByRole('heading', { level: 1, name: 'Page not found' })).toBeInTheDocument()
  })

  it('a set with a non-HSK word shows loading, then the word', async () => {
    const inner = createChunkLoader([qiCharacter, eCharacter], [qieWord])
    let release: () => void = () => {}
    const gate = new Promise<void>((resolve) => (release = resolve))
    renderWithProviders(<AppRoutes />, {
      path: '/study/sets/topic-birds',
      contentConfig: config,
      loadChunk: async (index) => {
        await gate
        return inner(index)
      },
      fetchFn: publishedFetch('birds', data('Chim chóc', ['word:企鹅'])),
    })
    await waitFor(() => expect(screen.getByRole('status')).toBeInTheDocument())
    release()
    expect(await screen.findByText('penguin')).toBeInTheDocument()
  })
})

describe('Set word list meanings', () => {
  const config = { url: 'https://x.supabase.co', publishableKey: 'k' }
  const fetchFn = createFakeFetch([
    [/select=content_id,kind/, jsonResponse([{ content_id: 'c1', kind: 'topic_set', slug: 'food', version: 1 }])],
    [
      /select=content_id,data/,
      jsonResponse([
        {
          content_id: 'c1',
          data: {
            name: { vi: 'Đồ ăn' },
            description: { vi: 'Mô tả' },
            icon: '食',
            itemIds: ['word:苹果', 'word:米饭'],
            meanings: { 'word:苹果': { vi: 'táo tây' } },
          },
        },
      ]),
    ],
  ]).fetch

  function viSettings() {
    const storage = memoryStorage()
    saveSettings({ ...DEFAULT_SETTINGS, meaningLanguage: 'vi' }, storage)
    return storage
  }

  it('lists the set meaning where there is one and the dictionary meaning elsewhere', async () => {
    renderWithProviders(<AppRoutes />, { path: '/study/sets/topic-food', storage: viSettings(), contentConfig: config, fetchFn })
    const vocabulary = await screen.findByRole('region', { name: 'Vocabulary' })
    expect(await within(vocabulary).findByText('táo tây')).toBeInTheDocument()
    expect(within(vocabulary).getByRole('link', { name: /米饭/ })).toHaveTextContent(/cơm/)
  })

  it('an HSK set borrows a topic set meaning for a word and shows the dictionary meaning for the rest', async () => {
    renderWithProviders(<AppRoutes />, { path: '/study/sets/hsk-1', storage: viSettings(), contentConfig: config, fetchFn })
    const vocabulary = await screen.findByRole('region', { name: 'Vocabulary' })
    expect(await within(vocabulary).findByRole('link', { name: /苹果.*táo tây/ })).toBeInTheDocument()
    expect(within(vocabulary).getByRole('link', { name: /爱.*yêu/ })).toBeInTheDocument()
  })

  it('without Supabase the list shows the dictionary meaning', () => {
    renderWithProviders(<AppRoutes />, { path: '/study/sets/topic-food', storage: viSettings() })
    expect(screen.queryByText('táo tây')).not.toBeInTheDocument()
  })
})
