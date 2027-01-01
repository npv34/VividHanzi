import type { Ref } from 'react'
import { t } from '../../../i18n/index.ts'

/** How high each bar goes for the same voice: higher in the middle, so they look like a wave. */
const BARS = [0.35, 0.6, 0.45, 0.8, 0.6, 1, 0.75, 0.95, 0.55, 0.85, 0.5, 0.7, 0.4]

/** The microphone while it listens: bars that follow the voice. A tap stops it. */
export function VoiceMeter({ level, onStop, ref }: { level: number; onStop: () => void; ref?: Ref<HTMLButtonElement> }) {
  return (
    <button
      ref={ref}
      type="button"
      aria-label={t('lesson.speak.stop')}
      title={t('lesson.speak.stop')}
      onClick={onStop}
      className="flex h-16 w-full items-center justify-center gap-1.5 rounded-2xl border-2 border-accent bg-accent-soft"
    >
      {/* With reduced motion: one level, in one place */}
      <span aria-hidden="true" className="h-2 w-1/2 overflow-hidden rounded-full bg-line motion-safe:hidden">
        <span className="block h-full rounded-full bg-accent" style={{ width: `${level * 100}%` }} />
      </span>
      {BARS.map((share, i) => (
        <span key={i} aria-hidden="true" className="h-11 w-1.5 origin-center rounded-full bg-accent transition-transform motion-reduce:hidden" style={{ transform: `scaleY(${Math.max(0.14, level * share)})` }} />
      ))}
    </button>
  )
}
