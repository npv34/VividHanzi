import { HanziText } from '../../../components/ui/HanziText.tsx'
import { t } from '../../../i18n/index.ts'
import { HANGUL } from '../../../languages/script.ts'
import type { LessonSentence } from '../../content/course.ts'
import { saidUnits, type SaidUnit } from './saidUnits.ts'

/** `fixed`: wrong in the sentence, then right when it was said again. */
export type SaidMark = 'ok' | 'wrong' | 'fixed'

const MARK_CLASSES: Record<SaidMark, string> = {
  ok: 'border-transparent text-success',
  fixed: 'border-success bg-success-soft text-success',
  wrong: 'border-danger bg-danger-soft text-danger',
}

const MARK_NAMES = { ok: 'lesson.speak.charOk', fixed: 'lesson.speak.charFixed', wrong: 'lesson.speak.charWrong' } as const

/** Each unit with the punctuation after it, so a line never starts with a full stop. */
const withPunctuation = (units: readonly SaidUnit[]): SaidUnit[][] =>
  units.reduce<SaidUnit[][]>((groups, unit) => (unit.indexes.length === 0 && groups.length > 0 ? [...groups.slice(0, -1), [...groups.at(-1)!, unit]] : [...groups, [unit]]), [])

type SaidSentenceProps = {
  sentence: LessonSentence
  /** How each character (a word in Korean) was said, once it has been checked. */
  marks?: readonly (SaidMark | undefined)[] | undefined
  /** While reading: how many characters have been heard, from the first. */
  lit?: number
  hidePinyin?: boolean
  /** A tap on a character or word, with how it was said; without it they are only text. */
  onPick?: ((unit: SaidUnit, mark: SaidMark | undefined) => void) | undefined
}

/** The sentence to read, character by character. It is also the result: each character takes the color of how it was said. No tone colors here, where red and green mean wrong and right. */
export function SaidSentence({ sentence, marks, lit = 0, hidePinyin = false, onPick }: SaidSentenceProps) {
  return (
    <div role="group" aria-label={sentence.words.map((word) => word.text).join('')} className="flex flex-wrap items-end justify-center gap-y-2">
      {withPunctuation(saidUnits(sentence)).map((units, group) => (
        <span key={group} className="flex items-end">
          {units.map((unit, i) => {
            const said = unit.indexes.flatMap((index) => marks?.[index] ?? [])
            const mark = said.includes('wrong') ? 'wrong' : said.includes('fixed') ? 'fixed' : said[0]
            const heard = unit.indexes.length > 0 && unit.indexes.every((index) => index < lit)
            const className = `flex min-h-11 flex-col items-center justify-end rounded-xl border-b-4 px-1.5 py-1 ${mark ? MARK_CLASSES[mark] : `border-transparent ${heard ? 'anim-heard text-accent-strong' : ''}`}`
            const body = (
              <>
                {unit.pinyin && !hidePinyin && <span className="text-sm">{unit.pinyin}</span>}
                <HanziText className="text-3xl">{unit.text}</HanziText>
                {/* Color is not enough for everyone: the wrong ones are also underlined, and named for screen readers */}
                {mark && <span className="sr-only">{t(mark === 'wrong' && !unit.pinyin && HANGUL.test(unit.text) ? 'lesson.speak.wordWrong' : MARK_NAMES[mark])}</span>}
              </>
            )
            return onPick && unit.indexes.length > 0 ? (
              <button key={i} type="button" data-heard={heard || undefined} onClick={() => onPick(unit, mark)} className={`${className} hover:bg-accent-soft`}>
                {body}
              </button>
            ) : (
              <span key={i} data-heard={heard || undefined} className={className}>
                {body}
              </span>
            )
          })}
        </span>
      ))}
    </div>
  )
}
