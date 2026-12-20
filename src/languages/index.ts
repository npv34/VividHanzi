import type { LanguageCode, LanguagePack } from './types.ts'
import { zhPack } from './zh.ts'

export type { LanguageCode, LanguageFeature, LanguagePack } from './types.ts'

const PACKS: Record<LanguageCode, LanguagePack> = { zh: zhPack }

export const LANGUAGE_CODES = Object.keys(PACKS) as LanguageCode[]

export const isLanguageCode = (value: unknown): value is LanguageCode => typeof value === 'string' && Object.hasOwn(PACKS, value)

export const getLanguagePack = (code: LanguageCode): LanguagePack => PACKS[code]
