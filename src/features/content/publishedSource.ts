import type { SupabaseConfig } from '../account/supabase.ts'
import type { ContentKind } from './types.ts'

export interface PublishedIndexEntry {
  contentId: string
  kind: ContentKind
  slug: string
  version: number
  /** A course's language, as its data says (unset is Chinese): the language chooser needs no more. */
  language?: string
}

async function getRows(config: SupabaseConfig, fetchFn: typeof fetch, query: string): Promise<unknown[]> {
  const response = await fetchFn(`${config.url}/rest/v1/content_published?${query}`, {
    headers: {
      apikey: config.publishableKey,
      Authorization: `Bearer ${config.publishableKey}`,
    },
  })
  if (!response.ok) throw new Error(`Published content request failed (HTTP ${response.status})`)
  const rows: unknown = await response.json()
  if (!Array.isArray(rows)) throw new Error('Published content response is not a list')
  return rows
}

/** What is published, without the (large) data. */
export async function fetchPublishedIndex(
  config: SupabaseConfig,
  fetchFn: typeof fetch,
): Promise<PublishedIndexEntry[]> {
  const rows = (await getRows(config, fetchFn, 'select=content_id,kind,slug,version,language:data->>language')) as {
    content_id: string
    kind: ContentKind
    slug: string
    version: number
    language?: string | null
  }[]
  return rows.map((row) => ({
    contentId: row.content_id,
    kind: row.kind,
    slug: row.slug,
    version: row.version,
    ...(typeof row.language === 'string' && { language: row.language }),
  }))
}

/** The data of the given published content, by content id. */
export async function fetchPublishedData(
  config: SupabaseConfig,
  fetchFn: typeof fetch,
  contentIds: readonly string[],
): Promise<Map<string, unknown>> {
  if (contentIds.length === 0) return new Map()
  return getData(config, fetchFn, `content_id=in.(${contentIds.join(',')})`)
}

/** The data of every course, or of everything else: for a first visit, which can ask before it knows the ids. */
export const fetchPublishedKind = (config: SupabaseConfig, fetchFn: typeof fetch, which: 'courses' | 'rest') =>
  getData(config, fetchFn, `kind=${which === 'courses' ? 'eq' : 'neq'}.course`)

async function getData(config: SupabaseConfig, fetchFn: typeof fetch, filter: string): Promise<Map<string, unknown>> {
  const rows = (await getRows(config, fetchFn, `select=content_id,data&${filter}`)) as { content_id: string; data: unknown }[]
  return new Map(rows.map((row) => [row.content_id, row.data]))
}
