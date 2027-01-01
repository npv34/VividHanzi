import { t } from '../../../i18n/index.ts'
import type { ToneVerdict } from '../../speech/pronunciation/judge.ts'
import { isKorean, type Verdict } from './usePronunciation.ts'

const tone = (n: number) => (n === 5 || n === 0 ? t('lesson.speak.toneNeutral') : t('lesson.speak.tone', { n }))

const heardLine = (c: NonNullable<ToneVerdict['chars']>[number]) =>
  t('lesson.speak.heardAs', { char: c.char, pinyin: c.pinyin, heard: tone(c.heard) }) + (c.written !== undefined && c.written !== (c.expected || 5) ? ` (${t('lesson.speak.toneChange')})` : '')

/** The verdict in a few words; how many were right when there is more than one to count. */
export function verdictTitle(verdict: Verdict | 'error', word: boolean): string {
  if (verdict === 'error') return t('lesson.speak.scoreError')
  if (verdict.status === 'unclear') return t(word ? 'lesson.speak.unclearWord' : 'lesson.speak.unclear')
  const korean = isKorean(verdict)
  if (verdict.status === 'good') return t(!word ? 'lesson.speak.sentenceRight' : korean ? 'lesson.speak.correct' : 'lesson.speak.correctTitle')
  const said = korean ? verdict.words : verdict.chars
  if (!said || said.length < 2) return t('lesson.speak.almost')
  return t(korean ? 'lesson.speak.almostWords' : 'lesson.speak.almostChars', { right: said.filter(({ ok }) => ok).length, total: said.length })
}

/** What was heard instead, for each character or word said wrong. */
export function missedLines(verdict: Verdict | 'error'): { text: string; line: string }[] {
  if (verdict === 'error' || verdict.status !== 'mistakes') return []
  if (isKorean(verdict)) return (verdict.words ?? []).flatMap(({ word, ok }) => (ok ? [] : [{ text: word, line: t('lesson.speak.wordUnclear', { word }) }]))
  return (verdict.chars ?? []).flatMap((c) => (c.ok ? [] : [{ text: c.char, line: heardLine(c) }]))
}
