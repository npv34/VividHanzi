import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './app/App.tsx'
import { registerServiceWorker } from './features/install/serviceWorker.ts'
import { listenForInstallPrompt } from './features/install/nativeInstallPrompt.ts'
import { setUiLocale } from './i18n/index.ts'
import { loadSettings } from './features/settings/settings.ts'
import './index.css'

const rootElement = document.getElementById('root')
if (!rootElement) {
  throw new Error('Element #root not found in index.html')
}

// The language must be set before React renders any text
const { uiLanguage } = loadSettings()
setUiLocale(uiLanguage)
document.documentElement.lang = uiLanguage

// Before mounting React: the browser may offer to install the app right after loading
listenForInstallPrompt()

if (import.meta.env.PROD && 'serviceWorker' in navigator) registerServiceWorker()

createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
