import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { build, type Plugin } from 'vite'
import { precacheList } from '../../src/sw/precache.ts'

// Builds dist/sw.js after the app, so the precache list is the real build output.
export function serviceWorkerPlugin(): Plugin {
  let outDir = ''
  return {
    name: 'vividhanzi-service-worker',
    apply: 'build',
    configResolved(config) {
      outDir = config.build.outDir
    },
    async closeBundle() {
      const files = readdirSync(outDir, { recursive: true, withFileTypes: true })
        .filter((e) => e.isFile())
        .map((e) => relative(outDir, join(e.parentPath, e.name)).split(sep).join('/'))
      const list = precacheList(files)
      // Names and bytes: files without a hash in their name can change in place.
      const hash = createHash('sha256')
      for (const f of list) hash.update(f + '\n').update(readFileSync(join(outDir, f)))
      const version = hash.digest('hex').slice(0, 8)
      await build({
        configFile: false,
        logLevel: 'warn',
        build: {
          lib: { entry: 'src/sw/sw.ts', formats: ['iife'], name: 'vividhanziSw', fileName: () => 'sw.js' },
          outDir,
          emptyOutDir: false,
          copyPublicDir: false,
        },
        define: { __PRECACHE__: JSON.stringify(list), __VERSION__: JSON.stringify(version) },
      })
    },
  }
}
