import { t } from '../../../i18n/index.ts'
import { MicIcon, StopIcon } from '../../speech/icons.tsx'
import type { RecordPhase } from '../../speech/useVoiceRecording.ts'

export const ROUND = 'flex items-center justify-center rounded-full disabled:opacity-50'

/** The round Record / Stop button. */
export function RecordButton({ phase, onRecord, onStop, small = false }: { phase: RecordPhase; onRecord: () => void; onStop: () => void; small?: boolean }) {
  const size = small ? 'size-12' : 'size-16'
  return phase === 'recording' ? (
    <button type="button" className={`${ROUND} ${size} bg-danger text-on-accent`} aria-label={t('lesson.speak.stop')} title={t('lesson.speak.stop')} onClick={onStop}>
      <StopIcon />
    </button>
  ) : (
    <button
      type="button"
      className={`${ROUND} ${size} bg-accent text-on-accent`}
      aria-label={t('lesson.speak.record')}
      title={t('lesson.speak.record')}
      disabled={phase !== 'idle'}
      onClick={onRecord}
    >
      <MicIcon />
    </button>
  )
}

/** "Recording… tap to stop" while recording, and the blocked-microphone message. */
export function RecordStatus({ phase, micBlocked }: { phase: RecordPhase; micBlocked: boolean }) {
  return (
    <>
      {phase === 'recording' && (
        <p role="status" className="text-center text-sm text-ink-muted">
          {t('lesson.speak.recording')}
        </p>
      )}
      {micBlocked && (
        <p role="alert" className="text-center text-danger">
          {t('lesson.speak.micBlocked')}
        </p>
      )}
    </>
  )
}
