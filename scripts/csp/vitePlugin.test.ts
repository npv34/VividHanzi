import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { cspPlugin } from './vitePlugin.ts'

type Hooks = {
  configResolved: (config: { env: Record<string, string> }) => void
  transformIndexHtml: { handler: (html: string) => string }
}

function transform(html: string, env: Record<string, string>) {
  const plugin = cspPlugin() as unknown as Hooks
  plugin.configResolved({ env })
  return plugin.transformIndexHtml.handler(html)
}

describe('cspPlugin', () => {
  it('puts the Supabase origin, the hosts and the inline script hash after the charset', () => {
    const script = "\n  document.documentElement.dataset.theme = 'light'\n"
    const out = transform(
      `<head><meta charset="UTF-8" /><script type="application/ld+json">{}</script><script>${script}</script></head>`,
      { VITE_SUPABASE_URL: 'http://127.0.0.1:54321/' },
    )
    const hash = createHash('sha256').update(script).digest('base64')
    expect(out).toMatch(/^<head><meta charset="UTF-8" \/>\n\s*<meta http-equiv="Content-Security-Policy"/)
    expect(out).toContain(`script-src 'self' 'wasm-unsafe-eval' 'sha256-${hash}';`)
    expect(out).toContain("connect-src 'self' http://127.0.0.1:54321 https://cdn.jsdelivr.net ")
    expect(out).toContain("media-src 'self' blob: data: http://127.0.0.1:54321;")
    expect(out).toContain("object-src 'none'")
    expect(out).toContain('<link rel="preconnect" href="http://127.0.0.1:54321" crossorigin />')
  })

  it('leaves Supabase out when it is not configured', () => {
    expect(transform('<meta charset="UTF-8">', {})).toContain("connect-src 'self' https://cdn.jsdelivr.net ")
  })
})
