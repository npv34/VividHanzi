import { describe, expect, it } from 'vitest'
import { createFakeFetch, jsonResponse } from '../../test/fakeFetch.ts'
import { fetchPublishedData, fetchPublishedIndex } from './publishedSource.ts'

const config = { url: 'https://x.supabase.co', publishableKey: 'pk_test' }

describe('fetchPublishedIndex', () => {
  it('calls the right URL with auth headers and maps the rows', async () => {
    const calls: { url: string; init?: RequestInit }[] = []
    const fetchFn = (async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push({ url: String(input), init })
      return jsonResponse([
        { content_id: 'c1', kind: 'topic_set', slug: 'food', version: 3, language: null },
        { content_id: 'c2', kind: 'course', slug: 'han', version: 1, language: 'ko' },
      ])
    }) as typeof fetch
    const entries = await fetchPublishedIndex(config, fetchFn)
    // A course's language comes along (unset: Chinese), for the language chooser
    expect(entries).toEqual([
      { contentId: 'c1', kind: 'topic_set', slug: 'food', version: 3 },
      { contentId: 'c2', kind: 'course', slug: 'han', version: 1, language: 'ko' },
    ])
    expect(calls[0]?.url).toBe('https://x.supabase.co/rest/v1/content_published?select=content_id,kind,slug,version,language:data->>language')
    const headers = new Headers(calls[0]?.init?.headers)
    expect(headers.get('apikey')).toBe('pk_test')
    expect(headers.get('Authorization')).toBe('Bearer pk_test')
  })

  it('throws on an HTTP error', async () => {
    const { fetch: fetchFn } = createFakeFetch([['https://x.supabase.co', new Response('no', { status: 500 })]])
    await expect(fetchPublishedIndex(config, fetchFn)).rejects.toThrow()
  })
})

describe('fetchPublishedData', () => {
  it('does not call the network for an empty list', async () => {
    const fake = createFakeFetch()
    expect((await fetchPublishedData(config, fake.fetch, [])).size).toBe(0)
    expect(fake.requested).toEqual([])
  })

  it('asks for the given ids and maps data by id', async () => {
    const fake = createFakeFetch([
      [
        'https://x.supabase.co',
        jsonResponse([
          { content_id: 'a', data: { n: 1 } },
          { content_id: 'b', data: 2 },
        ]),
      ],
    ])
    const map = await fetchPublishedData(config, fake.fetch, ['a', 'b'])
    expect(fake.requested[0]).toBe(
      'https://x.supabase.co/rest/v1/content_published?select=content_id,data&content_id=in.(a,b)',
    )
    expect(map.get('a')).toEqual({ n: 1 })
    expect(map.get('b')).toBe(2)
  })

  it('throws on an HTTP error', async () => {
    const { fetch: fetchFn } = createFakeFetch([['https://x.supabase.co', new Response('no', { status: 500 })]])
    await expect(fetchPublishedData(config, fetchFn, ['a'])).rejects.toThrow()
  })
})
