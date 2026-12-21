import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './app/App.tsx'
import { registerServiceWorker } from './features/install/serviceWorker.ts'
import { listenForInstallPrompt } from './features/install/nativeInstallPrompt.ts'
import { setUiLocale } from './i18n/index.ts'
import { loadSettings } from './features/settings/settings.ts'
import { getSupabaseConfig } from './features/account/supabase.ts'
import { syncSoundFiles } from './features/sounds/soundFiles.ts'
import { setSoundFiles } from './features/sounds/sounds.ts'
import { unlockSpeechOnTap } from './features/speech/speech.ts'
import { startClips, unlockClipsOnTap } from './features/speech/clipPlayer.ts'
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

// From the first tap anywhere, so a lesson opened later can read by itself on iPhone
unlockSpeechOnTap()
unlockClipsOnTap()

if (import.meta.env.PROD && 'serviceWorker' in navigator) registerServiceWorker()

// The admin's uploaded sounds, in the background: answers use the built-in ones until they arrive
const supabaseConfig = getSupabaseConfig()
if (supabaseConfig) {
  // The pre-generated speech: its settings saved here at once, the latest in the background
  void startClips({ config: supabaseConfig, fetchFn: fetch })
  // At the first tap or key: no answer comes before one, and until then the courses need the network more
  const loadSounds = () => {
    for (const type of ['pointerdown', 'keydown']) document.removeEventListener(type, loadSounds, true)
    void syncSoundFiles({
      config: supabaseConfig,
      fetchFn: fetch,
      storage: localStorage,
      cacheStorage: 'caches' in globalThis ? caches : undefined,
      apply: setSoundFiles,
    })
  }
  for (const type of ['pointerdown', 'keydown']) document.addEventListener(type, loadSounds, true)
}

createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
