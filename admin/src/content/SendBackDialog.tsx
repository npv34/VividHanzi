import type { SupabaseClient } from '@supabase/supabase-js'
import { useId, useState } from 'react'
import { Button } from '../../../src/components/ui/Button.tsx'
import { sendBackNote } from '../ai/contentReview.ts'
import { Dialog } from '../components/Dialog.tsx'
import { useToast } from '../components/toastContext.ts'
import { text } from '../text.ts'
import { contentTitle, requestChanges, type ContentRow } from './contentApi.ts'
import { toFailure } from './contentFailure.ts'

/** Sends a row in review back to its author with AI's reasons as an editable note. `onDone` runs after a successful send. */
export function SendBackDialog({ client, row, issues, onClose, onDone }: { client: SupabaseClient; row: ContentRow; issues: string[]; onClose: () => void; onDone: () => void }) {
  const id = useId()
  const toast = useToast()
  const [note, setNote] = useState(() => sendBackNote(issues))
  const [busy, setBusy] = useState(false)

  const send = async () => {
    setBusy(true)
    try {
      await requestChanges(client, row.id, note.trim())
      toast.success(text.aiReview.sentBack)
      onDone()
      onClose()
    } catch (error) {
      const failed = toFailure(error)
      toast.error(failed.kind === 'message' ? failed.message : text.error)
      setBusy(false)
      onDone() // the row may have been handled by someone else: reload the list
    }
  }

  return (
    <Dialog title={text.aiReview.sendBackTitle(contentTitle(row.kind, row.draft))} open onClose={() => !busy && onClose()}>
      <div className="flex flex-col gap-3">
        <label htmlFor={`${id}-note`} className="text-sm font-medium">
          {text.review.note}
        </label>
        <textarea id={`${id}-note`} value={note} onChange={(event) => setNote(event.target.value)} rows={8} className="w-full rounded-xl border border-line bg-surface px-3 py-2" />
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            {text.bulk.cancel}
          </Button>
          <Button onClick={() => void send()} disabled={busy || note.trim() === ''}>
            {text.aiReview.sendBack}
          </Button>
        </div>
      </div>
    </Dialog>
  )
}
