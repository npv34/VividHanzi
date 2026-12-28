import { en, type MessageKey } from './en.ts'
import { vi } from './vi.ts'

export type { MessageKey }

export type UiLocale = 'en' | 'vi'

const messages: Record<UiLocale, Record<MessageKey, string>> = { en, vi }

let activeLocale: UiLocale = 'en'

/** Sets the UI language; main.tsx calls it once from Settings before React renders. */
export function setUiLocale(locale: UiLocale): void {
  activeLocale = locale
}

export function getUiLocale(): UiLocale {
  return activeLocale
}

function intlLocale(): string {
  return activeLocale === 'vi' ? 'vi-VN' : 'en'
}

/**
 * Returns the UI text for a key in the active language.
 * Placeholders in braces are filled from `params`:
 * t('practice.progress', { current: 3, total: 10 }) → "Card 3 of 10".
 */
export function t(key: MessageKey, params: Record<string, string | number> = {}): string {
  return messages[activeLocale][key].replace(/\{(\w+)\}/g, (placeholder, name: string) =>
    name in params ? String(params[name]) : placeholder,
  )
}

/**
 * Text with a number that changes between singular and plural:
 * tCount(1, 'sets.wordCountOne', 'sets.wordCount') → "1 word"; with 3 → "3 words".
 */
export function tCount(count: number, one: MessageKey, other: MessageKey, params: Record<string, string | number> = {}): string {
  return t(count === 1 ? one : other, { count, ...params })
}

/** Percentage in the active language's format: 0.75 → "75%"; a little is never "0%": 0.002 → "<1%". */
export function formatPercent(ratio: number): string {
  const format = new Intl.NumberFormat(intlLocale(), { style: 'percent' })
  return ratio > 0 && ratio < 0.005 ? `<${format.format(0.01)}` : format.format(ratio)
}

/** Short day in the active language: "Mon, Sep 28". */
export function formatShortDay(date: Date): string {
  return new Intl.DateTimeFormat(intlLocale(), { weekday: 'short', month: 'short', day: 'numeric' }).format(date)
}

/** Date in the active language's medium format: "Sep 28, 2026". */
export function formatDate(date: Date): string {
  return new Intl.DateTimeFormat(intlLocale(), { dateStyle: 'medium' }).format(date)
}

/** Short month in the active language: "Sep". */
export function formatMonth(date: Date): string {
  return new Intl.DateTimeFormat(intlLocale(), { month: 'short' }).format(date)
}

/** Weekday in the active language: "Mon", "Thứ 2"; narrow, for small spaces: "M", "T2". */
export function formatWeekday(date: Date, weekday: 'short' | 'narrow' = 'short'): string {
  return new Intl.DateTimeFormat(intlLocale(), { weekday }).format(date)
}

/** Day and month in the active language: "Sep 28". */
export function formatDayMonth(date: Date): string {
  return new Intl.DateTimeFormat(intlLocale(), { month: 'short', day: 'numeric' }).format(date)
}

/** Day and month as numbers, for small spaces: "12/16" in English, "16/12" in Vietnamese. */
export function formatNumericDay(date: Date): string {
  return new Intl.DateTimeFormat(intlLocale(), { month: 'numeric', day: 'numeric' }).format(date)
}

/** Month and year in the active language: "December 2026". */
export function formatMonthYear(date: Date): string {
  return new Intl.DateTimeFormat(intlLocale(), { month: 'long', year: 'numeric' }).format(date)
}
