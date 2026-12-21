import { isRecord, readJson, writeJson, type KeyValueStorage } from '../lib/storage.ts'
import { isLanguageCode, type LanguageCode } from './index.ts'

/** On this device only, never synced: signing in brought a language this device had not chosen. */
const ACCOUNT_LANGUAGE_KEY = 'hanzivocab.accountLanguage'

export interface AccountLanguageNotice {
  account: LanguageCode
  /** What this device was studying, when it had chosen: the learner decides which one stays. */
  device?: LanguageCode
}

export const saveAccountLanguageNotice = (notice: AccountLanguageNotice, storage?: KeyValueStorage) => void writeJson(ACCOUNT_LANGUAGE_KEY, notice, storage)

export function loadAccountLanguageNotice(storage?: KeyValueStorage): AccountLanguageNotice | null {
  const saved = readJson(ACCOUNT_LANGUAGE_KEY, storage)
  if (!isRecord(saved) || !isLanguageCode(saved.account)) return null
  return { account: saved.account, ...(isLanguageCode(saved.device) && { device: saved.device }) }
}

export const clearAccountLanguageNotice = (storage?: KeyValueStorage) => void writeJson(ACCOUNT_LANGUAGE_KEY, null, storage)
