import { Button } from '../../../../src/components/ui/Button.tsx'
import type { LessonWord } from '../../../../src/features/content/course.ts'
import { text } from '../../text.ts'

const inputClasses = 'w-full rounded-lg border border-line bg-surface px-2 py-1'

type Props = {
  vocab: readonly LessonWord[]
  onChange: (next: LessonWord[]) => void
}

type Field = 'text' | 'vi' | 'en' | 'example' | 'hanja'

/** Sets one field; an emptied optional field (English, example, hanja) leaves the word. */
function withField(word: LessonWord, field: Field, value: string): LessonWord {
  if (field === 'text') return { ...word, text: value }
  if (field === 'vi' || field === 'en') {
    const meaning = { ...word.meaning, [field]: value }
    if (meaning.en === '') delete meaning.en
    return { ...word, meaning }
  }
  const next = { ...word, [field]: value }
  if (value === '') delete next[field]
  return next
}

const valueOf = (word: LessonWord, field: Field) => (field === 'text' ? word.text : field === 'vi' || field === 'en' ? (word.meaning[field] ?? '') : (word[field] ?? ''))

/** A Korean lesson's vocabulary, typed in by the teacher: one row per word. */
export function LessonVocab({ vocab, onChange }: Props) {
  const t = text.course.lesson.vocab
  const fields: Field[] = ['text', 'vi', 'en', 'example', 'hanja']
  const change = (index: number, field: Field, value: string) => onChange(vocab.map((w, i) => (i === index ? withField(w, field, value) : w)))

  return (
    <section aria-label={text.course.lesson.words} className="flex flex-col gap-3">
      <h3 className="text-lg font-semibold">{text.course.lesson.words}</h3>
      {vocab.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-ink-muted">
                {t.columns.map((name) => (
                  <th key={name} className="px-1 py-1 font-medium">
                    {name}
                  </th>
                ))}
                <th />
              </tr>
            </thead>
            <tbody>
              {vocab.map((word, i) => (
                // Index keys: words are edited in place and may share a text while being typed
                <tr key={i}>
                  {fields.map((field) => (
                    <td key={field} className="px-1 py-1">
                      <input aria-label={t[field](i + 1)} value={valueOf(word, field)} onChange={(event) => change(i, field, event.target.value)} className={inputClasses} />
                    </td>
                  ))}
                  <td className="px-1 py-1">
                    <Button variant="danger-quiet" aria-label={t.remove(i + 1)} onClick={() => onChange(vocab.filter((_, k) => k !== i))}>
                      ✕
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div>
        <Button variant="secondary" onClick={() => onChange([...vocab, { text: '', meaning: { vi: '' } }])}>
          {t.add}
        </Button>
      </div>
    </section>
  )
}
