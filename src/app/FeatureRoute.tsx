import type { ReactNode } from 'react'
import { useLanguagePack } from '../languages/LanguagePackContext.ts'
import type { LanguageFeature } from '../languages/index.ts'
import { OtherLanguageNotice } from '../languages/OtherLanguageNotice.tsx'

/** A page only some languages have: in the others it says so. */
export function FeatureRoute({ feature, children }: { feature: LanguageFeature; children: ReactNode }) {
  return useLanguagePack().features.has(feature) ? children : <OtherLanguageNotice kind="feature" />
}
