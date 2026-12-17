import { describe, expect, it } from 'vitest'
import type { PublishedContent } from '../content/types.ts'
import { mergeTopicSets, publishedTopicSets } from './mergeTopicSets.ts'
import type { StudySet } from './types.ts'

const set = (id: string, type: StudySet['type'], name = id): StudySet => ({
  id,
  type,
  name,
  description: '',
  itemIds: [],
})

const appSets = [set('hsk-1', 'hsk'), set('topic-food', 'topic', 'Old food'), set('topic-family', 'topic')]

describe('mergeTopicSets', () => {
  it('replaces a bundled set in place', () => {
    const merged = mergeTopicSets(appSets, [set('topic-food', 'topic', 'New food')])
    expect(merged.map((s) => s.id)).toEqual(['hsk-1', 'topic-food', 'topic-family'])
    expect(merged[1]?.name).toBe('New food')
  })

  it('puts new sets after the last topic', () => {
    const merged = mergeTopicSets([...appSets, set('custom-x', 'custom')], [set('topic-new', 'topic')])
    expect(merged.map((s) => s.id)).toEqual(['hsk-1', 'topic-food', 'topic-family', 'topic-new', 'custom-x'])
  })

  it('keeps the bundled set when its published version is retired', () => {
    const merged = mergeTopicSets(appSets, [{ ...set('topic-food', 'topic', 'New food'), retired: true }])
    expect(merged).toEqual(appSets)
    expect(merged[1]?.retired).toBeUndefined()
  })

  it('keeps a retired set with no bundled counterpart, marked retired', () => {
    const merged = mergeTopicSets(appSets, [{ ...set('topic-new', 'topic'), retired: true }])
    expect(merged.map((s) => s.id)).toEqual(['hsk-1', 'topic-food', 'topic-family', 'topic-new'])
    expect(merged[3]?.retired).toBe(true)
  })

  it('returns appSets content when nothing is published', () => {
    expect(mergeTopicSets(appSets, [])).toEqual(appSets)
  })
})

describe('publishedTopicSets', () => {
  const item = (kind: PublishedContent['kind'], slug: string, data: unknown, retired = false): PublishedContent => ({
    contentId: slug,
    kind,
    slug,
    version: 1,
    data,
    retired,
  })
  const good = { name: { vi: 'Món' }, description: { vi: 'Mô tả' }, icon: '食', itemIds: ['word:吃'], meanings: {} }

  it('keeps only valid topic sets', () => {
    const result = publishedTopicSets([item('topic_set', 'food', good), item('grammar', 'g', good), item('topic_set', 'bad', 42)], 'vi')
    expect(result.map((s) => s.id)).toEqual(['topic-food'])
  })

  it('marks retired sets', () => {
    expect(publishedTopicSets([item('topic_set', 'food', good, true)], 'vi')[0]?.retired).toBe(true)
  })

  it("uses the app's Vietnamese for a seeded topic without any, but not over a teacher's text", () => {
    const seeded = { ...good, name: { vi: '', en: 'Food & drink' }, description: { vi: '', en: 'Meals at our centre.' } }
    expect(publishedTopicSets([item('topic_set', 'food', seeded)], 'vi')[0]).toMatchObject({ name: 'Ăn uống', description: 'Meals at our centre.' })
    expect(publishedTopicSets([item('topic_set', 'food', seeded)], 'en')[0]?.name).toBe('Food & drink')
    expect(publishedTopicSets([item('topic_set', 'food', good)], 'vi')[0]?.name).toBe('Món')
  })

  it('names the set in the chosen language and carries its meanings', () => {
    const data = { ...good, name: { vi: 'Món', en: 'Dish' }, meanings: { 'word:吃': { vi: 'ăn', en: 'eat' } } }
    const [set] = publishedTopicSets([item('topic_set', 'food', data)], 'en')
    expect(set?.name).toBe('Dish')
    expect(set?.meanings).toEqual({ 'word:吃': { kind: 'localized', text: { vi: 'ăn', en: 'eat' } } })
  })
})
