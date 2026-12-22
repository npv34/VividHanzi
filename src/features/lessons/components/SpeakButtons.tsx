import type { ReactNode } from 'react'
import { t } from '../../../i18n/index.ts'
import { SLOW_RATE } from '../../speech/speech.ts'
import { SpeakButton } from '../../speech/SpeakButton.tsx'
import { useCanSpeak } from '../../speech/useCanSpeak.ts'

const BUTTON = 'flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-line bg-surface px-3 text-xl hover:bg-accent-soft'

/** Listen and listen slowly; each shows Stop while heard. Nothing at all when the device has no Chinese voice. */
export function SpeakButtons({ text, className = '', start = false, children }: { text: string; className?: string; /** Lined up on the left, under a text. */ start?: boolean; children?: ReactNode }) {
  const speaks = useCanSpeak()
  if (!speaks && !children) return null
  return (
    <div className={`flex flex-wrap gap-2 ${start ? 'justify-start' : 'justify-center'} ${className}`}>
      {speaks && (
        <>
          <SpeakButton text={text} className={BUTTON} label={t('lesson.listen')}>
            <span className="ml-1 text-base">{t('lesson.listenShort')}</span>
          </SpeakButton>
          <SpeakButton text={text} rate={SLOW_RATE} slow className={BUTTON} label={t('lesson.listenSlow')}>
        <span className="ml-1 text-sm font-semibold">0.6×</span>
      </SpeakButton>
        </>
      )}
      {children}
    </div>
  )
}
