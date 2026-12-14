import type { MessageKey } from '../../../i18n/index.ts'

/** How to say a tone, as a short tip (ready state) or target (after a miss). 5 and 0 are the neutral tone. */
export function toneTip(tone: number): MessageKey {
  switch (tone) {
    case 1:
      return 'lesson.speak.tip.1'
    case 2:
      return 'lesson.speak.tip.2'
    case 3:
      return 'lesson.speak.tip.3'
    case 4:
      return 'lesson.speak.tip.4'
    default:
      return 'lesson.speak.tip.neutral'
  }
}
