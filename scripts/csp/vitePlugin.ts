import { createHash } from 'node:crypto'
import type { Plugin } from 'vite'

/**
 * Adds a Content-Security-Policy <meta> to the built index.html. The Supabase
 * origin comes from VITE_SUPABASE_URL of the build mode, and every inline
 * <script> without attributes (the theme script) is allowed by its sha256.
 * Build only: Vite's dev server injects its own inline scripts and a ws: HMR socket.
 * frame-ancestors cannot be set by a meta tag (the admin app has a frame-buster instead).
 */
// What both apps fetch besides themselves and Supabase (the admin bundles the lesson
// player too): dictionary and stroke data (jsDelivr), example sentences (Tatoeba) and
// the pronunciation model (Hugging Face, which redirects to its CDN, e.g. us.aws.cdn.hf.co)
const CONNECT_HOSTS = ['https://cdn.jsdelivr.net', 'https://api.tatoeba.org', 'https://huggingface.co', 'https://*.huggingface.co', 'https://*.hf.co']

export function cspPlugin(): Plugin {
  let supabase = ''
  return {
    name: 'vividhanzi-csp',
    apply: 'build',
    configResolved(config) {
      const url = config.env.VITE_SUPABASE_URL as string | undefined
      supabase = url ? new URL(url).origin : ''
    },
    transformIndexHtml: {
      order: 'post',
      handler(html) {
        const hashes = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(
          ([, body]) => `'sha256-${createHash('sha256').update(body).digest('base64')}'`,
        )
        const policy = cspPolicy({ supabase, connectHosts: CONNECT_HOSTS, scriptHashes: hashes })
        const meta = `<meta http-equiv="Content-Security-Policy" content="${policy}" />`
        const charset = /<meta charset[^>]*>/i
        if (!charset.test(html)) throw new Error('index.html needs <meta charset> for the CSP to follow')
        // The first thing the app asks for once it runs is the courses: the connection is ready by then
        const preconnect = supabase ? `\n    <link rel="preconnect" href="${supabase}" crossorigin />` : ''
        return html.replace(charset, (m) => `${m}\n    ${meta}${preconnect}`)
      },
    },
  }
}

function cspPolicy({ supabase, connectHosts, scriptHashes }: { supabase: string; connectHosts: string[]; scriptHashes: string[] }): string {
  const s = supabase ? [supabase] : []
  return [
    "default-src 'self'",
    ["script-src 'self' 'wasm-unsafe-eval'", ...scriptHashes].join(' '),
    ["connect-src 'self'", ...s, ...connectHosts].join(' '),
    "img-src 'self' data: blob:",
    // data: is the blank sound that unlocks audio on the first tap (features/speech/clipPlayer.ts)
    ["media-src 'self' blob: data:", ...s].join(' '),
    "worker-src 'self' blob:",
    "style-src 'self' 'unsafe-inline'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
  ].join('; ')
}
