# Lớp học, phần 1: Lớp và ghi danh

Ngày: 2026-12-11 · Trạng thái: đã duyệt (11/12)

Thuộc dự án "Lớp học", gồm 3 phần làm lần lượt:
1. Lớp và ghi danh (tài liệu này).
2. Khoá riêng của lớp.
3. Bảng tiến độ.

## Vì sao

VividHanzi dùng cho **một trung tâm dạy học viên theo giáo trình riêng**. Hiện giáo viên soạn được khoá học trong admin, nhưng chưa có lớp. Vì vậy không gom được học viên, không giao được khoá riêng cho họ (phần 2), và không theo dõi được tiến độ (phần 3). Phần 1 dựng nền cho hai phần sau: lớp, ai thuộc lớp nào, và quyền đi kèm.

## Cách trung tâm làm (chủ dự án mô tả, ngày 11/12)

- Một giáo viên dạy **nhiều lớp**.
- Học viên vào lớp bằng một trong hai đường:
  - **giáo viên mời**;
  - **giáo viên cấp mã lớp**, học viên nhập mã.

  Sau đó **giáo viên duyệt**.
- Giáo viên gắn khoá riêng cho lớp, và học viên trong lớp tự có khoá đó (phần 2).
- Giáo viên xem tiến độ học viên (phần 3).

## Mục tiêu, không làm, tuyệt đối tránh

**Mục tiêu**
- Giáo viên tạo, đổi tên và lưu trữ lớp của mình.
- **Mời bằng email.** Học viên thấy lời mời trong app khi đăng nhập bằng đúng email đó, bấm "Nhận lời" là vào lớp ngay. Giáo viên đã chủ động mời nên không cần duyệt thêm.
- **Mã lớp.** Học viên nhập mã thì tạo ra một **yêu cầu**, và giáo viên duyệt hoặc từ chối.
  - Giáo viên bật hoặc tắt mã, và đổi được mã mới.
  - Đổi mã thì mã cũ hết dùng được.
- Học viên tự rời lớp được, giáo viên xoá học viên khỏi lớp được.
- Admin thấy và làm được mọi việc trên với mọi lớp.

**Không làm (phần này)**
- Gửi email thật. Lời mời chỉ hiện trong app, giáo viên tự báo cho học viên qua kênh riêng.
- Khoá của lớp (phần 2) và tiến độ (phần 3).
- Nhiều giáo viên cùng một lớp.
- Lịch học, điểm danh, nhắn tin.

**Tuyệt đối tránh**
- Giáo viên đọc được danh sách hay dữ liệu của lớp không phải của mình. Học viên đọc được danh sách thành viên của lớp.
- Đoán ra được lớp khác hoặc thông tin giáo viên từ mã lớp.
- Học viên tự đưa mình vào lớp mà không qua mời hoặc duyệt.
- Mất hay đổi dữ liệu học tập hiện có của học viên.

## Cách làm đã chọn: A (bảng + RLS + hàm `security definer`)

Đã cân nhắc và không chọn:
- **B. Mọi thao tác đi qua Edge Function:** phải viết và triển khai thêm nhiều hàm máy chủ, mà không có lợi gì so với A.
- **C. Lưu danh sách lớp trong JSON của khoá:** không đặt quyền theo từng học viên được, trong khi phần 2 và 3 đều cần.

A theo đúng cách dự án đang làm: bảng `profiles`, hàm `is_teacher_or_admin()`, và RPC `admin_list_users` với mã lỗi `PT422` và `42501`. Có test pgTAP trong `supabase/tests`.

## Dữ liệu (migration mới)

**`public.classes`**
- `id uuid pk default gen_random_uuid()`
- `name text not null` (1–80 ký tự sau khi trim)
- `teacher_id uuid not null references auth.users on delete restrict`
- `join_code text unique null`: dạng `XXXX-XXXX`, chữ in hoa và số, bỏ các ký tự dễ nhầm như 0, O, 1, I. Bằng `null` khi mã đang tắt.
- `archived_at timestamptz null`
- `created_at timestamptz not null default now()`

**`public.class_members`**
- `class_id uuid references classes on delete cascade`
- `user_id uuid null references auth.users on delete cascade`: bằng `null` với lời mời gửi tới email chưa có tài khoản.
- `email text not null`: email lúc mời hoặc lúc xin vào, viết thường.
- `status text not null check in ('invited','requested','member')`
- `created_at`, `updated_at timestamptz`
- Mỗi lớp chỉ có một dòng cho mỗi email: `unique (class_id, email)`.
- Từ chối yêu cầu, rút lời mời, rời lớp hay bị xoá khỏi lớp đều **xoá dòng**. Không giữ lịch sử ở phần này.

**RLS**
- `classes`:
  - **select:** giáo viên của lớp, admin, và học viên có dòng `member` hoặc `invited` khớp mình. Học viên chỉ thấy cột tên lớp và tên giáo viên, qua RPC, không đọc thẳng bảng.
  - **insert, update:** giáo viên (`is_teacher_or_admin()`), với `teacher_id = auth.uid()`. Admin làm được với mọi lớp.
  - **delete:** không cho. Lớp chỉ được lưu trữ.
- `class_members`:
  - **select:** giáo viên của lớp và admin. Học viên chỉ thấy dòng của chính mình, khớp theo `user_id`, hoặc theo email khi `user_id` là null.
  - **Ghi:** chỉ qua RPC.

**RPC** (`security definer`, `search_path = ''`, mã lỗi theo cách dự án đang dùng):
- `class_invite(class_id, email)`: chỉ giáo viên của lớp hoặc admin. Thêm dòng `invited`. Nếu email đã có dòng `requested` thì chuyển luôn thành `member`.
- `class_set_code(class_id, enabled boolean)`: sinh mã mới hoặc tắt mã. Trả về mã.
- `class_join_by_code(code)`: học viên đã đăng nhập. Tạo dòng `requested` với email của tài khoản.
  - Mã sai, mã đã tắt hoặc lớp đã lưu trữ đều trả **cùng một lỗi** `invalid_code`, để không dò được lớp.
  - Đã là thành viên thì không làm gì.
  - Đang được mời thì vào lớp luôn.
- `class_accept_invite(class_id)`: học viên chuyển dòng `invited` khớp email của mình thành `member`, và gán `user_id`.
- `class_decide(class_id, user_id, approve boolean)`: giáo viên hoặc admin duyệt yêu cầu (`requested` thành `member`) hoặc từ chối (xoá dòng).
- `class_remove(class_id, email)`: giáo viên hoặc admin xoá một dòng bất kỳ: rút lời mời, xoá học viên.
- `class_leave(class_id)`: học viên tự xoá dòng của mình.
- `my_classes()`: học viên xem các lớp của mình (thành viên, được mời, đang xin vào), mỗi lớp có tên lớp, tên giáo viên và trạng thái.
- Có thể giới hạn tần suất gọi `class_join_by_code` để chống dò mã. Mã có 8 ký tự trên bộ khoảng 31 ký tự nên khó dò. Cách giới hạn để người làm quyết định.

## Giao diện

**Admin, cho giáo viên và admin**, thêm mục "Lớp học" trên thanh điều hướng:
- **Danh sách lớp:**
  - Giáo viên thấy lớp của mình, admin thấy tất cả, có thêm cột giáo viên.
  - Mỗi lớp có số thành viên và số yêu cầu chờ duyệt.
  - Nút "Tạo lớp". Tab "Đang mở / Đã lưu trữ".
- **Trang một lớp:**
  - Tên lớp, sửa được.
  - Khối "Mã lớp": mã hiện tại, kèm các nút Sao chép, Đổi mã mới, Tắt hoặc Bật.
  - Khối "Chờ duyệt": email học viên và thời gian xin vào, kèm nút Duyệt / Từ chối.
  - Khối "Thành viên" và khối "Đã mời": email, tên hiển thị, nút Xoá hoặc Rút lời mời.
  - Ô "Mời theo email": nhận một hoặc nhiều email, ngăn bằng dấu phẩy hoặc xuống dòng.
  - Nút "Lưu trữ lớp".
- Dùng component sẵn có của admin: `Dialog`, `Tabs`, `toast`, `MoreMenu`.

**App học viên**, thêm khối "Lớp học" trong trang Hồ sơ:
- **Chưa đăng nhập:** khối nhắn "Đăng nhập để vào lớp", kèm nút đăng nhập sẵn có.
- **Đã đăng nhập:**
  - Ô "Nhập mã lớp", kèm nút "Xin vào".
  - Danh sách lớp, mỗi lớp có một trạng thái:
    - "Lời mời", kèm nút **Nhận lời** và Từ chối;
    - "Đang chờ duyệt";
    - "Đã vào lớp", kèm nút Rời lớp có hỏi xác nhận.
- Nếu có lời mời chưa trả lời, trang chủ hiện một dòng nhắc nhỏ dẫn sang Hồ sơ.

## Ràng buộc

- Không thêm thư viện.
- Mọi chuỗi có trong `src/i18n/vi.ts` và `en.ts`, và trong `admin/src/text.ts`.
- Test pgTAP cho RLS và RPC:
  - giáo viên A không thấy lớp của giáo viên B;
  - học viên không đọc được thành viên khác;
  - mã sai, mã tắt và lớp đã lưu trữ trả cùng một lỗi;
  - không tự vào lớp được nếu không qua mời hoặc duyệt;
  - đổi mã thì mã cũ hết dùng được;
  - lời mời gửi tới email chưa có tài khoản được nhận sau khi người đó đăng ký.
- Test Vitest cho API admin, màn hình lớp và khối Lớp học trong Hồ sơ.
- Migration chạy được trên dự án Supabase của chủ dự án (ref `xrsmarlsnlsdypqoegqz`) bằng `supabase db push` như các migration trước.

## Các điểm đã chốt sau khi đọc thử (quyết định của người viết, chủ dự án xem lại)

1. **Ai được vào lớp:** mọi tài khoản đã đăng nhập, kể cả tài khoản giáo viên muốn học thử. Riêng **giáo viên của chính lớp đó** thì không: RPC báo lỗi `own_class`.
2. **Email phải đã xác nhận.** Mọi RPC so email theo `lower(auth.users.email)` và chỉ chấp nhận tài khoản có `email_confirmed_at` khác null. Nếu không, ai cũng có thể đăng ký bằng email của người khác để nhận lời mời của họ.
   - Lời mời gửi tới email chưa có tài khoản được **nhận lúc học viên bấm "Nhận lời"**. Lúc đó `class_accept_invite` gán `user_id`. Không cần trigger khi đăng ký.
   - `my_classes()` tìm cả các dòng `invited` khớp email đã xác nhận.
3. **Định danh dòng thành viên:**
   - Chỉ dòng `invited` mới được có `user_id` null. Có check constraint `status = 'invited' or user_id is not null`.
   - `class_decide` và `class_remove` đều nhận `email`, vì đó là khoá của dòng.
   - Người dùng đổi email sau khi vào lớp thì cột `email` cũ vẫn giữ. Chấp nhận được, vì dòng `member` gắn theo `user_id`.
4. **Học viên từ chối lời mời hoặc huỷ yêu cầu:** dùng chung `class_leave(class_id)`. Hàm này xoá dòng của chính mình, ở trạng thái nào cũng được.
5. **Tên hiển thị:**
   - RPC `class_roster(class_id)` dành cho giáo viên của lớp và admin. Trả email, `profiles.display_name`, trạng thái và ngày.
   - Giáo viên không đọc thẳng bảng `profiles`.
6. **Số liệu ở trang danh sách lớp:** lấy qua RPC `teacher_classes(include_archived boolean)`, trả mỗi lớp kèm số thành viên, số chờ duyệt và tên giáo viên (cho admin). Giao diện không đọc thẳng các bảng.
7. **Giáo viên bị hạ vai trò:** lớp vẫn còn và học viên vẫn ở trong lớp, nhưng người đó không quản lý được nữa, vì mọi RPC kiểm tra `is_teacher_or_admin()` ngay lúc gọi. Admin quản lý thay. Đổi giáo viên của lớp chưa có ở phần này, admin sửa trực tiếp nếu cần.
8. **Lớp đã lưu trữ:**
   - Chỉ đọc. Không nhập mã, không mời và không duyệt được nữa.
   - Học viên vẫn ở trong lớp và vẫn tự rời được. Phần 3 vẫn xem được tiến độ.
   - Có nút "Mở lại", tức RPC `class_set_archived(class_id, archived boolean)`.
9. **Mời nhiều email:**
   - `class_invite(class_id, emails text[])` nhận tối đa 50 email mỗi lần. Bỏ trùng và bỏ những email đã là thành viên.
   - Trả về mỗi email kèm kết quả: `invited`, `already_member`, `joined` (đã xin vào trước đó nên vào lớp luôn) hoặc `invalid`.
   - Email không hợp lệ thì báo lại, không làm hỏng cả lô.

## Để người làm tự quyết

- Tên file và cách chia thành phần của trang admin.
- Cách giới hạn tần suất nhập mã, nếu làm.
- Cách lấy tên hiển thị của giáo viên cho học viên, ví dụ qua `my_classes()` join với `profiles`.
