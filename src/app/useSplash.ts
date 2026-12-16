import { useEffect } from 'react'
import { usePublishedContent } from '../features/content/contentContext.ts'

/** From opening the page: on a slow network the pages show their own outlines after this. */
export const SPLASH_MAX_MS = 2500
const FADE_MS = 200

/** Takes away the opening screen (index.html) once the courses are here, or after a moment without them. */
export function useSplash(): void {
  const { items, status, cacheRead } = usePublishedContent()
  const ready = cacheRead && (items.length > 0 || status === 'ready')
  useEffect(() => {
    const splash = document.getElementById('splash')
    if (!splash) return
    const timer = setTimeout(
      () => {
        splash.classList.add('done')
        setTimeout(() => splash.remove(), FADE_MS)
      },
      ready ? 0 : Math.max(0, SPLASH_MAX_MS - performance.now()),
    )
    return () => clearTimeout(timer)
  }, [ready])
}
