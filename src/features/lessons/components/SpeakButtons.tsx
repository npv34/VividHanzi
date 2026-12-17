import { t } from '../../../i18n/index.ts'
import { SLOW_RATE } from '../../speech/speech.ts'
import { SpeakButton } from '../../speech/SpeakButton.tsx'
import { useCanSpeak } from '../../speech/useCanSpeak.ts'

const BUTTON = 'flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-line bg-surface px-3 text-xl hover:bg-accent-soft'

/** Listen and listen slowly; each shows Stop while heard. Nothing at all when the device has no Chinese voice. */
export function SpeakButtons({ text, className = '' }: { text: string; className?: string }) {
  if (!useCanSpeak()) return null
  return (
    <div className={`flex gap-2 ${className}`}>
      <SpeakButton text={text} className={BUTTON} label={t('lesson.listen')} />
      <SpeakButton text={text} rate={SLOW_RATE} slow className={BUTTON} label={t('lesson.listenSlow')}>
        <span className="ml-1 text-sm font-semibold">0.6×</span>
      </SpeakButton>
    </div>
  )
}
