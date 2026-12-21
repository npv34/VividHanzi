import { screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { createFakeFetch, jsonResponse } from '../../test/fakeFetch.ts'
import { memoryStorage } from '../../test/memoryStorage.ts'
import { renderWithProviders } from '../../test/renderWithProviders.tsx'
import { usePublishedCourses } from '../courses/usePublishedCourses.ts'
import { saveCourseProgress } from '../courses/progress.ts'
import { hskWordItems } from '../dictionary/hskDictionary.ts'
import { useCurrentMeaningResolver } from './useMeaningResolver.ts'

const lesson = (id: string, meaning: string) => ({ id, title: { vi: id }, words: ['word:请'], meanings: { 'word:请': { vi: meaning } }, grammar: [], sentences: [], dialogue: null, questions: [] })
const course = { title: { vi: 'Khoá' }, description: { vi: '' }, level: 1, chapters: [{ id: 'c', title: { vi: 'Chương' }, lessons: [lesson('l1', 'xin mời, làm ơn'), lesson('l2', 'nhờ')] }] }
const { fetch: fetchFn } = createFakeFetch([
  [/select=content_id,kind/, jsonResponse([{ content_id: 'a', kind: 'course', slug: 'hsk1', version: 1 }])],
  [/select=content_id,data/, jsonResponse([{ content_id: 'a', data: course }])],
])
const item = hskWordItems.find((i) => i.entry.id === '请')!

function Meaning() {
  const loaded = usePublishedCourses().courses.length > 0
  const resolved = useCurrentMeaningResolver(null)(item)
  return loaded && <p data-testid="meaning">{`${resolved.source}: ${resolved.text}`}</p>
}

async function meaningWith(progress: Parameters<typeof saveCourseProgress>[0]) {
  const storage = memoryStorage()
  saveCourseProgress(progress, storage)
  renderWithProviders(<Meaning />, { storage, contentConfig: { url: 'https://x.supabase.co', publishableKey: 'k' }, fetchFn })
  return (await screen.findByTestId('meaning')).textContent
}

describe('a mixed review', () => {
  it('asks a word with the meaning its first lesson taught', async () => {
    expect(await meaningWith({ hsk1: { lessons: {} } })).toBe('set: xin mời, làm ơn')
  })

  it('keeps the dictionary meaning when the course was never started', async () => {
    expect(await meaningWith({})).toMatch(/^dictionary: /)
  })
})
