import { HanziText } from '../../../components/ui/HanziText.tsx'
import { t } from '../../../i18n/index.ts'
import type { LessonSentence } from '../../content/course.ts'
import { saidUnits } from './saidUnits.ts'

export type SaidMark = 'ok' | 'wrong'

const MARK_CLASSES: Record<SaidMark, string> = {
  ok: 'border-transparent text-success',
  wrong: 'border-danger bg-danger-soft text-danger',
}

type SaidSentenceProps = {
  sentence: LessonSentence
  /** How each character (a word in Korean) was said, once it has been checked. */
  marks?: readonly SaidMark[]
  hidePinyin?: boolean
  /** A tap on a character or word; without it they are only text. */
  onPick?: (text: string) => void
}

/** The sentence to read, character by character. It is also the result: each character takes the color of how it was said. No tone colors here, where red and green mean wrong and right. */
export function SaidSentence({ sentence, marks, hidePinyin = false, onPick }: SaidSentenceProps) {
  return (
    <div role="group" aria-label={sentence.words.map((word) => word.text).join('')} className="flex flex-wrap items-end justify-center gap-y-2">
      {saidUnits(sentence).map((unit, i) => {
        const said = unit.indexes.flatMap((index) => marks?.[index] ?? [])
        const mark = said.includes('wrong') ? 'wrong' : said[0]
        const className = `flex min-h-11 flex-col items-center justify-end rounded-xl border-b-4 px-1.5 py-1 ${mark ? MARK_CLASSES[mark] : 'border-transparent'}`
        const body = (
          <>
            {unit.pinyin && !hidePinyin && <span className="text-sm">{unit.pinyin}</span>}
            <HanziText className="text-3xl">{unit.text}</HanziText>
            {/* Color is not enough for everyone: the wrong ones are also underlined, and named for screen readers */}
            {mark && <span className="sr-only">{t(mark === 'ok' ? 'lesson.speak.charOk' : 'lesson.speak.charWrong')}</span>}
          </>
        )
        return onPick && unit.indexes.length > 0 ? (
          <button key={i} type="button" onClick={() => onPick(unit.text)} className={`${className} hover:bg-accent-soft`}>
            {body}
          </button>
        ) : (
          <span key={i} className={className}>
            {body}
          </span>
        )
      })}
    </div>
  )
}
