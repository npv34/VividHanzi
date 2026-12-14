/** Plain TypeScript (no Deno APIs) so that vitest can test it. */

export const BAN_DURATION = '876000h' // about 100 years
export const UNBAN_DURATION = 'none'

export type AdminUsersRequest =
  | { ok: true; action: 'ban' | 'unban'; userId: string }
  | { ok: false; status: 400 | 422; error: 'bad_request' | 'cannot_ban_self' }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function parseAdminUsersRequest(body: unknown, callerId: string): AdminUsersRequest {
  const bad = { ok: false, status: 400, error: 'bad_request' } as const
  if (typeof body !== 'object' || body === null) return bad
  const { action, userId } = body as { action?: unknown; userId?: unknown }
  if (action !== 'ban' && action !== 'unban') return bad
  if (typeof userId !== 'string' || !UUID.test(userId)) return bad
  if (userId.toLowerCase() === callerId.toLowerCase()) return { ok: false, status: 422, error: 'cannot_ban_self' }
  return { ok: true, action, userId }
}

/** An admin cannot be banned; demote them first. `targetRole` is profiles.role, read with the service role. */
export const banRefusal = (action: 'ban' | 'unban', targetRole: unknown): { status: 422; error: 'cannot_ban_admin' } | null =>
  action === 'ban' && targetRole === 'admin' ? { status: 422, error: 'cannot_ban_admin' } : null
