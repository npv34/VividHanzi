import type { MessageKey } from '../i18n/index.ts'
import type { LanguageFeature } from '../languages/index.ts'

export type NavigationItem = {
  path: string
  labelKey: MessageKey
  /** Decorative character used as an icon (not read by screen readers). */
  symbol: string
  /** Other path prefixes that also mark this item as active. */
  activePrefixes?: readonly string[]
  /** Shown only when the language being studied has this feature. */
  feature?: LanguageFeature
}

/**
 * Main navigation sections. Adding a new section = adding an entry here
 * and its <Route> in AppRoutes. Statistics and Settings are opened from
 * the profile.
 */
export const NAVIGATION_ITEMS: readonly NavigationItem[] = [
  { path: '/', labelKey: 'nav.dashboard', symbol: '首' },
  { path: '/courses', labelKey: 'nav.courses', symbol: '课' },
  { path: '/study', labelKey: 'nav.study', symbol: '学', activePrefixes: ['/readings'] },
  { path: '/dictionary', labelKey: 'nav.dictionary', symbol: '典', feature: 'dictionary' },
  { path: '/profile', labelKey: 'nav.profile', symbol: '我' },
]

