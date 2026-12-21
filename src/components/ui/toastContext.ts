import { createContext, use } from 'react'

export interface ToastMessage {
  text: string
  link?: { to: string; label: string }
}

/** Shows a short message at the bottom for a while. Does nothing without a <ToastProvider>. */
export const ToastContext = createContext<(message: ToastMessage) => void>(() => {})

export const useToast = () => use(ToastContext)
