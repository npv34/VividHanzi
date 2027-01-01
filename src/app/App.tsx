import { BrowserRouter } from 'react-router'
import { AppProviders } from './AppProviders.tsx'
import { AppRoutes } from './AppRoutes.tsx'
import { ReminderKeeper } from '../features/reminders/ReminderKeeper.tsx'
import { useSplash } from './useSplash.ts'

// On GitHub Pages the app lives at /VividHanzi/: the router needs that base
// (Vite exposes it as BASE_URL, which is '/' in development).
const basename = import.meta.env.BASE_URL.replace(/\/$/, '')

function SplashEnd() {
  useSplash()
  return null
}

export function App() {
  return (
    <BrowserRouter basename={basename}>
      <AppProviders>
        <SplashEnd />
        <ReminderKeeper />
        <AppRoutes />
      </AppProviders>
    </BrowserRouter>
  )
}
