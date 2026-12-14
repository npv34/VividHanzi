import { describe, expect, it } from 'vitest'
import { createFakeSupabase } from '../test/fakeSupabase.ts'
import {
  addClassCourse,
  createClass,
  listClassCourses,
  listPublishedCourses,
  removeClassCourse,
  decideRequest,
  getRoster,
  inviteEmails,
  getClassProgress,
  listClasses,
  loadCourseContents,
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

describe('class courses', () => {
  it('listClassCourses maps rows; a missing title falls back to the slug', async () => {
    const fake = createFakeSupabase({
      rpc: {
        class_courses_of: () => ({
          data: [
            { content_id: 'k1', slug: 'k-1', title: { vi: 'Khoá 1' }, published: true, added_at: 'd1' },
            { content_id: 'k2', slug: 'k-2', title: null, published: false, added_at: 'd2' },
          ],
        }),
      },
    })
    expect(await listClassCourses(fake, 'c')).toEqual([
      { contentId: 'k1', slug: 'k-1', title: 'Khoá 1', published: true, addedAt: 'd1' },
      { contentId: 'k2', slug: 'k-2', title: 'k-2', published: false, addedAt: 'd2' },
    ])
    expect(fake.calls).toEqual(call('class_courses_of', { p_class: 'c' }))
  })

  it('addClassCourse and removeClassCourse send p_class and p_content', async () => {
    const ok = () => ({})
    const fake = createFakeSupabase({ rpc: { class_add_course: ok, class_remove_course: ok } })
    await addClassCourse(fake, 'c', 'k1')
    await removeClassCourse(fake, 'c', 'k1')
    expect(fake.calls.map((c) => [c.name, c.args])).toEqual([
      ['class_add_course', { p_class: 'c', p_content: 'k1' }],
      ['class_remove_course', { p_class: 'c', p_content: 'k1' }],
    ])
  })

  it('listPublishedCourses lists published courses by title', async () => {
    const fake = createFakeSupabase({
      tables: {
        content_published: [
          { content_id: 'k2', kind: 'course', slug: 'b', title: { vi: 'Bê' } },
          { content_id: 'g', kind: 'grammar', slug: 'g', title: { vi: 'Ngữ pháp' } },
          { content_id: 'k1', kind: 'course', slug: 'a', title: { vi: 'An' } },
        ],
      },
    })
    expect(await listPublishedCourses(fake)).toEqual([
      { contentId: 'k1', slug: 'a', title: 'An' },
      { contentId: 'k2', slug: 'b', title: 'Bê' },
    ])
  })

  it('maps course_not_published', async () => {
    const fake = createFakeSupabase({ rpc: { class_add_course: () => ({ error: { code: 'PT422', message: 'course_not_published' } }) } })
    await expect(addClassCourse(fake, 'c', 'x')).rejects.toMatchObject({ kind: 'invalid', message: 'course_not_published' })
  })
})

describe('parseEmails', () => {
  it('splits, lowercases and dedupes', () => {
    expect(parseEmails('A@x.vn, b@x.vn\nA@x.vn;c@x.vn')).toEqual(['a@x.vn', 'b@x.vn', 'c@x.vn'])
    expect(parseEmails('  ')).toEqual([])
  })
})

describe('class progress api', () => {
  const progRow = (courses: unknown) => ({ user_id: 'u', email: 'a@x.vn', display_name: null, synced_at: 'd', courses, insight_text: null as string | null, insight_week: null as string | null })

  it('getClassProgress maps rows and validates courses', async () => {
    const k1 = { lessons: { a: { status: 'done', at: 'd', score: 1 }, bad: { status: 'x' } } }
    const fake = createFakeSupabase({
      rpc: { class_progress: () => ({ data: [progRow({ version: 1, courses: { k1 } }), { ...progRow(null), user_id: 'v' }] }) },
    })
    const rows = await getClassProgress(fake, 'c')
    expect(Object.keys(rows[0]!.courses!.k1!.lessons)).toEqual(['a'])
    expect(rows[0]).toMatchObject({ userId: 'u', email: 'a@x.vn', displayName: null, syncedAt: 'd' })
    expect(rows[1]!.courses).toBeNull()
    expect(fake.calls).toEqual(call('class_progress', { p_class: 'c' }))
    expect(rows[0]).toMatchObject({ insightText: null, insightWeek: null })
  })

  it('getClassProgress maps the weekly note', async () => {
    const fake = createFakeSupabase({
      rpc: { class_progress: () => ({ data: [{ ...progRow(null), insight_text: 'Tốt.', insight_week: '2026-12-14' }] }) },
    })
    expect((await getClassProgress(fake, 'c'))[0]).toMatchObject({ insightText: 'Tốt.', insightWeek: '2026-12-14' })
  })

  it('getClassProgress drops a wrong version', async () => {
    const k1 = { lessons: { a: { status: 'done', at: 'd', score: 1 } } }
    const fake = createFakeSupabase({ rpc: { class_progress: () => ({ data: [progRow({ version: 9, courses: { k1 } })] }) } })
    expect((await getClassProgress(fake, 'c'))[0]!.courses).toEqual({})
  })

  it('loadCourseContents keeps only the asked slugs', async () => {
    const data = { title: { vi: 't' }, description: { vi: '' }, level: 1, chapters: [] }
    const fake = createFakeSupabase({
      tables: {
        content_published: [
          { kind: 'course', slug: 'k1', data },
          { kind: 'course', slug: 'k2', data },
        ],
      },
    })
    const map = await loadCourseContents(fake, ['k1'])
    expect([...map.keys()]).toEqual(['k1'])
    expect(map.get('k1')!.chapters).toEqual([])
    expect((await loadCourseContents(fake, [])).size).toBe(0)
  })
})
