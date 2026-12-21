import type { MessageKey } from '../i18n/index.ts'
import type { LanguageCode, LanguageFeature } from '../languages/index.ts'

export type NavigationItem = {
  path: string
  labelKey: MessageKey
  /** Decorative character of the language being studied, used as an icon (not read by screen readers). */
  symbol: Record<LanguageCode, string>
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
  { path: '/', labelKey: 'nav.dashboard', symbol: { zh: '首', ko: '홈' } },
  { path: '/courses', labelKey: 'nav.courses', symbol: { zh: '课', ko: '강' } },
  { path: '/study', labelKey: 'nav.study', symbol: { zh: '学', ko: '공' }, activePrefixes: ['/readings'] },
  { path: '/dictionary', labelKey: 'nav.dictionary', symbol: { zh: '典', ko: '사' }, feature: 'dictionary' },
  { path: '/profile', labelKey: 'nav.profile', symbol: { zh: '我', ko: '나' } },
]

