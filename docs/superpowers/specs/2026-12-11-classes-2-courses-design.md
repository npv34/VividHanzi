# Lớp học, phần 2: Khoá của lớp

Ngày: 2026-12-11 · Trạng thái: đã duyệt (11/12) · Phần 1: `2026-12-11-classes-1-enrolment-design.md`

## Vì sao

Trung tâm dạy theo giáo trình riêng. Phần 1 đã gom được học viên vào lớp, nhưng lớp chưa gắn với khoá nào, nên học viên vẫn phải tự tìm đúng khoá trong danh sách. Phần 2: giáo viên **giao khoá cho lớp**, và học viên trong lớp thấy ngay khoá cần học.

Chủ dự án chốt (11/12): **chỉ cần giao đúng khoá, không cần giữ khoá kín.** Khoá đã xuất bản vẫn công khai như bây giờ: `content_published` vẫn cho `anon` đọc, app vẫn tải bằng khoá công khai và lưu sẵn để học offline.

## Mục tiêu, không làm, tuyệt đối tránh

**Mục tiêu**
- Giáo viên (hoặc admin) gắn một hay nhiều khoá đã xuất bản vào lớp, và gỡ ra được.
- Học viên đã vào lớp (`member`) thấy "Khoá của lớp bạn" ở đầu trang Khoá học.
- Học viên chưa học khoá nào thì thẻ "Học tiếp" ở trang chủ gợi ý khoá của lớp.

**Không làm**
- Khoá kín, tức là chỉ thành viên lớp mới đọc được.
- Hạn học, lịch học, bắt buộc học theo thứ tự giữa các khoá.
- Tiến độ học viên (phần 3).
- Ẩn các khoá không thuộc lớp. Học viên vẫn thấy và học được mọi khoá công khai.

**Tuyệt đối tránh**
- Mất hay đổi tiến độ học của học viên, kể cả khi gỡ khoá hay học viên rời lớp.
- Học viên hoặc người ngoài đọc được danh sách khoá của lớp mà mình không phải thành viên.
- Giáo viên gắn khoá vào lớp không phải của mình.

## Cách làm

Đã cân nhắc:
- **A. Bảng nối `class_courses` cùng RPC (đã chọn).** Theo khuôn của phần 1: bảng, RLS, hàm `security definer`, test pgTAP. Lưu theo `content_id` nên đổi slug không mất liên kết, và giữ được thời điểm giao cho phần 3.
- **B. Cột mảng `course_ids uuid[]` trên `classes`.** Không chọn: không có khoá ngoại nên xoá khoá thì sót id rác, và phần 3 khó gắn tiến độ theo khoá.
- **C. Ghi danh sách lớp vào JSON của khoá.** Phần 1 đã loại: quyền nằm sai chỗ, và đổi lớp thì phải sửa khoá.

Chủ dự án chọn A.

## Dữ liệu (migration mới)

**`public.class_courses`**
- `class_id uuid not null references classes on delete cascade`
- `content_id uuid not null references content on delete cascade`
- `added_at timestamptz not null default now()`
- `added_by uuid references auth.users on delete set null`
- `primary key (class_id, content_id)`

**RLS:** bật RLS. Select cho `can_manage_class(class_id)`. Không cho ghi thẳng. Thu hồi quyền ghi của `anon` và `authenticated` như phần 1.

**RPC** (`security definer`, `search_path = ''`, mã lỗi `42501` và `PT422` như phần 1):
- `class_add_course(p_class uuid, p_content uuid)`:
  - Gọi `class_guard(p_class, true)`, nên lớp đã lưu trữ thì lỗi `class_archived`.
  - Nội dung phải là `kind = 'course'` và đang có trong `content_published`. Nếu không thì lỗi `course_not_published`.
  - Đã gắn rồi thì không làm gì và không báo lỗi.
- `class_remove_course(p_class uuid, p_content uuid)`: gọi `class_guard(p_class, true)` rồi xoá dòng. Dòng không có thì không làm gì.
- `class_courses_of(p_class uuid)`: giáo viên của lớp hoặc admin. Trả `content_id`, `slug`, tên khoá (`title` trong `data` của bản xuất bản), `added_at` và `published boolean`. Khoá đã ngừng xuất bản vẫn hiện, ghi rõ để giáo viên gỡ.
- **Học viên:** cho biết khoá của mỗi lớp mà mình là `member`. Có hai cách, người làm chọn:
  - thêm cột `course_ids uuid[]` vào kết quả của `my_classes()`; đổi kiểu trả về thì phải `drop function` rồi tạo lại và cấp lại quyền;
  - hoặc tạo RPC riêng `my_class_courses()` trả `(class_id, content_id)`.

  Lớp `invited` và `requested` không trả khoá. **Lớp đã lưu trữ vẫn trả khoá** (chủ dự án chốt 11/12): lớp học xong vẫn chỉ đúng khoá để học nốt hay ôn lại, khớp với phần 1, nơi lớp lưu trữ vẫn hiện cho học viên.

## Giao diện

**Admin, trang một lớp** (`admin/src/classes/ClassDetailPage.tsx`) có thêm khối **"Khoá của lớp"**:
- Danh sách khoá đã gắn: tên khoá, nút "Gỡ". Khoá đã ngừng xuất bản có nhãn "Đã ngừng xuất bản".
- Ô chọn "Thêm khoá": danh sách khoá đang xuất bản chưa gắn với lớp, lấy từ bản xuất bản như các trang admin khác. Không bắt buộc là khoá do giáo viên đó soạn.
- Lớp đã lưu trữ thì chỉ xem, không thêm hay gỡ được.
- Kết quả báo bằng toast, lỗi qua `classErrorText`. Chống bấm hai lần như các nút khác trên trang.

```
Khoá của lớp
  Tiếng Trung Sơ Cấp 1                 [Gỡ]
  HSK 2 (Đã ngừng xuất bản)            [Gỡ]
  [Chọn khoá để thêm ▾] [Thêm]
```

**App người học:**
- **Trang Khoá học** (`src/pages/courses/CoursesPage.tsx`): nếu học viên có khoá của lớp thì hiện khối "Khoá của lớp bạn" ở đầu. Mỗi khoá là một thẻ như hiện nay, thêm dòng "Lớp: <tên lớp>", nhiều lớp thì cách nhau bằng dấu phẩy. Bên dưới là "Tất cả khoá học" như cũ, **không** lặp lại các khoá đã có ở trên.
- **Thẻ "Học tiếp" ở trang chủ** (`ContinueCard`): vẫn ưu tiên khoá học gần nhất như hiện nay. Chỉ khi chưa có tiến độ ở khoá nào thì gợi ý khoá đầu tiên của lớp (`continueLesson` sẽ ra bài 1), chữ "Khoá của lớp <tên lớp>".
- Chưa đăng nhập, tải lớp lỗi, hoặc offline mà không tải được lớp: app chạy như hôm nay, không có khối lớp. Không chặn trang và không hiện lỗi ở trang Khoá học, vì lỗi đã hiện ở khối Lớp học trong Hồ sơ.
- Khoá của lớp mà chưa có trong danh sách khoá xuất bản trên máy (bị ngừng, hoặc chưa đồng bộ) thì bỏ qua, không hiện thẻ hỏng.

## Ràng buộc

- Không thêm thư viện.
- Chuỗi mới có đủ trong `src/i18n/vi.ts`, `en.ts` và `admin/src/text.ts`.
- **Test pgTAP:**
  - giáo viên B không thêm, gỡ hay xem khoá của lớp giáo viên A;
  - không gắn được nội dung chưa xuất bản hoặc không phải `course`;
  - lớp đã lưu trữ thì không thêm, gỡ được;
  - học viên `member` thấy khoá của lớp, kể cả khi lớp đã lưu trữ; còn `invited`, `requested` và người ngoài thì không;
  - không ghi thẳng được vào `class_courses`.
- Test Vitest cho API admin, khối "Khoá của lớp" trong admin, khối "Khoá của lớp bạn" và thẻ Học tiếp.
- Migration chạy bằng `supabase db push` lên dự án `xrsmarlsnlsdypqoegqz` như các migration trước.

## Để người làm tự quyết

- Chọn thêm cột vào `my_classes()` hay tạo RPC riêng cho học viên.
- Cách app người học nối `content_id` với khoá đã tải. Hiện `usePublishedCourses` chỉ trả `slug`; các mục nội dung đã có `contentId`.
- Thứ tự khoá trong lớp: theo `added_at`, trừ khi cần khác.
- Tên file và cách chia component.
