import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { cpSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { defineConfig, type Plugin } from 'vite'
import { cspPlugin } from './scripts/csp/vitePlugin.ts'

const repoRoot = fileURLToPath(new URL('.', import.meta.url))
const publicDir = fileURLToPath(new URL('public', import.meta.url))
const outDir = fileURLToPath(new URL('dist-admin', import.meta.url))

/**
 * The admin build gets only the example sentences (examples/hsk1..4.json) and
 * the tab icon (favicon.svg) of the learner app's public/: not its strokes,
 * install icons or the original author's site verification file.
 */
function copyExamples(): Plugin {
  return {
    name: 'admin-copy-examples',
    apply: 'build',
    closeBundle() {
      cpSync(`${publicDir}/examples`, `${outDir}/examples`, { recursive: true })
      cpSync(`${publicDir}/favicon.svg`, `${outDir}/favicon.svg`)
    },
  }
}

/**
 * The admin app (admin/): a separate build from the learner app, so none of
 * its code ships to learners. It reads the same `.env.*` files as the app.
 */
export default defineConfig(({ command }) => ({
  root: fileURLToPath(new URL('admin', import.meta.url)),
  envDir: repoRoot,
  // Example sentences (examples/hsk1..4.json) come from the learner app's
  // public/: served whole in dev, and only they are copied into the build
  publicDir: command === 'serve' ? publicDir : false,
  plugins: [react(), tailwindcss(), copyExamples(), cspPlugin()],
  build: {
    outDir,
    emptyOutDir: true,
  },
  server: { port: 5174 },
  preview: { port: 5174 },
}))
