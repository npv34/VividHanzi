import { useEffect, useRef, useState } from 'react'
import { Button } from '../../../src/components/ui/Button.tsx'
import type { AiFillItem, AiFillKind } from '../../../supabase/functions/ai-fill/request.ts'
import { useToast } from '../components/toastContext.ts'
import { useAdminAuth } from '../auth/adminAuthContext.ts'
import { text } from '../text.ts'
import { aiErrorMessage, callAiFill } from './aiApi.ts'
import type { AiFillResult } from './aiFill.ts'
import { chunkItems } from './aiFill.ts'

type Props = {
  kind: AiFillKind
  /** The language of the content (a Korean course); Chinese by default. */
  language?: 'zh' | 'ko'
  /** The blanks as of now: read when the button is pressed. */
  blanks: AiFillItem[]
  /** Applies a batch to the editor's CURRENT content (and may save it); returns how many cells it filled. */
  onResults: (results: AiFillResult[]) => number | Promise<number>
  /** Another AI run is going on the same page */
  disabled?: boolean
  onRunningChange?: (running: boolean) => void
  /** Blanks filled without the AI (from the dictionary), first: how many, and how. */
  local?: { count: number; fill: () => number }
}

export function AiFillButton({ kind, language = 'zh', blanks, onResults, disabled = false, onRunningChange, local }: Props) {
  const total = blanks.length + (local?.count ?? 0)
  const auth = useAdminAuth()
  const toast = useToast()
  const [running, setRunning] = useState(false)
  const [progress, setProgress] = useState<string | null>(null)
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  useEffect(() => onRunningChange?.(running), [running, onRunningChange])
  // Leaving stops the AI: ask first (the browser shows its own wording)
  useEffect(() => {
    if (!running) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [running])
  if (auth.status !== 'ready') return null
  const client = auth.client

  const run = async () => {
    let filled = local?.fill() ?? 0
    setRunning(true)
    setProgress(text.ai.working(filled, total))
    try {
      for (const batch of chunkItems(blanks)) {
        if (!mounted.current) return
        const results = await callAiFill(client, kind, batch, language)
        if (!mounted.current) return
        filled += await onResults(results)
        setProgress(text.ai.working(filled, total))
      }
      if (mounted.current) {
        setProgress(null)
        toast.success(text.ai.progress(filled, total))
      }
    } catch (e) {
      if (mounted.current) {
        setProgress(null)
        if (filled > 0) toast.success(text.ai.progress(filled, total))
        toast.error(aiErrorMessage(e))
      }
    } finally {
      if (mounted.current) setRunning(false)
    }
  }

  return (
    <>
      <Button variant="secondary" disabled={running || disabled || total === 0} aria-busy={running} onClick={() => void run()}>
        {running ? text.ai.filling : text.ai.fillButton}
      </Button>
      {total === 0 && !progress && <span className="text-sm text-ink-muted">{text.ai.nothingToFill}</span>}
      {progress && (
        <p role="status" className="text-ink-muted">
          {progress}
        </p>
      )}
    </>
  )
}
