# Lớp học phần 1: Lớp và ghi danh — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Giáo viên tạo lớp, mời học viên theo email hoặc cấp mã lớp, duyệt yêu cầu. Học viên nhận lời mời, xin vào bằng mã và rời lớp. Mọi quyền được bảo vệ bằng RLS và RPC.

**Architecture:**
- **Cơ sở dữ liệu:** một migration gồm 2 bảng, RLS và các RPC `security definer`, theo cách làm của `20261207000004_admin_users.sql`, kèm test pgTAP.
- **Admin:** module API `admin/src/classes/classesApi.ts` theo cách làm của `usersApi.ts`, và hai trang.
- **App học viên:** module API `src/features/classes/classesApi.ts` dùng `loadSupabaseClient(getSupabaseConfig())` sẵn có, thêm thẻ "Lớp học" trong Hồ sơ và một dòng nhắc trên trang chủ.

**Tech Stack:** Postgres (Supabase) + pgTAP, React 19, TypeScript, Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-11-classes-1-enrolment-design.md`. Đọc cả mục "Các điểm đã chốt sau khi đọc thử".

## Global Constraints

- Không thêm thư viện.
- **RPC:**
  - Dùng `security definer` và `set search_path = ''`.
  - Thu quyền `execute` khỏi `public, anon`, chỉ cấp cho `authenticated`.
  - Lỗi quyền dùng `raise exception '<code>' using errcode = '42501'`. Lỗi dữ liệu dùng errcode `PT422`.
- **So email:** luôn dùng `lower(auth.users.email)`, và chỉ chấp nhận tài khoản có `email_confirmed_at is not null`.
- **Mã lớp:** dạng `XXXX-XXXX`, lấy từ bảng chữ `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`, không có 0, O, 1, I.
- **Một lỗi chung cho mã lớp:** mã sai, mã đã tắt và lớp đã lưu trữ đều trả cùng lỗi `invalid_code` (PT422).
- **Lớp đã lưu trữ:** không nhập mã, không mời, không duyệt và không đổi mã được (lỗi `class_archived`, PT422). Học viên vẫn rời lớp được.
- **Chuỗi giao diện:** app học viên dùng `src/i18n/vi.ts` và `en.ts`. Admin dùng `admin/src/text.ts`, chỉ tiếng Việt như hiện nay.
- Trước mỗi commit: `npm run check` phải qua. Task 1 thêm điều kiện `npm run db:test` phải qua; lệnh này cần Docker và `npm run db:start`.
- **Không** chạy `supabase db push` lên dự án thật trong các task. Việc đó do controller làm sau, khi chủ dự án đồng ý.

## Review Focus

- **Giáo viên A gọi RPC của lớp do giáo viên B làm chủ:** mọi RPC báo `forbidden`. Test ở Task 1.
- **Email chưa xác nhận trùng với email được mời:** không nhận được lời mời và không xin vào được. Test ở Task 1.
- **Đổi mã lớp:** mã cũ trả `invalid_code`. Test ở Task 1.
- **Học viên đọc thẳng bảng `class_members` hay `classes` qua REST:** chỉ thấy dòng của mình. Không thấy thành viên khác, cũng không thấy lớp khác. Test ở Task 1.
- **Học viên chưa đăng nhập mở Hồ sơ:** thấy lời nhắc đăng nhập, không có lỗi. Test ở Task 4.

---

### Task 1: Migration, RLS, RPC và test pgTAP

**Files:**
- Create: `supabase/migrations/20261214000001_classes.sql`
- Modify: `supabase/seed.sql`. Thêm tham số `p_confirmed boolean default true` cho `tests.create_user` để đặt `email_confirmed_at = now()` khi true. Các test cũ không bị ảnh hưởng.
- Create: `supabase/tests/classes.test.sql`

**Interfaces (Produces), lấy đúng tên, tham số và kiểu dữ liệu trả về.** Mọi hàm đều báo `forbidden` khi người gọi không có quyền.

| RPC | Ai gọi | Trả về |
|---|---|---|
| `class_create(p_name text) returns uuid` | `is_teacher_or_admin()` | id lớp; tên trim, 1–80 ký tự, nếu không thì `invalid_name` |
| `class_rename(p_class uuid, p_name text) returns void` | giáo viên của lớp hoặc admin | |
| `class_set_archived(p_class uuid, p_archived boolean) returns void` | như trên | |
| `class_set_code(p_class uuid, p_enabled boolean) returns text` | như trên; lớp chưa lưu trữ | mã mới, hoặc `null` khi tắt |
| `teacher_classes(p_include_archived boolean default false) returns table (id uuid, name text, teacher_id uuid, teacher_email text, join_code text, archived_at timestamptz, member_count int, pending_count int, created_at timestamptz)` | giáo viên (lớp của mình) hoặc admin (mọi lớp) | |
| `class_roster(p_class uuid) returns table (email text, user_id uuid, display_name text, status text, created_at timestamptz)` | giáo viên của lớp hoặc admin | |
| `class_invite(p_class uuid, p_emails text[]) returns table (email text, result text)` | giáo viên của lớp hoặc admin; lớp chưa lưu trữ; tối đa 50 email, nếu không thì `too_many` | `result` thuộc `invited`, `already_member`, `already_invited`, `joined`, `invalid` |
| `class_decide(p_class uuid, p_email text, p_approve boolean) returns void` | giáo viên của lớp hoặc admin; lớp chưa lưu trữ; dòng phải ở trạng thái `requested`, nếu không thì `not_found` | |
| `class_remove(p_class uuid, p_email text) returns void` | giáo viên của lớp hoặc admin | |
| `class_join_by_code(p_code text) returns text` | mọi người đã đăng nhập và đã xác nhận email, nếu không thì `email_unconfirmed`; giáo viên của chính lớp đó thì `own_class` | `requested`, `member` (đã được mời trước nên vào luôn) hoặc `already` |
| `class_accept_invite(p_class uuid) returns void` | người được mời, có email đã xác nhận | |
| `class_leave(p_class uuid) returns void` | chính người đó, ở trạng thái nào cũng được | |
| `my_classes() returns table (class_id uuid, name text, teacher_name text, status text, archived boolean)` | người đã đăng nhập; tìm theo `user_id` hoặc theo email đã xác nhận | `teacher_name` là `display_name`, không có thì là email của giáo viên |

**Bảng và RLS:** như mục "Dữ liệu" của spec.
- Thêm check constraint `status = 'invited' or user_id is not null`.
- RLS `select` cho học viên trên `class_members` chỉ trả dòng của mình.
- Học viên không đọc thẳng bảng `classes`, chỉ qua `my_classes()`.
- Không có policy insert, update hay delete trực tiếp cho học viên.

- [ ] **Step 1: Viết test pgTAP hỏng** (`supabase/tests/classes.test.sql`, theo khuôn của `admin_users.test.sql`). Tối thiểu các khẳng định sau:
  - Giáo viên T tạo lớp. Giáo viên T2 gọi `class_rename`, `class_roster`, `class_invite` trên lớp đó thì đều `throws_ok ... '42501'`.
  - Tài khoản `user` gọi `class_create` thì `forbidden`.
  - T bật mã, học viên U nhập mã thì nhận `requested`. `class_roster` thấy U ở trạng thái `requested`. T `class_decide` duyệt thì U thành `member`.
  - T đổi mã thì mã cũ trả `PT422 invalid_code`. Tắt mã cũng vậy. Lớp đã lưu trữ cũng vậy, dù mã vẫn đúng.
  - T mời `new@x.vn` khi chưa có tài khoản. Sau đó tạo user `new@x.vn` có email đã xác nhận. `my_classes()` của người đó hiện `invited`. `class_accept_invite` thì thành `member` và `user_id` được gán.
  - User có email `new2@x.vn` chưa xác nhận (`p_confirmed => false`), được mời nhưng gọi `class_accept_invite` thì không vào được. `class_join_by_code` thì `email_unconfirmed`.
  - U gọi `select * from public.class_members` thì chỉ ra dòng của U. `select * from public.classes` thì ra 0 dòng.
  - T gọi `class_join_by_code` với mã của chính lớp mình thì `own_class`.
  - Học viên đã có yêu cầu `requested` rồi được mời: `class_invite` trả `joined`.
  - Mời 51 email thì `too_many`. Email `abc` thì kết quả `invalid`.
  - U `class_leave` thì không còn dòng nào.
- [ ] **Step 2: Chạy, thấy hỏng.** `npm run db:start` (lần đầu), rồi `npm run db:test`. Expected: các test của `classes.test.sql` FAIL vì chưa có hàm.
- [ ] **Step 3: Viết migration và sửa `seed.sql`.**
- [ ] **Step 4: Chạy lại `npm run db:reset && npm run db:test`.** Expected: mọi test pgTAP đều PASS, kể cả `admin_users.test.sql`. Rồi chạy `npm run check`.
- [ ] **Step 5: Commit:** `Classes: tables, RLS and RPCs for classes and enrolment, with pgTAP tests`

### Task 2: API cho admin

**Files:**
- Create: `admin/src/classes/classesApi.ts`
- Test: `admin/src/classes/classesApi.test.ts` (theo khuôn của `usersApi.test.ts`)

**Interfaces (Produces):**
```ts
export interface TeacherClass { id: string; name: string; teacherId: string; teacherEmail: string; joinCode: string | null; archivedAt: string | null; memberCount: number; pendingCount: number; createdAt: string }
export type MemberStatus = 'invited' | 'requested' | 'member'
export interface RosterEntry { email: string; userId: string | null; displayName: string | null; status: MemberStatus; createdAt: string }
export type InviteResult = 'invited' | 'already_member' | 'already_invited' | 'joined' | 'invalid'
listClasses(client, includeArchived: boolean): Promise<TeacherClass[]>
createClass(client, name: string): Promise<string>
renameClass(client, id: string, name: string): Promise<void>
setArchived(client, id: string, archived: boolean): Promise<void>
setJoinCode(client, id: string, enabled: boolean): Promise<string | null>
getRoster(client, id: string): Promise<RosterEntry[]>
inviteEmails(client, id: string, emails: string[]): Promise<{ email: string; result: InviteResult }[]>
decideRequest(client, id: string, email: string, approve: boolean): Promise<void>
removeMember(client, id: string, email: string): Promise<void>
```
- Lỗi đi qua `toAdminApiError`, như `usersApi.ts`.
- Có hàm thuần `parseEmails(text: string): string[]`: tách theo dấu phẩy, dấu chấm phẩy, khoảng trắng hoặc xuống dòng; trim; chuyển chữ thường; bỏ trùng.

- [ ] Step 1: Test hỏng.
  - Mỗi hàm gọi đúng tên RPC, đúng tham số `p_*`, và đổi đúng kiểu từ snake_case sang camelCase. Dùng client giả như `usersApi.test.ts`.
  - `parseEmails('A@x.vn, b@x.vn\nA@x.vn;c@x.vn')` ra `['a@x.vn','b@x.vn','c@x.vn']`.
  - Lỗi `42501` ra kind `forbidden`.
- [ ] Step 2: Chạy, thấy hỏng. Step 3: Viết code. Step 4: Chạy test, rồi `npm run check`.
- [ ] Step 5: Commit `Admin: classes API`

### Task 3: Trang Lớp học trong admin

**Files:**
- Create: `admin/src/classes/ClassesPage.tsx`, `admin/src/classes/ClassDetailPage.tsx`, và test cho từng trang.
- Modify:
  - `admin/src/AdminRoutes.tsx`: route `classes` và `classes/:classId`, dành cho giáo viên và admin, không bọc `RequireAdmin`.
  - `admin/src/layout/AdminLayout.tsx`: thêm mục nav `text.navClasses`.
  - `admin/src/text.ts`.

**Interfaces:** Consumes các hàm ở Task 2.

- **`ClassesPage`:**
  - Có `Tabs` "Đang mở / Đã lưu trữ", và nút "Tạo lớp" mở `Dialog` nhập tên.
  - Mỗi dòng gồm tên lớp, mã lớp (nếu có), số thành viên và số chờ duyệt (có huy hiệu khi lớn hơn 0). Admin thấy thêm cột email giáo viên.
  - Bấm vào dòng thì mở trang chi tiết.
- **`ClassDetailPage`:**
  - Tên lớp sửa được ngay tại chỗ.
  - Khối "Mã lớp": mã kèm các nút Sao chép (dùng `navigator.clipboard`), Đổi mã mới, Tắt hoặc Bật.
  - Khối "Chờ duyệt": email, ngày, nút Duyệt / Từ chối.
  - Khối "Thành viên" và khối "Đã mời": email, tên, nút Xoá hoặc Rút lời mời. Xoá thành viên có hỏi xác nhận bằng `Dialog`.
  - Ô "Mời theo email" (textarea), dùng `parseEmails`. Kết quả hiện ra theo từng email bằng `toast`.
  - `MoreMenu` có mục Lưu trữ hoặc Mở lại.
  - Lớp đã lưu trữ thì ẩn các nút mời, mã và duyệt, và hiện dòng "Lớp đã lưu trữ".
- **Chuỗi:** tiếng Việt trong `text.ts`, ví dụ: `navClasses: 'Lớp học'`, `classCreate: 'Tạo lớp'`, `classCode: 'Mã lớp'`, `classPending: 'Chờ duyệt'`, `classMembers: 'Thành viên'`, `classInvited: 'Đã mời'`, `classInvite: 'Mời theo email'`, `classArchived: 'Lớp đã lưu trữ'`. Thêm các chuỗi khác khi cần.

- [ ] Step 1: Test hỏng, mock module `classesApi`.
  - Danh sách hiện lớp và số chờ duyệt. Tạo lớp gọi `createClass` rồi mở trang chi tiết.
  - Trang chi tiết: Duyệt gọi `decideRequest(id, email, true)`. Đổi mã gọi `setJoinCode(id, true)` và hiện mã mới. Mời nhiều email gọi `inviteEmails` với danh sách đã tách.
  - Lớp đã lưu trữ không có ô mời.
  - Giáo viên thấy mục nav "Lớp học". Admin cũng thấy.
- [ ] Step 2: Chạy, thấy hỏng. Step 3: Viết code. Step 4: Chạy test, rồi `npm run check`.
- [ ] Step 5: Commit `Admin: classes pages — list, create, code, approve, invite, archive`

### Task 4: Khối Lớp học cho học viên

**Files:**
- Create: `src/features/classes/classesApi.ts`, `src/features/classes/components/ClassesCard.tsx`, và test cho từng file.
- Modify: `src/pages/ProfilePage.tsx` (đặt thẻ ngay dưới `AccountCard`), `src/pages/DashboardPage.tsx` (dòng nhắc), `src/i18n/vi.ts`, `src/i18n/en.ts`.

**Interfaces:**
```ts
export type MyClassStatus = 'invited' | 'requested' | 'member'
export interface MyClass { classId: string; name: string; teacherName: string; status: MyClassStatus; archived: boolean }
myClasses(client): Promise<MyClass[]>
joinByCode(client, code: string): Promise<'requested' | 'member' | 'already'>
acceptInvite(client, classId: string): Promise<void>
leaveClass(client, classId: string): Promise<void>
/** Error kinds the card shows: 'invalid_code' | 'email_unconfirmed' | 'own_class' | 'network' | 'unknown' */
```
- Client lấy bằng `loadSupabaseClient(getSupabaseConfig())` từ `src/features/account/supabase.ts`. Cùng một client với tài khoản, nên dùng chung phiên đăng nhập.
- Mã nhập vào được chuẩn hoá: chữ in hoa, bỏ khoảng trắng, tự thêm dấu `-` sau 4 ký tự nếu thiếu.

- **`ClassesCard`**, dùng `useAccount()`:
  - Chưa đăng nhập: chữ `classes.signInFirst`.
  - Đã đăng nhập:
    - Ô mã lớp và nút `classes.join`. Sau khi gửi thì hiện kết quả: "Đã gửi yêu cầu, chờ giáo viên duyệt" hoặc "Bạn đã vào lớp". Hiện lỗi cụ thể theo kind.
    - Danh sách lớp theo trạng thái. "Lời mời" có nút `classes.accept` và `classes.decline` (gọi `leaveClass`). "Đang chờ duyệt" có nút `classes.cancel` (cũng gọi `leaveClass`). "Đã vào lớp" có nút `classes.leave`, hỏi xác nhận bằng `confirm` trong app hoặc dialog có sẵn.
- **Trang chủ:** khi đã đăng nhập và có lớp ở trạng thái `invited`, hiện một dòng `classes.inviteBanner` kèm link sang `/profile`.
- **Chuỗi en/vi:** `classes.title` (Lớp học), `classes.signInFirst`, `classes.codeLabel` (Mã lớp), `classes.join` (Xin vào), `classes.requested`, `classes.joined`, `classes.invited` (Lời mời), `classes.pending` (Đang chờ duyệt), `classes.member` (Đã vào lớp), `classes.accept` (Nhận lời), `classes.decline` (Từ chối), `classes.cancel` (Huỷ yêu cầu), `classes.leave` (Rời lớp), `classes.leaveConfirm`, `classes.error.invalidCode` (Mã lớp không đúng hoặc đã hết hạn), `classes.error.unconfirmed`, `classes.error.ownClass`, `classes.inviteBanner`.

- [ ] Step 1: Test hỏng, mock `classesApi` và `useAccount`.
  - Chưa đăng nhập thì hiện lời nhắc.
  - Nhập `abcd efgh` thì gọi `joinByCode('ABCD-EFGH')`.
  - Lỗi `invalid_code` hiện đúng chữ.
  - Lời mời có nút Nhận lời; bấm thì gọi `acceptInvite` rồi tải lại danh sách.
  - Rời lớp có hỏi xác nhận.
  - Trang chủ hiện dòng nhắc khi có lời mời.
- [ ] Step 2: Chạy, thấy hỏng. Step 3: Viết code. Step 4: Chạy test, rồi `npm run check`.
- [ ] Step 5: Commit `Classes: learners join by code, accept invites and leave, from Profile`

---

**Sau các task (controller làm, hỏi chủ dự án trước):** chạy `supabase db push` lên dự án `xrsmarlsnlsdypqoegqz`, rồi đổi vai trò một tài khoản thành `teacher` để thử.
