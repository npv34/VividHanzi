import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { ContentContext } from '../content/contentContext.ts'
import { createChunkLoader } from '../../test/dictionaryChunks.ts'
import { useDictionary } from './dictionaryContext.ts'
import { DictionaryProvider } from './DictionaryProvider.tsx'
import { createMemoryCache } from './runtime/dictionaryCache.ts'
import { RuntimeSourcesProvider } from './runtime/RuntimeSourcesProvider.tsx'
import { getStudyItem } from './studyItem.ts'

function Meaning() {
  return <p>{getStudyItem(useDictionary(), 'word:사과')?.entry.meanings.vi?.[0] ?? 'missing'}</p>
}

describe('DictionaryProvider', () => {
  it('knows a published Korean course\'s vocabulary on the first render', () => {
    const course = { title: { vi: 'K' }, description: { vi: '' }, level: null, language: 'ko', chapters: [{ id: 'c', title: { vi: 'C' }, lessons: [{ id: 'l', title: { vi: 'B' }, words: [], vocab: [{ text: '사과', meaning: { vi: 'quả táo' } }], grammar: [], sentences: [], dialogue: null, questions: [] }] }] }
    render(
      <RuntimeSourcesProvider cache={createMemoryCache()}>
      <ContentContext value={{ items: [{ contentId: 'k', kind: 'course', slug: 'k', version: 1, data: course, retired: false }], status: 'ready', cacheRead: true }}>
        <DictionaryProvider loadChunk={createChunkLoader()}>
          <Meaning />
        </DictionaryProvider>
      </ContentContext>
      </RuntimeSourcesProvider>,
    )
    expect(screen.getByText('quả táo')).toBeInTheDocument()
  })
})
