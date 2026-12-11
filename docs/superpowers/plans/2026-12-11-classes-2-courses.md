# Lớp học phần 2: Khoá của lớp — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Giáo viên gắn khoá đã xuất bản vào lớp. Học viên đã vào lớp thấy "Khoá của lớp bạn" ở đầu trang Khoá học, và được gợi ý khoá đó ở thẻ Học tiếp khi chưa học khoá nào.

**Architecture:**
- **Cơ sở dữ liệu:** một migration thêm bảng `class_courses`, 3 RPC cho giáo viên, và thêm cột `course_ids` vào `my_classes()`. Theo khuôn của `20261214000001_classes.sql`, có test pgTAP.
- **Admin:** thêm hàm vào `admin/src/classes/classesApi.ts` và khối "Khoá của lớp" trong `ClassDetailPage`.
- **App người học:** `MyClass` có thêm `courseIds`. Hook mới `useClassCourses()` ghép lớp với `usePublishedCourses()`, dùng ở `CoursesPage` và `ContinueCard`.

**Tech Stack:** Postgres (Supabase) + pgTAP, React 19, TypeScript, Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-11-classes-2-courses-design.md`. Phần 1, để biết các hàm có sẵn: `docs/superpowers/specs/2026-12-11-classes-1-enrolment-design.md`.

## Global Constraints

- Không thêm thư viện.
- **RPC:**
  - Dùng `security definer` và `set search_path = ''`.
  - Thu quyền `execute` khỏi `public, anon`, chỉ cấp cho `authenticated`.
  - Lỗi quyền: `raise exception 'forbidden' using errcode = '42501'`. Lỗi dữ liệu dùng errcode `PT422`.
- **Kiểm tra quyền giáo viên:** dùng `public.class_guard(p_class, true)` có sẵn. Lớp đã lưu trữ thì báo `class_archived`.
- **Khoá vẫn công khai:** không đổi RLS của `content_published`, không đổi `publishedSource.ts`.
- **Lớp đã lưu trữ:** học viên vẫn thấy khoá của lớp. Chủ dự án đã chốt.
- **Chuỗi giao diện:** app người học dùng `src/i18n/vi.ts` và `en.ts`. Admin dùng `admin/src/text.ts`, khối `classes`.
- **Trước mỗi commit:** `npm run check` phải qua. Task 1 thêm `npm run db:test`, cần Docker và `npm run db:start`.
- **Không** chạy `supabase db push` trong các task. Controller làm việc đó sau, khi chủ dự án đồng ý.

## Review Focus

- **Khoá bị ngừng xuất bản sau khi đã gắn:** admin vẫn hiện khoá đó với nhãn "Đã ngừng xuất bản" và gỡ được. App người học bỏ qua khoá đó, không hiện thẻ hỏng. Test ở Task 2 và Task 3.
- **Một khoá thuộc hai lớp:** trang Khoá học chỉ hiện một thẻ, dòng "Lớp:" ghi cả hai tên. Test ở Task 3.
- **Tải lớp lỗi, chưa đăng nhập, hoặc offline:** trang Khoá học như hôm nay, không có khối lớp và không có lỗi. Test ở Task 3.
- **Học viên đã học dở khoá khác:** thẻ Học tiếp vẫn chỉ khoá đang học, không đổi sang khoá của lớp. Test ở Task 3.
- **Bấm "Thêm" hai lần nhanh:** chỉ một lần gọi API. Nếu vẫn tới máy chủ hai lần thì RPC không báo lỗi khi khoá đã gắn rồi. Test ở Task 1 và Task 2.

---

### Task 1: Migration, RPC và test pgTAP

**Files:**
- Create: `supabase/migrations/20261215000001_class_courses.sql`
- Create: `supabase/tests/class_courses.test.sql`, theo khuôn của `classes.test.sql`, dùng `tests.create_user` và `tests.authenticate_as` có sẵn trong `seed.sql`.

**Interfaces (Produces):**

| RPC | Ai gọi | Trả về / lỗi |
|---|---|---|
| `class_add_course(p_class uuid, p_content uuid) returns void` | `class_guard(p_class, true)` | Nội dung không phải `course` hoặc không có trong `content_published` thì lỗi `course_not_published` (PT422). Đã gắn rồi thì không làm gì (`on conflict do nothing`). Ghi `added_by = auth.uid()`. |
| `class_remove_course(p_class uuid, p_content uuid) returns void` | `class_guard(p_class, true)` | Dòng không có thì không làm gì. |
| `class_courses_of(p_class uuid) returns table (content_id uuid, slug text, title jsonb, published boolean, added_at timestamptz)` | `class_guard(p_class, false)`, nên lớp đã lưu trữ vẫn xem được | `slug` lấy từ `content`; `title` lấy từ `content_published.data->'title'` (null khi đã ngừng xuất bản), nếu null thì lấy `content.draft->'title'`. `published` = có dòng trong `content_published`. Sắp theo `added_at`. |
| `my_classes() returns table (class_id uuid, name text, teacher_name text, status text, archived boolean, course_ids uuid[])` | như phần 1 | `course_ids` là mảng `content_id` theo `added_at`, chỉ có khi `status = 'member'`; các trạng thái khác thì `'{}'`. Lớp đã lưu trữ vẫn trả khoá. |

- **Bảng** `class_courses`: đúng như mục "Dữ liệu" của spec.
  - Bật RLS. Policy select: `using (public.can_manage_class(class_id))`.
  - `revoke all ... from anon`, và `revoke insert, update, delete, truncate ... from authenticated`.
- **`my_classes()`:** đổi kiểu trả về, nên phải `drop function public.my_classes();` rồi tạo lại. Sau đó cấp lại quyền `execute` cho `authenticated` và thu khỏi `public, anon`, như phần 1.

- [ ] **Step 1: Viết test pgTAP hỏng.** Tạo nội dung course đã xuất bản bằng cách insert thẳng vào `public.content` và `public.content_published` trước khi `authenticate_as`, như `course_content.test.sql`. Tạo thêm một course chưa xuất bản và một `grammar` đã xuất bản. Tối thiểu các khẳng định sau:
  - T tạo lớp, `class_add_course` khoá đã xuất bản thì `lives_ok`. Gọi lần hai cũng `lives_ok`, và vẫn chỉ có 1 dòng.
  - Gắn course chưa xuất bản thì `throws_ok ... 'PT422', 'course_not_published'`. Gắn `grammar` cũng vậy.
  - T2 gọi `class_add_course`, `class_remove_course`, `class_courses_of` trên lớp của T thì đều `throws_ok ... '42501'`.
  - Admin gắn được vào lớp của T.
  - `class_courses_of` trả 1 dòng với `published = true`. Xoá dòng `content_published` (đóng vai unpublish) thì vẫn trả dòng đó, nhưng `published = false`.
  - Học viên U ở trạng thái `member`: `my_classes()` trả `course_ids` chứa khoá. W ở `requested` và V ở `invited` nhận `'{}'`.
  - Lưu trữ lớp: `my_classes()` của U vẫn có khoá. `class_add_course` và `class_remove_course` thì lỗi `class_archived`. `class_courses_of` vẫn chạy.
  - U `select * from public.class_courses` ra 0 dòng. U `insert into public.class_courses` thì `throws_ok ... '42501'`.
  - `class_remove_course` xong thì `my_classes()` của U có `course_ids = '{}'`.
- [ ] **Step 2: Chạy và thấy hỏng.** Chạy `npm run db:start` (nếu chưa bật), rồi `npm run db:test`. Expected: `class_courses.test.sql` FAIL vì chưa có hàm.
- [ ] **Step 3: Viết migration.**
- [ ] **Step 4: Chạy lại.** Chạy `npm run db:reset && npm run db:test`. Expected: mọi test PASS, kể cả `classes.test.sql`. Rồi chạy `npm run check`.
- [ ] **Step 5: Commit** `Classes: class courses table and RPCs; my_classes returns the courses of member classes`

### Task 2: Khối "Khoá của lớp" trong admin

**Files:**
- Modify: `admin/src/classes/classesApi.ts`, `admin/src/classes/classesApi.test.ts`
- Modify: `admin/src/classes/ClassDetailPage.tsx`, `admin/src/classes/ClassDetailPage.test.tsx`
- Modify: `admin/src/text.ts` (khối `classes`)

**Interfaces (Produces):**
```ts
export interface ClassCourse { contentId: string; slug: string; title: string; published: boolean; addedAt: string }
export interface PublishedCourseOption { contentId: string; slug: string; title: string }
listClassCourses(client, classId: string): Promise<ClassCourse[]>   // rpc class_courses_of
addClassCourse(client, classId: string, contentId: string): Promise<void>     // rpc class_add_course
removeClassCourse(client, classId: string, contentId: string): Promise<void>  // rpc class_remove_course
listPublishedCourses(client): Promise<PublishedCourseOption[]>
```
- `title`: lấy `vi` của `LocalizedText`, nếu trống thì lấy `slug`.
- `listPublishedCourses` đọc `content_published` với `select('content_id,slug,data->title').eq('kind','course')`, rồi sắp theo `title`.
- Lỗi đi qua `toAdminApiError` như các hàm khác trong file.

**Giao diện:**
- Khối "Khoá của lớp" đặt dưới khối "Mã lớp".
- Mỗi khoá là một dòng gồm tên, nhãn `courseUnpublished` khi `published = false`, và nút "Gỡ".
- Ô `<select>` liệt kê `listPublishedCourses()` trừ các khoá đã gắn, kèm nút "Thêm".
- Lớp đã lưu trữ: không có nút Gỡ, không có ô Thêm.
- Dùng `busyRef` có sẵn để chống bấm hai lần. Thành công thì toast; lỗi thì `classErrorText`.
- **Chuỗi** (`text.classes`): `courses: 'Khoá của lớp'`, `coursesEmpty: 'Lớp chưa có khoá nào.'`, `courseAdd: 'Thêm'`, `coursePick: 'Chọn khoá để thêm'`, `courseRemove: 'Gỡ'`, `courseUnpublished: 'Đã ngừng xuất bản'`, `courseAdded: 'Đã thêm khoá vào lớp.'`, `courseRemoved: 'Đã gỡ khoá khỏi lớp.'`, và `errors.course_not_published: 'Khoá này chưa xuất bản.'`.

- [ ] **Step 1: Viết test hỏng.**
  - API (client giả như các test sẵn có): mỗi hàm gọi đúng tên RPC với `p_class` và `p_content`. `listClassCourses` đổi `{content_id, slug, title: {vi:'Khoá 1'}, published, added_at}` thành `{contentId, slug, title: 'Khoá 1', published, addedAt}`. `title` null thì ra `slug`.
  - Trang (mock `classesApi`):
    - Hiện khoá đã gắn. Khoá có `published: false` có nhãn "Đã ngừng xuất bản".
    - Ô chọn không có khoá đã gắn. Chọn khoá rồi bấm "Thêm" thì gọi `addClassCourse(id, contentId)` đúng một lần, kể cả khi bấm hai lần liền. Sau đó danh sách tải lại.
    - "Gỡ" gọi `removeClassCourse`.
    - Lớp đã lưu trữ thì không có nút "Thêm" và "Gỡ".
- [ ] **Step 2: Chạy và thấy hỏng.** Chạy `npx vitest run admin/src/classes`. Expected: FAIL.
- [ ] **Step 3: Viết code.**
- [ ] **Step 4: Chạy lại** `npx vitest run admin/src/classes`. Expected: PASS. Rồi chạy `npm run check`.
- [ ] **Step 5: Commit** `Admin classes: attach and remove published courses`

### Task 3: Khoá của lớp trong app người học

**Files:**
- Modify: `src/features/classes/classesApi.ts` (+ test). `MyClass` có thêm `courseIds: string[]`, lấy từ `course_ids ?? []`.
- Create: `src/features/classes/useClassCourses.ts` (+ test)
- Modify: `src/features/courses/usePublishedCourses.ts`: mỗi mục có thêm `contentId: string`.
- Modify: `src/pages/courses/CoursesPage.tsx`, `src/features/courses/components/ContinueCard.tsx`, cùng test của hai file (`src/pages/courses/CoursePages.test.tsx`, `ContinueCard.test.tsx`).
- Modify: `src/i18n/vi.ts`, `src/i18n/en.ts`.

**Interfaces:**
- Consumes: `my_classes()` có thêm `course_ids` (Task 1); `useMyClasses()` có sẵn.
- Produces:
```ts
export interface ClassCourse { slug: string; course: CourseContent; classNames: string[] }
/** Courses of the classes the learner is a member of (archived included), in class order then added order; unpublished ones skipped; one entry per course. */
export function useClassCourses(): ClassCourse[]
```
- Chỉ lấy lớp có `status === 'member'`. Ghép `courseIds` với `usePublishedCourses()` qua `contentId`. Bỏ các khoá `retired` và khoá không tìm thấy. Gộp trùng theo `slug` và nối `classNames`.
- Lỗi, chưa đăng nhập hoặc đang tải thì trả `[]`. `useMyClasses` đã trả `[]` khi lỗi.

**Giao diện:**
- **`CoursesPage`:**
  - Có khoá của lớp thì hiện tiêu đề `courses.classCourses` ("Khoá của lớp bạn"), rồi tới các thẻ.
  - Mỗi thẻ giống thẻ hiện nay, thêm dòng `courses.fromClass` ("Lớp: {names}"), các tên lớp nối bằng ", ".
  - Sau đó là tiêu đề `courses.allCourses` ("Tất cả khoá học") với các khoá còn lại, không lặp khoá đã có ở trên.
  - Không có khoá của lớp thì trang giữ nguyên như hiện nay, không thêm tiêu đề nào. Nên tách thẻ khoá thành một component nhỏ trong cùng file để dùng cho cả hai khối.
- **`ContinueCard`:**
  - Nếu `activeCourseSlug(...)` ra khoá thì giữ nguyên như hiện nay.
  - Nếu chưa có khoá nào được học và có khoá của lớp thì dùng khoá đầu tiên trong `useClassCourses()`: `continueLesson` ra bài 1, và nhãn trên cùng là `today.classCourse` ("Khoá của lớp {name}"), dùng `classNames[0]`.
  - Cả hai trường hợp đều không có thì trả `null` như cũ.
- **Chuỗi en:** `courses.classCourses: 'Your class courses'`, `courses.fromClass: 'Class: {names}'`, `courses.allCourses: 'All courses'`, `today.classCourse: 'Course of class {name}'`.

- [ ] **Step 1: Viết test hỏng.** Mock `useMyClasses`; khoá lấy qua `createFakeFetch` như `ContinueCard.test.tsx`, có thêm `content_id`.
  - `classesApi`: `course_ids` thiếu thì ra `courseIds: []`.
  - `useClassCourses`:
    - Lớp `member` có `courseIds: ['b']` thì trả khoá `hsk1`.
    - Lớp `invited` thì trả `[]`.
    - Lớp đã lưu trữ vẫn trả khoá.
    - Id không có trong bản xuất bản thì bị bỏ.
    - Hai lớp cùng khoá thì ra một mục với `classNames` gồm cả hai tên.
  - `CoursesPage`:
    - Có khoá của lớp: hiện "Khoá của lớp bạn", "Lớp: A, B", rồi "Tất cả khoá học". Khoá đó chỉ xuất hiện đúng một lần trên trang.
    - Không có lớp, hoặc `useMyClasses` có lỗi: không có hai tiêu đề mới.
  - `ContinueCard`:
    - Chưa có tiến độ, có khoá của lớp: hiện "Khoá của lớp A" và link tới bài đầu tiên.
    - Có tiến độ ở khoá khác: vẫn hiện khoá đang học.
    - Chưa có tiến độ, không có lớp: không render gì, như test cũ.
- [ ] **Step 2: Chạy và thấy hỏng.** Chạy `npx vitest run src/features/classes src/pages/courses src/features/courses`. Expected: FAIL.
- [ ] **Step 3: Viết code.**
- [ ] **Step 4: Chạy lại lệnh trên.** Expected: PASS. Rồi chạy `npm run check`.
- [ ] **Step 5: Commit** `Classes: learners see their class courses first and get them suggested on Home`

---

**Sau các task (controller làm, hỏi chủ dự án trước):**
- Chạy `supabase db push` lên dự án `xrsmarlsnlsdypqoegqz`.
- Gắn khoá "Tiếng Trung Sơ Cấp 1" vào một lớp thử, khi khoá đó đã xuất bản.
