/// <reference types="vitest/config" />
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { cspPlugin } from './scripts/csp/vitePlugin.ts'
import { serviceWorkerPlugin } from './scripts/sw/vitePlugin.ts'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), serviceWorkerPlugin(), cspPlugin()],
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            // The HSK 1-4 dataset goes in its own file: it rarely changes, so the browser
            // reuses it from its cache even when the code changes. It is loaded after the
            // first screen (see hskData.ts); HSK 5 has its own, loaded on demand.
            { name: 'dataset', test: /[\\/]src[\\/]data[\\/](hsk[1-4][\\/]|index\.ts)/ },
          ],
        },
      },
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
  },
})
