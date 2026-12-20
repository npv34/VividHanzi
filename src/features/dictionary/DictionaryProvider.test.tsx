import { render, screen } from '@testing-library/react'
import { memo } from 'react'
import { getLanguagePack } from '../../languages/index.ts'
import { LanguagePackContext } from '../../languages/LanguagePackContext.ts'
import { useLanguageWords } from '../../languages/useStudyProgress.ts'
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

  it('tells readers mounted before the content when Korean words arrive', () => {
    // memo: it renders again only when the dictionary says so, not with its parent
    const Count = memo(function Count() {
      return <p>{`words: ${useLanguageWords().words.length}`}</p>
    })
    const course = { title: { vi: 'K' }, description: { vi: '' }, level: null, language: 'ko', chapters: [{ id: 'c', title: { vi: 'C' }, lessons: [{ id: 'l', title: { vi: 'B' }, words: [], vocab: [{ text: '사과', meaning: { vi: 'quả táo' } }], grammar: [], sentences: [], dialogue: null, questions: [] }] }] }
    const tree = (items: never[]) => (
      <RuntimeSourcesProvider cache={createMemoryCache()}>
        <ContentContext value={{ items, status: 'ready', cacheRead: true }}>
          <DictionaryProvider loadChunk={createChunkLoader()}>
            <LanguagePackContext value={getLanguagePack('ko')}>
              <Count />
            </LanguagePackContext>
          </DictionaryProvider>
        </ContentContext>
      </RuntimeSourcesProvider>
    )
    const { rerender } = render(tree([]))
    expect(screen.getByText('words: 0')).toBeInTheDocument()
    rerender(tree([{ contentId: 'k', kind: 'course', slug: 'k', version: 1, data: course, retired: false }] as never[]))
    expect(screen.getByText('words: 1')).toBeInTheDocument()
  })
})
