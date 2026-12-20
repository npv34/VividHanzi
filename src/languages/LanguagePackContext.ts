import { createContext, useContext } from 'react'
import { getLanguagePack } from './index.ts'
import type { LanguagePack } from './types.ts'

/** The language being studied. No provider yet: everyone studies Chinese. */
export const LanguagePackContext = createContext<LanguagePack>(getLanguagePack('zh'))

export const useLanguagePack = (): LanguagePack => useContext(LanguagePackContext)
