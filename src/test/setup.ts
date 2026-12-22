// Adds matchers like toBeInTheDocument() to expect()
import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, vi } from 'vitest'
import { offlineFetch } from './fakeFetch.ts'
import { loadHsk } from '../features/dictionary/hskData.ts'
import { loadAllPages } from '../app/pages.ts'

// In the app the pages wait for the dataset (HskGate); tests start with it, as on a visit after the first
await loadHsk()

// The pages of the routes a test file imported (none for the rest): they render at once, as after the first screen
beforeAll(() => loadAllPages())

beforeEach(() => {
  // Tests never go to the internet: without a fake fetch, everything is "offline"
  vi.stubGlobal('fetch', offlineFetch)
})

afterEach(() => {
  // Unmounts rendered components between tests
  cleanup()
  // Each test starts with no saved progress
  localStorage.clear()
  vi.unstubAllGlobals()
})
