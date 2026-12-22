import { getBrowserStorage, isRecord, readJson, writeJson } from '../../lib/storage.ts'
import type { LanguageCode } from '../../languages/types.ts'
import { ACTION_CODES, type ActionCode } from './summary.ts'

export type WeeklyInsight = { text: string; actions: ActionCode[] }

/** What the last call said, so Home shows this week's note at once: the note, or that the feature is off. */
export type CachedInsight = { userId: string; /** Unset in notes saved before there were two: Chinese. */ studied?: LanguageCode } & ((WeeklyInsight & { week: string }) | { off: true })

const KEY = 'hanzivocab.insight'

export const asActions = (raw: unknown): ActionCode[] => (Array.isArray(raw) ? raw.filter((a): a is ActionCode => ACTION_CODES.includes(a as ActionCode)) : [])

export function loadCachedInsight(): CachedInsight | undefined {
  const saved = readJson(KEY)
  if (!isRecord(saved) || typeof saved.userId !== 'string') return undefined
  const studied = saved.studied === 'ko' ? { studied: 'ko' as const } : {}
  if (saved.off === true) return { userId: saved.userId, ...studied, off: true }
  if (typeof saved.week !== 'string' || typeof saved.text !== 'string') return undefined
  return { userId: saved.userId, ...studied, week: saved.week, text: saved.text, actions: asActions(saved.actions) }
}

export function saveCachedInsight(insight: CachedInsight): void {
  writeJson(KEY, insight)
}

/** Also on sign-out: the note is the learner's own. */
export function clearCachedInsight(): void {
  try {
    getBrowserStorage()?.removeItem(KEY)
  } catch {
    // Nothing saved, nothing to clear
  }
}
