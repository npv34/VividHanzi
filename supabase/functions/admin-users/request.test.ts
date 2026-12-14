import { describe, expect, it } from 'vitest'
import { BAN_DURATION, banRefusal, parseAdminUsersRequest } from './request.ts'

const target = '2b1f0c9e-7a53-4f1e-9d57-0a7e5a1c9b11'
const caller = '9c2d4e6f-1a3b-4c5d-8e7f-0123456789ab'

describe('parseAdminUsersRequest', () => {
  it('accepts a ban and an unban of another user', () => {
    expect(parseAdminUsersRequest({ action: 'ban', userId: target }, caller)).toEqual({ ok: true, action: 'ban', userId: target })
    expect(parseAdminUsersRequest({ action: 'unban', userId: target }, caller)).toEqual({ ok: true, action: 'unban', userId: target })
  })

  it('rejects unknown actions, bad ids and non-object bodies', () => {
    const bad = { ok: false, status: 400, error: 'bad_request' }
    expect(parseAdminUsersRequest({ action: 'delete', userId: target }, caller)).toEqual(bad)
    expect(parseAdminUsersRequest({ action: 'ban', userId: 'x' }, caller)).toEqual(bad)
    expect(parseAdminUsersRequest({ action: 'ban' }, caller)).toEqual(bad)
    expect(parseAdminUsersRequest(null, caller)).toEqual(bad)
    expect(parseAdminUsersRequest('ban', caller)).toEqual(bad)
  })

  it('refuses to ban or unban the caller', () => {
    expect(parseAdminUsersRequest({ action: 'ban', userId: caller }, caller)).toEqual({
      ok: false,
      status: 422,
      error: 'cannot_ban_self',
    })
  })

  it('exposes the ban duration', () => {
    expect(BAN_DURATION).toBe('876000h')
  })
})

describe('banRefusal', () => {
  it('refuses banning an admin, allows everything else', () => {
    expect(banRefusal('ban', 'admin')).toEqual({ status: 422, error: 'cannot_ban_admin' })
    expect(banRefusal('ban', 'teacher')).toBeNull()
    expect(banRefusal('ban', 'user')).toBeNull()
    expect(banRefusal('ban', undefined)).toBeNull()
    expect(banRefusal('unban', 'admin')).toBeNull()
  })
})
