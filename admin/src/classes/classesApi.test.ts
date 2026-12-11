import { describe, expect, it } from 'vitest'
import { createFakeSupabase } from '../test/fakeSupabase.ts'
import {
  createClass,
  decideRequest,
  getRoster,
  inviteEmails,
  listClasses,
  parseEmails,
  removeMember,
  renameClass,
  setArchived,
  setJoinCode,
} from './classesApi.ts'

const call = (name: string, args: unknown) => [{ type: 'rpc', name, args }]

describe('classesApi', () => {
  it('listClasses maps rows to camelCase', async () => {
    const fake = createFakeSupabase({
      rpc: {
        teacher_classes: () => ({
          data: [
            { id: 'c', name: 'N', teacher_id: 't', teacher_email: 't@x.vn', join_code: null, archived_at: null, member_count: 2, pending_count: 1, created_at: 'd' },
          ],
        }),
      },
    })
    expect(await listClasses(fake, true)).toEqual([
      { id: 'c', name: 'N', teacherId: 't', teacherEmail: 't@x.vn', joinCode: null, archivedAt: null, memberCount: 2, pendingCount: 1, createdAt: 'd' },
    ])
    expect(fake.calls).toEqual(call('teacher_classes', { p_include_archived: true }))
  })

  it('createClass returns the id', async () => {
    const fake = createFakeSupabase({ rpc: { class_create: () => ({ data: 'id1' }) } })
    expect(await createClass(fake, 'A')).toBe('id1')
    expect(fake.calls).toEqual(call('class_create', { p_name: 'A' }))
  })

  it('renameClass, setArchived, decideRequest, removeMember send p_* args', async () => {
    const ok = () => ({})
    const fake = createFakeSupabase({ rpc: { class_rename: ok, class_set_archived: ok, class_decide: ok, class_remove: ok } })
    await renameClass(fake, 'c', 'B')
    await setArchived(fake, 'c', true)
    await decideRequest(fake, 'c', 'a@x.vn', false)
    await removeMember(fake, 'c', 'a@x.vn')
    expect(fake.calls.map((c) => [c.name, c.args])).toEqual([
      ['class_rename', { p_class: 'c', p_name: 'B' }],
      ['class_set_archived', { p_class: 'c', p_archived: true }],
      ['class_decide', { p_class: 'c', p_email: 'a@x.vn', p_approve: false }],
      ['class_remove', { p_class: 'c', p_email: 'a@x.vn' }],
    ])
  })

  it('setJoinCode returns the code or null', async () => {
    const fake = createFakeSupabase({ rpc: { class_set_code: () => ({ data: 'ABC' }) } })
    expect(await setJoinCode(fake, 'c', true)).toBe('ABC')
    expect(fake.calls).toEqual(call('class_set_code', { p_class: 'c', p_enabled: true }))
    const off = createFakeSupabase({ rpc: { class_set_code: () => ({ data: null }) } })
    expect(await setJoinCode(off, 'c', false)).toBeNull()
  })

  it('getRoster maps rows', async () => {
    const fake = createFakeSupabase({
      rpc: { class_roster: () => ({ data: [{ email: 'a@x.vn', user_id: null, display_name: null, status: 'invited', created_at: 'd' }] }) },
    })
    expect(await getRoster(fake, 'c')).toEqual([{ email: 'a@x.vn', userId: null, displayName: null, status: 'invited', createdAt: 'd' }])
    expect(fake.calls).toEqual(call('class_roster', { p_class: 'c' }))
  })

  it('inviteEmails returns results', async () => {
    const fake = createFakeSupabase({ rpc: { class_invite: () => ({ data: [{ email: 'a@x.vn', result: 'invited' }] }) } })
    expect(await inviteEmails(fake, 'c', ['a@x.vn'])).toEqual([{ email: 'a@x.vn', result: 'invited' }])
    expect(fake.calls).toEqual(call('class_invite', { p_class: 'c', p_emails: ['a@x.vn'] }))
  })

  it('maps errors and keeps the message', async () => {
    const fake = createFakeSupabase({ rpc: { teacher_classes: () => ({ error: { code: '42501', message: 'forbidden' } }), class_invite: () => ({ error: { code: 'PT422', message: 'too_many' } }) } })
    await expect(listClasses(fake, false)).rejects.toMatchObject({ kind: 'forbidden' })
    await expect(inviteEmails(fake, 'c', [])).rejects.toMatchObject({ kind: 'invalid', message: 'too_many' })
  })
})

describe('parseEmails', () => {
  it('splits, lowercases and dedupes', () => {
    expect(parseEmails('A@x.vn, b@x.vn\nA@x.vn;c@x.vn')).toEqual(['a@x.vn', 'b@x.vn', 'c@x.vn'])
    expect(parseEmails('  ')).toEqual([])
  })
})
