import type { ReactNode } from 'react'
import { HanziText } from '../../../components/ui/HanziText.tsx'
import { t, tCount } from '../../../i18n/index.ts'
import type { Badge, BadgeId } from '../badges.ts'

const line = (path: string) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="size-8">
    <path d={path} />
  </svg>
)
const ICONS: Record<BadgeId, ReactNode> = {
  streak: line('M12 3c1 4 6 6 6 11a6 6 0 0 1-12 0c0-2.500 1.500-4 2.500-5.500.5 1.500 1 2 2 2.500 0-3 .5-5.500 1.500-8z'),
  answers: line('M4 5h16v11H10l-4 4v-4H4zM9 10.500l2 2 4-4'),
  words: line('M8 4h11v13H8zM5 7v13h11'),
  lessons: line('M12 6c-2-1.500-5-2-8-2v14c3 0 6 .5 8 2 2-1.500 5-2 8-2V4c-3 0-6 .5-8 2zM12 6v14'),
  writing: line('M4 20l1-5L16 4l4 4L9 19zM13.500 6.500l4 4'),
  hangul: <HanziText className="text-3xl font-semibold">가</HanziText>,
}

/** "7 days in a row": what the step asks for. */
export const badgeText = (id: BadgeId, step: number): string => (id === 'hangul' ? t('badges.hangul') : tCount(step, `badges.${id}One`, `badges.${id}`))

/** Gold once earned, grey and dashed before. */
export function BadgeMedal({ badge: { id, level }, className = '' }: { badge: Badge; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`flex size-16 shrink-0 items-center justify-center rounded-full border-4 ${level > 0 ? 'border-gold bg-gold-soft text-ink' : 'border-dashed border-line text-ink-muted'} ${className}`}
    >
      {ICONS[id]}
    </span>
  )
}
