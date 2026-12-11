import type { SupabaseClient } from '@supabase/supabase-js'

export type MyClassStatus = 'invited' | 'requested' | 'member'
export interface MyClass {
  classId: string
  name: string
  teacherName: string
  status: MyClassStatus
  archived: boolean
  /** Courses given to the class; empty unless the learner is a member. */
  courseIds: string[]
}

export type ClassesErrorKind = 'invalid_code' | 'email_unconfirmed' | 'own_class' | 'class_archived' | 'not_found' | 'network' | 'unknown'

export class ClassesError extends Error {
  readonly kind: ClassesErrorKind
  constructor(kind: ClassesErrorKind) {
    super(kind)
    this.kind = kind
  }
}

function fail(error: { message: string }): never {
  const known: ClassesErrorKind[] = ['invalid_code', 'email_unconfirmed', 'own_class', 'class_archived', 'not_found']
  const kind = known.find((k) => k === error.message)
  throw new ClassesError(kind ?? (/fetch|network/i.test(error.message) ? 'network' : 'unknown'))
}

/** The signed-in user's classes (any status). */
export async function myClasses(client: SupabaseClient): Promise<MyClass[]> {
  const { data, error } = await client.rpc('my_classes')
  if (error) fail(error)
  return ((data ?? []) as { class_id: string; name: string; teacher_name: string; status: MyClassStatus; archived: boolean; course_ids?: string[] | null }[]).map((row) => ({
    classId: row.class_id,
    name: row.name,
    teacherName: row.teacher_name,
    status: row.status,
    archived: row.archived,
    courseIds: row.course_ids ?? [],
  }))
}

export async function joinByCode(client: SupabaseClient, code: string): Promise<'requested' | 'member' | 'already'> {
  const { data, error } = await client.rpc('class_join_by_code', { p_code: code })
  if (error) fail(error)
  return data as 'requested' | 'member' | 'already'
}

export async function acceptInvite(client: SupabaseClient, classId: string): Promise<void> {
  const { error } = await client.rpc('class_accept_invite', { p_class: classId })
  if (error) fail(error)
}

/** Leave, decline an invite or cancel a request: the same call. */
export async function leaveClass(client: SupabaseClient, classId: string): Promise<void> {
  const { error } = await client.rpc('class_leave', { p_class: classId })
  if (error) fail(error)
}

/** Uppercase, no spaces, with the dash after 4 characters added if missing. */
export function normalizeCode(input: string): string {
  const code = input.replace(/\s+/g, '').toUpperCase()
  return code.length > 4 && !code.includes('-') ? `${code.slice(0, 4)}-${code.slice(4)}` : code
}
