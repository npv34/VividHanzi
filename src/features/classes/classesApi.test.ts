import type { SupabaseClient } from '@supabase/supabase-js'
import { describe, expect, it, vi } from 'vitest'
import { joinByCode, myClasses, normalizeCode } from './classesApi.ts'

const clientWith = (result: unknown) => ({ rpc: vi.fn(() => Promise.resolve(result)) }) as unknown as SupabaseClient

describe('classesApi', () => {
  it('maps my_classes rows', async () => {
    const client = clientWith({ data: [{ class_id: 'c1', name: 'A', teacher_name: 'T', status: 'invited', archived: false }], error: null })
    expect(await myClasses(client)).toEqual([{ classId: 'c1', name: 'A', teacherName: 'T', status: 'invited', archived: false, courseIds: [] }])
  })

  it('maps course_ids', async () => {
    const client = clientWith({ data: [{ class_id: 'c1', name: 'A', teacher_name: 'T', status: 'member', archived: true, course_ids: ['k1', 'k2'] }], error: null })
    expect((await myClasses(client))[0]?.courseIds).toEqual(['k1', 'k2'])
  })

  it('maps errors to kinds', async () => {
    await expect(joinByCode(clientWith({ data: null, error: { code: 'PT422', message: 'invalid_code' } }), 'X')).rejects.toMatchObject({ kind: 'invalid_code' })
    await expect(joinByCode(clientWith({ data: null, error: { message: 'class_archived' } }), 'X')).rejects.toMatchObject({ kind: 'class_archived' })
    await expect(joinByCode(clientWith({ data: null, error: { message: 'not_found' } }), 'X')).rejects.toMatchObject({ kind: 'not_found' })
    await expect(joinByCode(clientWith({ data: null, error: { message: 'TypeError: Failed to fetch' } }), 'X')).rejects.toMatchObject({ kind: 'network' })
    await expect(joinByCode(clientWith({ data: null, error: { message: 'boom' } }), 'X')).rejects.toMatchObject({ kind: 'unknown' })
  })

  it('normalizes codes', () => {
    expect(normalizeCode('abcd efgh')).toBe('ABCD-EFGH')
    expect(normalizeCode('abcd-efgh')).toBe('ABCD-EFGH')
    expect(normalizeCode('ab')).toBe('AB')
  })
})
