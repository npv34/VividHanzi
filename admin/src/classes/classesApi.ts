import type { SupabaseClient } from '@supabase/supabase-js'
import { toAdminApiError } from '../lib/apiError.ts'
import { parseCourseContent, type CourseContent } from '../../../src/features/content/course.ts'
import { COURSES_STORAGE_KEY, loadCourseProgress, type CourseProgress } from '../../../src/features/courses/progress.ts'
import { splitCourse } from '../../../src/features/courses/lessonParts.ts'
import { createMemoryStorage } from '../../../src/lib/storage.ts'

export interface TeacherClass {
  id: string
  name: string
  teacherId: string
  teacherEmail: string
  joinCode: string | null
  archivedAt: string | null
  memberCount: number
  pendingCount: number
  createdAt: string
}
export type MemberStatus = 'invited' | 'requested' | 'member'
export interface RosterEntry {
  email: string
  userId: string | null
  displayName: string | null
  status: MemberStatus
  createdAt: string
}
export type InviteResult = 'invited' | 'already_member' | 'already_invited' | 'joined' | 'invalid'

interface ClassRow {
  id: string
  name: string
  teacher_id: string
  teacher_email: string
  join_code: string | null
  archived_at: string | null
  member_count: number
  pending_count: number
  created_at: string
}
interface RosterRow {
  email: string
  user_id: string | null
  display_name: string | null
  status: MemberStatus
  created_at: string
}

async function rpc<T>(client: SupabaseClient, name: string, args: Record<string, unknown>): Promise<T> {
  try {
    const { data, error } = await client.rpc(name, args)
    if (error) throw error
    return data as T
  } catch (error) {
    throw toAdminApiError(error)
  }
}

export async function listClasses(client: SupabaseClient, includeArchived: boolean): Promise<TeacherClass[]> {
  const rows = (await rpc<ClassRow[] | null>(client, 'teacher_classes', { p_include_archived: includeArchived })) ?? []
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    teacherId: r.teacher_id,
    teacherEmail: r.teacher_email,
    joinCode: r.join_code,
    archivedAt: r.archived_at,
    memberCount: r.member_count,
    pendingCount: r.pending_count,
    createdAt: r.created_at,
  }))
}

export const createClass = (client: SupabaseClient, name: string) => rpc<string>(client, 'class_create', { p_name: name })

export async function renameClass(client: SupabaseClient, id: string, name: string): Promise<void> {
  await rpc(client, 'class_rename', { p_class: id, p_name: name })
}

export async function setArchived(client: SupabaseClient, id: string, archived: boolean): Promise<void> {
  await rpc(client, 'class_set_archived', { p_class: id, p_archived: archived })
}

export async function setJoinCode(client: SupabaseClient, id: string, enabled: boolean): Promise<string | null> {
  return (await rpc<string | null>(client, 'class_set_code', { p_class: id, p_enabled: enabled })) ?? null
}

export async function getRoster(client: SupabaseClient, id: string): Promise<RosterEntry[]> {
  const rows = (await rpc<RosterRow[] | null>(client, 'class_roster', { p_class: id })) ?? []
  return rows.map((r) => ({ email: r.email, userId: r.user_id, displayName: r.display_name, status: r.status, createdAt: r.created_at }))
}

export async function inviteEmails(client: SupabaseClient, id: string, emails: string[]): Promise<{ email: string; result: InviteResult }[]> {
  return (await rpc<{ email: string; result: InviteResult }[] | null>(client, 'class_invite', { p_class: id, p_emails: emails })) ?? []
}

export async function decideRequest(client: SupabaseClient, id: string, email: string, approve: boolean): Promise<void> {
  await rpc(client, 'class_decide', { p_class: id, p_email: email, p_approve: approve })
}

export async function removeMember(client: SupabaseClient, id: string, email: string): Promise<void> {
  await rpc(client, 'class_remove', { p_class: id, p_email: email })
}

export function parseEmails(text: string): string[] {
  return [...new Set(text.split(/[\s,;]+/).map((e) => e.trim().toLowerCase()).filter(Boolean))]
}

export interface ClassCourse {
  contentId: string
  slug: string
  title: string
  published: boolean
  addedAt: string
}
export interface PublishedCourseOption {
  contentId: string
  slug: string
  title: string
}

const courseTitle = (title: unknown, slug: string) => {
  const vi = (title as { vi?: unknown } | null)?.vi
  return typeof vi === 'string' && vi.trim() ? vi : slug
}

export async function listClassCourses(client: SupabaseClient, classId: string): Promise<ClassCourse[]> {
  const rows =
    (await rpc<{ content_id: string; slug: string; title: unknown; published: boolean; added_at: string }[] | null>(client, 'class_courses_of', {
      p_class: classId,
    })) ?? []
  return rows.map((r) => ({ contentId: r.content_id, slug: r.slug, title: courseTitle(r.title, r.slug), published: r.published, addedAt: r.added_at }))
}

export async function addClassCourse(client: SupabaseClient, classId: string, contentId: string): Promise<void> {
  await rpc(client, 'class_add_course', { p_class: classId, p_content: contentId })
}

export async function removeClassCourse(client: SupabaseClient, classId: string, contentId: string): Promise<void> {
  await rpc(client, 'class_remove_course', { p_class: classId, p_content: contentId })
}

export async function listPublishedCourses(client: SupabaseClient): Promise<PublishedCourseOption[]> {
  try {
    const { data, error } = await client.from('content_published').select('content_id,slug,title:data->title').eq('kind', 'course')
    if (error) throw error
    return ((data ?? []) as { content_id: string; slug: string; title: unknown }[])
      .map((r) => ({ contentId: r.content_id, slug: r.slug, title: courseTitle(r.title, r.slug) }))
      .sort((a, b) => a.title.localeCompare(b.title, 'vi'))
  } catch (error) {
    throw toAdminApiError(error)
  }
}

export interface MemberProgress {
  userId: string
  email: string
  displayName: string | null
  syncedAt: string | null
  courses: CourseProgress | null
  insightText: string | null
  insightWeek: string | null
}

export async function getClassProgress(client: SupabaseClient, classId: string): Promise<MemberProgress[]> {
  const rows =
    (await rpc<{ user_id: string; email: string; display_name: string | null; synced_at: string | null; courses: unknown; insight_text: string | null; insight_week: string | null }[] | null>(
      client,
      'class_progress',
      { p_class: classId },
    )) ?? []
  return rows.map((r) => ({
    userId: r.user_id,
    email: r.email,
    displayName: r.display_name,
    syncedAt: r.synced_at,
    insightText: r.insight_text ?? null,
    insightWeek: r.insight_week ?? null,
    // Same validation the app applies to its own storage.
    courses:
      r.courses == null ? null : loadCourseProgress(createMemoryStorage({ [COURSES_STORAGE_KEY]: JSON.stringify(r.courses) })),
  }))
}

export async function loadCourseContents(client: SupabaseClient, slugs: string[]): Promise<Map<string, CourseContent>> {
  if (slugs.length === 0) return new Map()
  try {
    const { data, error } = await client.from('content_published').select('slug,data').eq('kind', 'course').in('slug', slugs)
    if (error) throw error
    const out = new Map<string, CourseContent>()
    for (const r of (data ?? []) as { slug: string; data: unknown }[]) {
      const course = parseCourseContent(r.data)
      if (course) out.set(r.slug, splitCourse(course))
    }
    return out
  } catch (error) {
    throw toAdminApiError(error)
  }
}
