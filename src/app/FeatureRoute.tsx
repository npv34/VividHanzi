import type { ReactNode } from 'react'
import { Navigate } from 'react-router'
import { useLanguagePack } from '../languages/LanguagePackContext.ts'
import type { LanguageFeature } from '../languages/index.ts'

/** A page only some languages have: the others go Home. */
export function FeatureRoute({ feature, children }: { feature: LanguageFeature; children: ReactNode }) {
  return useLanguagePack().features.has(feature) ? children : <Navigate to="/" replace />
}
