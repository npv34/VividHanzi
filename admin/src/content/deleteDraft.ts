import type { AdminAuthState } from '../auth/adminAuthContext.ts'

/** Never published: nothing live and no revision kept from an earlier publish. */
export const isNeverPublished = (result: { published: unknown | null; revisions: unknown[] }) => result.published === null && result.revisions.length === 0

/** Only the author or an admin may delete, and only a never-published draft. */
export const canDeleteDraft = (neverPublished: boolean, auth: AdminAuthState, authorId: string | null) =>
  neverPublished && auth.status === 'ready' && (auth.role === 'admin' || authorId === auth.userId)

/** Only the author or an admin may save or submit a draft (save_content / submit_content refuse others). */
export const canEditDraft = (auth: AdminAuthState, authorId: string | null) =>
  auth.status === 'ready' && (auth.role === 'admin' || authorId === auth.userId)
