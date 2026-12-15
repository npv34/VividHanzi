import { text } from '../text.ts'
import { contentTitle, type ContentRow } from './contentApi.ts'

/** The reviewer's note on content sent back: shown until it is sent for review again, which clears it. */
export function ReviewNote({ row }: { row: ContentRow }) {
  if (!row.reviewNote) return null
  return <p className="rounded-xl border border-line bg-surface p-3 whitespace-pre-line">{text.topicSet.reviewNote(row.reviewNote)}</p>
}

type HandledNotesProps = { rows: ContentRow[]; handled: boolean; onChange: (handled: boolean) => void }

/** Before sending several items at once: their reviewer's notes, and the person's own tick that they are dealt with. */
export function HandledNotes({ rows, handled, onChange }: HandledNotesProps) {
  const noted = rows.filter((row) => row.reviewNote)
  if (noted.length === 0) return null
  return (
    <section className="flex flex-col gap-2 rounded-xl border border-line p-3">
      <h3 className="font-medium">{text.review.notesTitle}</h3>
      <ul className="flex max-h-60 flex-col gap-2 overflow-y-auto text-sm">
        {noted.map((row) => (
          <li key={row.id}>
            <p className="font-medium">{contentTitle(row.kind, row.draft)}</p>
            <p className="whitespace-pre-line">{row.reviewNote}</p>
          </li>
        ))}
      </ul>
      <p className="text-sm text-ink-muted">{text.review.notesCleared}</p>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={handled} onChange={(event) => onChange(event.target.checked)} />
        {text.review.handled}
      </label>
    </section>
  )
}
