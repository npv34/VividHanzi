import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App.tsx'
import { setUiLocale } from '../../src/i18n/index.ts'
import './admin.css'

// The learner player (lesson preview) reads this; admin text itself is Vietnamese only
setUiLocale('vi')

// A meta CSP cannot set frame-ancestors: inside a frame (clickjacking), render nothing
if (window.top !== window.self) throw new Error('The admin app does not run inside a frame')

const rootElement = document.getElementById('root')
if (!rootElement) {
  throw new Error('Element #root not found in index.html')
}

createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
