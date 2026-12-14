# Classes Part 3: Teacher Progress Table Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** In the admin class page, a teacher sees for each member, per class course: lessons done/total, the date of the newest finished lesson (⚠ at 7+ days), and the last sync time.

**Architecture:**
- **Server:** a `security definer` RPC `class_progress(p_class)` returns each member's synced course progress, cut down to the class's course slugs.
- **Admin, pure module:** `admin/src/classes/classProgress.ts` turns the RPC rows and the published course data into table rows. It counts lessons with the app's own `courseProgress` and `withLegacyParts`.
- **Admin, UI:** a `ClassProgress` component renders those rows as a section of `ClassDetailPage`.

**Tech Stack:** Supabase Postgres (RLS, pgTAP), React 19, TypeScript, Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-14-classes-3-progress-design.md`

## Global Constraints

- **Read-only.** No change to `user_data`, its policies, the learner app, or sync.
- **The RPC returns only:**
  - members with `status = 'member'`;
  - from `data`, only `hanzivocab.courses` → `{ version, courses: { <slug of a class course>: state } }`.
- **Errors:** `42501` forbidden (through `class_guard(p_class, false)`), `PT422` not_found. Archived classes are readable.
- **Last new lesson** is the max of `lessons[*].at` over the class courses only. `current.updatedAt` is ignored.
- **⚠ threshold:** `STALE_DAYS = 7`. Dates in the future count as "now": they show "vừa xong" and never raise ⚠.
- **Sort order:**
  1. "not started" rows (no lesson done in any class course), and among those, never-synced first;
  2. then by last new lesson, oldest first;
  3. ties by email.
- **Admin texts are Vietnamese,** added to `text.classes` in `admin/src/text.ts`:
  - `progress`: 'Tiến độ'
  - `progressNote`: 'Số liệu theo lần đồng bộ gần nhất của học viên.'
  - `progressNoCourses`: 'Lớp chưa có khoá nên chưa có tiến độ.'
  - `progressNoMembers`: 'Chưa có học viên.'
  - `progressLoadError`: 'Không tải được tiến độ.'
  - `progressStudent`: 'Học viên'
  - `progressLastLesson`: 'Bài mới gần nhất'
  - `progressSynced`: 'Đồng bộ lúc'
  - `progressNotStarted`: 'chưa học'
  - `progressNeverSynced`: 'chưa đồng bộ'
  - `progressUnpublished`: 'khoá chưa xuất bản'
  - `progressLessons(done, total)` → `` `${done}/${total} bài` ``
  - `progressCourseHeader(title, total)` → `` `${title} (${total} bài)` ``
  - `progressStale`: 'Đã lâu chưa học bài mới'
  - `ago(days)` → `days <= 0 ? 'hôm nay' : days === 1 ? 'hôm qua' : `${days} ngày trước``
  - `justNow`: 'vừa xong'
- **Prettier:** do not run `prettier --write`. Match the surrounding style by hand.

## Review Focus

1. **A member who studied a course that is not in the class.** Their other course must not leak and must not count. Pinned in Task 1 (pgTAP) and Task 2 (`buildProgressRows`).
2. **Progress saved before lessons were split** (old `<id>~1` part ids). It must still count as done, as on the learner's Courses page. Pinned in Task 2 with a `withLegacyParts` case.
3. **Two class courses with the same title.** Each header must be unique, because `DataTable` keys by header. Pinned in Task 3.
4. **A device clock ahead.** A future `at` shows "vừa xong", is not stale, and sorts as newest. Pinned in Task 2.
5. **A course unpublished after it was attached.** Its cell shows "khoá chưa xuất bản". Its lessons still feed "last new lesson", and the rest of the table still works. Pinned in Task 2 and Task 3.

---

### Task 1: `class_progress` RPC

**Files:**
- Create: `supabase/migrations/20261217000001_class_progress.sql`
- Test: `supabase/tests/class_progress.test.sql`

**Interfaces:**
- Produces: `public.class_progress(p_class uuid) returns table (user_id uuid, email text, display_name text, synced_at timestamptz, courses jsonb)`
  - One row per `class_members` row with `status = 'member'`.
  - `synced_at = user_data.updated_at`.
  - `courses` is null when the user has no `user_data` row. Otherwise it is `jsonb_build_object('version', data->'hanzivocab.courses'->'version', 'courses', <filtered object, '{}' when empty>)`.
  - Order by email.

- [ ] **Step 1: Write the pgTAP test.**
  - Follow `supabase/tests/class_courses.test.sql` for setup. Use `tests.create_user`, `tests.authenticate_as`, `class_create`, join by code, `class_decide`, `class_invite`, and insert published courses `k1` and `k2`.
  - Attach only `k1`.
  - Give member U a `user_data` row with `hanzivocab.courses.courses` holding `k1` and `k2`, and also `hanzivocab.progress`.
  - Member X has no `user_data` row. W is requested, V is invited.
  - Assertions:
    - T (teacher) sees exactly 2 rows: u@x.vn and x@x.vn.
    - U's `courses->'courses'` has key `k1` and not `k2`, and `courses ? 'hanzivocab.progress'` is false. Check that the only top-level keys are `version` and `courses`.
    - U's `courses->'version'` is `1`.
    - X's `synced_at` and `courses` are null.
    - With no course attached (a second class), U's row has `courses->'courses' = '{}'`.
    - T2 (another teacher) throws `42501`. U (member) throws `42501`.
    - Admin AD sees the rows.
    - An archived class still works.
    - After `update public.profiles set role = 'user'` for T, T throws `42501`.
    - Unknown class id: admin gets `PT422 not_found`.

- [ ] **Step 2: Run it and see it fail.**
  Run `npm run db:reset && npm run db:test`.
  Expected: `class_progress.test.sql` fails with "function public.class_progress(uuid) does not exist".

- [ ] **Step 3: Write the migration.**
  - Write `language plpgsql stable security definer set search_path = ''`, starting with `perform public.class_guard(p_class, false);`.
  - Filter the slugs by joining `public.class_courses cc` with `public.content c on c.id = cc.content_id` for `cc.class_id = p_class`.
  - Add a header comment in Vietnamese, as in the class migrations.
  - End with `revoke execute … from public, anon; grant execute … to authenticated;`.

- [ ] **Step 4: Run it and see it pass.**
  Run `npm run db:reset && npm run db:test`. Expected: all files pass.

- [ ] **Step 5: Commit.**
  `git add supabase/migrations/20261217000001_class_progress.sql supabase/tests/class_progress.test.sql`, then `git commit -m "Progress: class_progress RPC returns members' class-course progress only"`.

### Task 2: Progress rows (API and pure logic)

**Files:**
- Modify: `admin/src/classes/classesApi.ts` (add 2 functions)
- Create: `admin/src/classes/classProgress.ts`
- Test: `admin/src/classes/classesApi.test.ts`, `admin/src/classes/classProgress.test.ts`

**Interfaces:**
- Consumes: the RPC from Task 1, and `ClassCourse` (`contentId, slug, title, published, addedAt`) from `classesApi.ts`.
- Produces (`classesApi.ts`):
  - `interface MemberProgress { userId: string; email: string; displayName: string | null; syncedAt: string | null; courses: CourseProgress | null }`
  - `getClassProgress(client, classId): Promise<MemberProgress[]>`
    - Reads `courses` with `loadCourseProgress(storage)`, where `storage = createMemoryStorage()` holds `{ [COURSES_STORAGE_KEY]: JSON.stringify(row.courses) }`.
    - A null `courses` stays null.
  - `loadCourseContents(client, slugs: string[]): Promise<Map<string, CourseContent>>`
    - Selects `slug,data` from `content_published` where `kind = 'course'`.
    - Keeps only the given slugs.
    - Each one is `splitCourse(parseCourseContent(data))`. A parse to `null` is skipped.
    - Errors go through `toAdminApiError`.
- Produces (`classProgress.ts`):
  - `export const STALE_DAYS = 7`
  - `type CourseCell = { slug: string; done: number; total: number } | { slug: string; unpublished: true }`
  - `interface ProgressRow { userId: string; email: string; displayName: string | null; syncedAt: string | null; lastLessonAt: string | null; notStarted: boolean; stale: boolean; cells: CourseCell[] }`
  - `buildProgressRows(members: MemberProgress[], courses: ClassCourse[], contents: Map<string, CourseContent>, now: Date): ProgressRow[]`
    - `cells` follow the order of `courses`.
    - A course counts as published when `published` is true and `contents` has its slug.
    - `lastLessonAt` is the max `at` over the raw `lessons` of every class course. No `withLegacyParts` is needed here, because legacy ids carry their own `at`. A future value is clamped to `now.toISOString()`.
    - `notStarted` means `lastLessonAt === null`.
    - `stale` means `!notStarted && daysBetween(lastLessonAt, now) >= STALE_DAYS`.
    - Sort as in Global Constraints.
  - `daysBetween(iso: string, now: Date): number`: whole calendar days in local time, never negative.

- [ ] **Step 1: Write the failing tests.**
  - `classesApi.test.ts`:
    - `getClassProgress maps rows and validates courses`. The fake RPC `class_progress` returns one row with `courses: { version: 1, courses: { k1: { lessons: { 'a': { status: 'done', at: 'd', score: 1 }, 'bad': { status: 'x' } } } } }` and one row with `courses: null`. Expect `courses.k1.lessons` to have only `a`, the second row's `courses` to be `null`, and the calls to equal `call('class_progress', { p_class: 'c' })`.
    - `getClassProgress drops a wrong version`. `courses: { version: 9, courses: {...} }` gives `{}`.
    - `loadCourseContents keeps only the asked slugs`, using `tables.content_published` with two course rows and a minimal valid course `data` (copy a fixture from `src/features/courses/*.test.ts`).
  - `classProgress.test.ts`, with a small course fixture of 2 lessons and `now = new Date('2026-12-14T12:00:00')`:
    - counts done/total like `courseProgress`;
    - counts legacy `<id>~1` progress as done;
    - ignores a non-class course in `members[].courses`, both for cells and for `lastLessonAt`;
    - an unpublished course gives `{ unpublished: true }`, and its `at` still sets `lastLessonAt`;
    - `stale` is true at exactly 7 days and false at 6;
    - a future `at` gives `lastLessonAt === now.toISOString()` and `stale === false`;
    - `current.updatedAt` alone leaves `notStarted === true`;
    - sort: never-synced, then synced but not started, then oldest, then newest. Ties sort by email.

- [ ] **Step 2: Run the tests and see them fail.**
  Run `npx vitest run admin/src/classes/classesApi.test.ts admin/src/classes/classProgress.test.ts`.
  Expected: FAIL, the imports are not found.

- [ ] **Step 3: Implement both modules.**
  - Import app code by relative path, as `admin/src/users/userData.ts` does:
    - `src/features/courses/progress.ts`
    - `src/features/courses/coursePath.ts`
    - `src/features/courses/path.ts`
    - `src/features/courses/lessonParts.ts`
    - `src/features/content/course.ts`
    - `src/lib/storage.ts`
  - Count with `courseProgress(course, withLegacyParts(course, state))`.

- [ ] **Step 4: Run the tests and see them pass.**
  Same command. Expected: PASS.

- [ ] **Step 5: Commit.**
  `git commit -m "Progress: load class progress and build table rows with the app's lesson count"`.

### Task 3: Progress section in the class page

**Files:**
- Create: `admin/src/classes/ClassProgress.tsx`
- Modify: `admin/src/classes/ClassDetailPage.tsx` (render after `{coursesSection}`, around line 245), `admin/src/text.ts` (texts above)
- Test: `admin/src/classes/ClassProgress.test.tsx`, plus one case in `ClassDetailPage.test.tsx`

**Interfaces:**
- Consumes: `getClassProgress`, `loadCourseContents`, `buildProgressRows`, `ProgressRow` and `CourseCell` from Task 2. `DataTable` (`labelledBy, headers, rows`) and `ProgressBar` (`value, max, label`) from `src/components/ui/`.
- Produces: `ClassProgress({ client, classId, courses }: { client: SupabaseClient; classId: string; courses: ClassCourse[] })`
  - Loads data itself and re-loads when `classId` or `courses` changes.
  - `now` is taken at render.

- [ ] **Step 1: Write the failing tests** (`ClassProgress.test.tsx`, with `createFakeSupabase`).
  - **Headings:** `<h2 id=…>` reads `text.classes.progress`, followed by `progressNote`.
  - **Columns:** Học viên, one per course `progressCourseHeader(title, total)`, Bài mới gần nhất, Đồng bộ lúc. With two courses titled the same, the headers are different (append ` · ${slug}`).
  - **Course cell:** a `ProgressBar` plus the text `4/24 bài`. A not-started cell shows `chưa học`. An unpublished cell shows `khoá chưa xuất bản`.
  - **Last lesson cell:**
    - `ago(days)` text inside `<time dateTime=… title={toLocaleString('vi-VN')}>`;
    - a stale row shows `⚠` with `aria-label`/`title` = `progressStale`;
    - a future date shows `vừa xong`.
  - **Synced cell:** `ago(days)` and the time, or `chưa đồng bộ`.
  - **Order:** rows follow `buildProgressRows`.
  - **Special states:**
    - `courses = []` shows `progressNoCourses` and makes no RPC call;
    - zero members shows `progressNoMembers`;
    - an RPC error shows `progressLoadError` inside the section, not as a page failure.
  - **Page:** in `ClassDetailPage.test.tsx`, the page shows the "Tiến độ" heading after "Khoá học".

- [ ] **Step 2: Run the tests and see them fail.**
  Run `npx vitest run admin/src/classes`. Expected: FAIL.

- [ ] **Step 3: Implement.**
  - Add the texts.
  - Add `ClassProgress.tsx`, using a `cancelled` flag in the effect as `ClassDetailPage` does.
  - Render `<ClassProgress client={client} classId={classId} courses={courses} />` after `{coursesSection}`. Show it also for archived classes.

- [ ] **Step 4: Run the full check.**
  Run `npm run check`. Expected: typecheck OK, lint 0 warnings, all tests pass.

- [ ] **Step 5: Look at it in the browser.**
  - Run `npm run db:reset` and the admin dev server, following `docs/ADMIN.md`.
  - As a teacher, open a class with one course and two members, one of whom has synced data.
  - Check the table at 375px and at desktop width. On a phone the table scrolls sideways, like the other admin tables.

- [ ] **Step 6: Commit.**
  `git commit -m "Admin: class progress section — lessons done, last new lesson with 7-day warning, last sync"`.

- [ ] **Step 7: Update the docs.**
  - Add one paragraph on the progress table to `docs/ADMIN.md`, next to Classes.
  - Write the 2026-12-14 journal entry in `docs/journal/`, in the same style as 2026-12-13.
  - Commit.
