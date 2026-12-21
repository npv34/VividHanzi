import { useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { t } from '../../i18n/index.ts'
import { ToastContext, type ToastMessage } from './toastContext.ts'

const SHOWN_MS = 8000

/** One message at a time, above the navigation; it goes away on its own or with ✕. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<ToastMessage | null>(null)
  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(null), SHOWN_MS)
    return () => clearTimeout(timer)
  }, [toast])
  return (
    <ToastContext value={setToast}>
      {children}
      {/* Always there: a live region announces only what changes inside it */}
      <div aria-live="polite" data-testid="toast" className="pointer-events-none fixed inset-x-3 bottom-[calc(var(--mobile-nav-height)+0.75rem)] z-40 flex justify-center md:bottom-6">
        {toast && (
          <div className="pointer-events-auto flex max-w-md items-center gap-3 rounded-xl border border-line bg-surface py-1 pr-1 pl-4 shadow-lg">
            <p>
              {toast.text}{' '}
              {toast.link && (
                <Link to={toast.link.to} className="text-accent-strong underline underline-offset-2" onClick={() => setToast(null)}>
                  {toast.link.label}
                </Link>
              )}
            </p>
            <button type="button" aria-label={t('common.dismiss')} title={t('common.dismiss')} className="flex size-11 shrink-0 items-center justify-center text-ink-muted hover:text-ink" onClick={() => setToast(null)}>
              <span aria-hidden="true">✕</span>
            </button>
          </div>
        )}
      </div>
    </ToastContext>
  )
}
