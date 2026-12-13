// Pure on purpose: only URL and strings, so it runs in the worker and in Node.
export type Strategy = 'page' | 'cache-first' | 'cache-and-store' | 'passthrough'

export function chooseStrategy(
  request: { url: string; method: string; navigate: boolean },
  scope: string,
  precached: ReadonlySet<string>,
): Strategy {
  if (request.method !== 'GET') return 'passthrough'
  const url = new URL(request.url)
  const base = new URL(scope)
  if (url.origin !== base.origin || !url.pathname.startsWith(base.pathname)) return 'passthrough'
  if (request.navigate) return 'page'
  const path = url.pathname.slice(base.pathname.length)
  if (precached.has(path)) return 'cache-first'
  // The scorer wasm is 10+ MB and fetched on demand, so it is stored on first use, not precached
  if (path.endsWith('.wasm') || path.startsWith('strokes/') || path.startsWith('examples/')) return 'cache-and-store'
  return 'passthrough'
}
