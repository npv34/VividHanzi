import type { ReactNode } from 'react'
import { t } from '../../../i18n/index.ts'
import { SLOW_RATE } from '../../speech/speech.ts'
import { SpeakButton } from '../../speech/SpeakButton.tsx'
import { useCanSpeak } from '../../speech/useCanSpeak.ts'

const BUTTON = 'flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-line bg-surface px-3 text-xl hover:bg-accent-soft'

const BIG = 'raised flex items-center justify-center rounded-2xl bg-accent text-on-accent [--edge:var(--color-accent-edge)] hover:bg-accent-hover'

/** Listen and listen slowly; each shows Stop while heard. Nothing at all when the device has no Chinese voice. */
export function SpeakButtons({ text, className = '', start = false, big = false, compact = false, children }: { text: string; /** The question is what is heard. */ big?: boolean; /** Icons only. */ compact?: boolean; className?: string; /** Lined up on the left, under a text. */ start?: boolean; children?: ReactNode }) {
  const speaks = useCanSpeak()
  if (!speaks && !children) return null
  return (
    <div className={`flex flex-wrap items-end gap-2 ${start ? 'justify-start' : 'justify-center'} ${className}`}>
      {speaks && (
        <>
          <SpeakButton text={text} className={big ? `${BIG} size-24 [&_svg]:size-12` : BUTTON} label={t('lesson.listen')}>
            {!big && !compact && <span className="ml-1 text-base">{t('lesson.listenShort')}</span>}
          </SpeakButton>
          <SpeakButton text={text} rate={SLOW_RATE} slow className={big ? `${BIG} size-16 flex-col [&_svg]:size-7` : BUTTON} label={t('lesson.listenSlow')}>
            {!compact && <span className={`text-sm font-semibold ${big ? '' : 'ml-1'}`}>0.6×</span>}
          </SpeakButton>
        </>
      )}
      {children}
    </div>
  )
}
