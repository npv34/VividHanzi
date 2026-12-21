import { t } from '../../../i18n/index.ts'
import type { DisplayStatus } from '../progress.ts'

const STATUS_CLASSES: Record<DisplayStatus, string> = {
  new: 'border-line text-ink-muted',
  learning: 'border-accent/40 bg-accent-soft text-accent-strong',
  mastered: 'border-success/40 bg-success/10 text-success',
  excluded: 'border-dashed border-line text-ink-muted',
}

/** Badge with an item's state: new, learning, mastered or excluded. */
export function StatusBadge({ status }: { status: DisplayStatus }) {
  return (
    <span className={`inline-block shrink-0 rounded-full border px-2.5 py-0.5 text-xs font-medium ${STATUS_CLASSES[status]}`}>
      {t(`status.${status}`)}
    </span>
  )
}
