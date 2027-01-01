import { t } from '../../../i18n/index.ts'
import type { ToneVerdict } from '../../speech/pronunciation/judge.ts'
import { isKorean, type Pronunciation } from './usePronunciation.ts'

export const tone = (n: number) => (n === 5 || n === 0 ? t('lesson.speak.toneNeutral') : t('lesson.speak.tone', { n }))

export const heardLine = (c: NonNullable<ToneVerdict['chars']>[number]) =>
  t('lesson.speak.heardAs', { char: c.char, pinyin: c.pinyin, heard: tone(c.heard) }) + (c.written !== undefined && c.written !== (c.expected || 5) ? ` (${t('lesson.speak.toneChange')})` : '')

/** The verdict in a few words; how many were right, those put right since included, when there is more than one to count. */
export function verdictTitle({ verdict, marks, allFixed }: Pronunciation, word: boolean): string {
  if (!verdict) return ''
  if (verdict === 'error') return t('lesson.speak.scoreError')
  if (verdict.status === 'unclear') return t(word ? 'lesson.speak.unclearWord' : 'lesson.speak.unclear')
  const korean = isKorean(verdict)
  if (verdict.status === 'good') return t(!word ? 'lesson.speak.sentenceRight' : korean ? 'lesson.speak.correct' : 'lesson.speak.correctTitle')
  if (allFixed) return t('lesson.speak.allFixed')
  if (!marks || marks.length < 2) return t('lesson.speak.almost')
  return t(korean ? 'lesson.speak.almostWords' : 'lesson.speak.almostChars', { right: marks.filter((mark) => mark !== 'wrong').length, total: marks.length })
}

/** What was heard instead, for each character or word still wrong. */
export function missedLines({ parts, marks }: Pronunciation): string[] {
  return (parts ?? []).flatMap((part, i) => (marks![i] !== 'wrong' ? [] : ['char' in part ? heardLine(part) : t('lesson.speak.wordUnclear', { word: part.word })]))
}
