# Lớp học, phần 3: Bảng tiến độ

Ngày: 2026-12-14 · Trạng thái: đã duyệt (14/12) · Phần 1: `2026-12-11-classes-1-enrolment-design.md` · Phần 2: `2026-12-11-classes-2-courses-design.md`

## Vì sao

Phần 1 gom học viên vào lớp, phần 2 giao khoá cho lớp. Giáo viên vẫn chưa biết học viên học tới đâu.

Chủ dự án chốt (14/12):
- Giáo viên **chỉ xem được lớp của mình**.
- Mục đích: **nhìn tổng quan tiến độ để nhắc nhở** học viên. "Tạm thời là như vậy": chưa cần gì sâu hơn.

## Mục tiêu, không làm, tuyệt đối tránh

**Mục tiêu**
- Trong trang lớp ở admin, giáo viên thấy mỗi học viên một dòng, gồm:
  - số bài đã xong trên tổng số bài của từng khoá của lớp;
  - ngày xong bài mới gần nhất;
  - lúc đồng bộ gần nhất.
- Người lâu không học nổi lên đầu, có dấu cảnh báo, để biết nhắc ai.
- Admin xem được mọi lớp, như ở phần 1 và 2.

**Không làm**
- Điểm từng bài, từ hay sai, lịch sử theo ngày, biểu đồ.
- Tiến độ ôn từ vựng (SRS) và bộ từ riêng của học viên.
- Gửi nhắc nhở từ app (email, thông báo). Giáo viên tự nhắc qua kênh riêng.
- Xuất file, so sánh giữa các lớp.
- Sửa app học viên hay cách đồng bộ.

**Tuyệt đối tránh**
- Giáo viên đọc được dữ liệu của người không phải thành viên (`member`) trong lớp mình. Người được mời hoặc đang xin vào cũng không được đọc.
- Giáo viên đọc được phần dữ liệu ngoài tiến độ của các khoá của lớp: ôn từ, cài đặt, bộ từ riêng, khoá khác.
- Đổi hay mất dữ liệu học của học viên. Tính năng này chỉ đọc.
- Bảng hiện số liệu như thể là mới nhất, trong khi đó chỉ là bản đồng bộ cũ.

## Cách làm

Đã cân nhắc:
- **A. Hàm `security definer` trả phần tiến độ khoá, admin tự đếm (đã chọn, 14/12).** Máy chủ chỉ cắt ra đúng phần được phép xem. Admin đếm bài bằng chính code app đang dùng (`courseProgress`), nên không có hai cách đếm.
- **B. Tính hết trong SQL.** Không chọn: phải viết lại trong SQL cách chia bài thành phần (`splitCourse`, `groupParts`, `requiredParts`). Mỗi khi cấu trúc khoá đổi thì dễ lệch với app.
- **C. App ghi thêm bảng sự kiện học.** Không chọn: phải sửa app học viên, không có dữ liệu cũ, và lớn hơn nhu cầu "nhắc nhở".

## Dữ liệu hiện có

- Tiến độ chỉ có trong `public.user_data.data`, là bản sao localStorage do app đồng bộ lên.
  - Phần khoá học nằm ở khoá `hanzivocab.courses`, dạng `{ version: 1, courses: { <slug>: { lessons: { <partId>: { status, at, score } }, current?: { …, updatedAt } } } }`.
  - Xem `src/features/courses/progress.ts`.
- `user_data.updated_at` là lúc đồng bộ gần nhất.
- Hiện chỉ admin đọc được `user_data` của người khác (policy "Admin reads all data"). Giáo viên thì không, và phần này **không** thêm policy đọc bảng.
- Khoá của lớp: `class_courses` (theo `content_id`). `class_courses_of(p_class)` trả về `slug, title, published`.
- Tiến độ trong app lưu theo **slug**. Bảng này cũng ghép theo slug, giống như app.

## Máy chủ (migration mới `20261217000001_class_progress.sql`)

```
public.class_progress(p_class uuid)
returns table (user_id uuid, email text, display_name text, synced_at timestamptz, courses jsonb)
```

- `security definer`, `stable`, `set search_path = ''`. Mở đầu bằng `perform public.class_guard(p_class, false)`. Lớp đã lưu trữ vẫn xem được, giống `class_roster`.
- Mỗi dòng là một thành viên có `status = 'member'`, kể cả người chưa đồng bộ lần nào (left join `user_data`, khi đó `synced_at` và `courses` là null).
- `courses` là `{ "version": <như trong data>, "courses": { <slug>: <state> } }`, **chỉ gồm slug của các khoá đang gắn với lớp**. Slug lấy từ `class_courses` join `content`. Không có slug nào khớp thì `courses` vẫn có `version` cùng `courses: {}`.
- Không trả gì khác từ `data`.
- Mã lỗi như phần 1: `42501` forbidden, `PT422` not_found.
- `revoke … from public, anon`, `grant … to authenticated`.
- **Test pgTAP** (`supabase/tests/class_progress.test.sql`):
  - giáo viên thấy học viên lớp mình;
  - giáo viên khác bị `42501`;
  - học viên gọi bị `42501`;
  - người invited hoặc requested không có dòng;
  - khoá không thuộc lớp và các khoá ngoài `hanzivocab.courses` không lọt ra;
  - người chưa đồng bộ có dòng null;
  - admin xem được lớp bất kỳ;
  - giáo viên bị hạ quyền thì bị `42501`.

## Admin

- **`classesApi.ts`:** thêm `getClassProgress(client, classId)` gọi RPC trên. Kết quả là `{ userId, email, displayName, syncedAt, courses: CourseProgress | null }`. Phần `courses` được đọc lại bằng `loadCourseProgress` trên một bộ nhớ tạm (`createMemoryStorage`), giống `readSnapshotData`, nên dữ liệu hỏng bị bỏ như trong app.
- **Đếm bài:**
  - Khoá lấy từ `content_published.data` theo slug, rồi `parseCourseContent` và `splitCourse`, giống `usePublishedCourses`.
  - Số bài là `courseProgress(course, withLegacyParts(course, state))`, giống trang Khoá học.
  - Khoá đã gỡ xuất bản (`published = false`) thì ô hiện "khoá chưa xuất bản", không đếm.
- **Bài mới gần nhất** (chủ dự án chốt 14/12): thời điểm mới nhất trong các `lessons[*].at` của các khoá của lớp. Chỉ tính khoá của lớp.
  - App chỉ ghi lần xong đầu tiên của mỗi bài, nên học lại hay ôn từ không làm mốc này đổi. Đó là điều mong muốn: ⚠ nghĩa là "7 ngày chưa xong bài mới".
  - `current.updatedAt` (bài đang làm dở) không tính.
  - Cột "Đồng bộ lúc" cho biết học viên còn mở app hay không.
- **Giao diện:** thêm mục **"Tiến độ"** trong `ClassDetailPage`, đặt sau mục Khoá học. Mục này tự tải dữ liệu riêng, để lỗi của nó không làm hỏng cả trang.

```
Tiến độ                                   (số liệu theo lần đồng bộ gần nhất của học viên)
Học viên        HSK1 (24 bài)        Bài mới gần nhất  Đồng bộ lúc
Hoa  hoa@…      chưa học             —                 chưa đồng bộ
Minh minh@…     ██░░░░░░░  4/24      ⚠ 12 ngày trước   12 ngày trước
Lan  lan@…      ███████░░ 15/24      hôm qua           hôm qua 21:10
```

- **Thứ tự:** "chưa học" lên đầu, sau đó ai lâu nhất chưa xong bài mới trước. *(Mình tự chọn.)*
  - "Chưa học" nghĩa là chưa xong phần nào của các khoá của lớp. Gồm người chưa đồng bộ (ghi "chưa đồng bộ"), người đã đồng bộ nhưng chưa có dữ liệu khoá, và người mới mở khoá (`lessons: {}`).
  - Nếu mọi khoá của lớp đều chưa xuất bản thì vẫn hiện "Bài mới gần nhất" từ dữ liệu, chỉ không đếm bài.
- **Cảnh báo:** dấu ⚠ khi bài mới gần nhất cách đây 7 ngày trở lên. *(Ngưỡng 7 ngày là mình tự chọn.)*
- **Trường hợp đặc biệt:**
  - Lớp chưa có khoá: "Lớp chưa có khoá nên chưa có tiến độ".
  - Lớp chưa có thành viên: "Chưa có học viên".
- **Giờ theo máy học viên:** mọi mốc thời gian, kể cả `updated_at`, do máy học viên ghi. Mốc ở tương lai hiện là "vừa xong" và không dùng để cảnh báo. *(Mình tự chọn: phần này không sửa cách đồng bộ.)*
- **Thời gian:** dạng tương đối ("hôm qua", "12 ngày trước"). Rê chuột thấy ngày giờ đầy đủ.
- **Bảng và thanh tiến độ:** dùng `DataTable` và `ProgressBar` sẵn có nếu admin dùng được, nếu không thì theo bảng của trang Người dùng.
- **Tiêu đề cột:** `DataTable` dùng chữ tiêu đề làm key, nên hai khoá trùng tên phải có tiêu đề khác nhau (thêm slug).
- **Chữ:** chữ tiếng Việt đặt trong `text` của admin như các mục khác. Bảng cần đọc được bằng trình đọc màn hình: ô tiến độ có chữ "4/24 bài", không chỉ có thanh.
- **Test:** `classesApi.test.ts` cho hàm mới, và test component cho mục Tiến độ (thứ tự, ⚠, khoá chưa xuất bản, lớp rỗng, lỗi tải).

## Để người làm tự quyết

- Tên component và file (ví dụ `admin/src/classes/ClassProgress.tsx`).
- Cách tải nội dung khoá: tải theo slug của lớp, hoặc tái dùng hàm sẵn có.
- Có nút "Tải lại" hay không.
