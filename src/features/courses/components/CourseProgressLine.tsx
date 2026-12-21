import { ProgressBar } from '../../../components/ui/ProgressBar.tsx'
import { t, tCount } from '../../../i18n/index.ts'

/** A progress bar with "x/y lessons" or "x/y parts" next to it. */
export function CourseProgressLine({ done, total, unit }: { done: number; total: number; unit: 'lessons' | 'parts' }) {
  const text = unit === 'lessons' ? t('courses.lessonsDone', { done, total }) : tCount(total, 'lessonOverview.progressOne', 'lessonOverview.progress', { done, total })
  return (
    <div className="flex items-center gap-3">
      <div className="flex-1">
        <ProgressBar value={done} max={total} label={text} />
      </div>
      <span aria-hidden="true" className="shrink-0 text-sm text-ink-muted">
        {text}
      </span>
    </div>
  )
}
