import { AdminApiError } from '../lib/apiError.ts'
import { text } from '../text.ts'

/** Vietnamese text for a failed call: by the database's message, then by the error kind, then a generic one. */
export function classErrorText(error: unknown): string {
  const errors: Record<string, string | undefined> = text.classes.errors
  if (!(error instanceof AdminApiError)) return text.classes.errors.unknown
  return errors[error.message] ?? errors[error.kind] ?? text.classes.errors.unknown
}
