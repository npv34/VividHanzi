# AI soát ghi chú ngữ pháp trước khi duyệt

Ngày: 2026-12-11 · Trạng thái: đã duyệt (11/12)

## Vì sao

Khoá "Tiếng Trung Sơ Cấp 1" gắn khoảng 80 ghi chú ngữ pháp do AI viết, vẫn là bản nháp. Từ khi bài học chia phần theo loại (PR #6), phần Ngữ pháp của bài chỉ có nội dung khi ghi chú đã xuất bản. Chủ dự án **ngại tốn thời gian đọc hết 80 mục** trước khi duyệt.

Hiện có:
- kiểm tra tự động về định dạng (thiếu bản dịch, thiếu pinyin);
- duyệt hàng loạt ("Duyệt và xuất bản n mục" ở danh sách Chờ duyệt, chỉ admin).

Chưa có gì đọc **nội dung** để xem có đúng không.

## Mục tiêu, không làm, tuyệt đối tránh

**Mục tiêu**
- Ở danh sách Chờ duyệt, admin bấm **"AI soát"**. AI đọc từng ghi chú đang chờ duyệt và gắn nhãn **✓ AI thấy ổn** hoặc **⚠ Nên xem lại**, kèm lý do ngắn bằng tiếng Việt.
- Admin chỉ đọc kỹ các mục ⚠. Các mục ✓ được duyệt cùng lúc bằng nút "Chọn các mục AI thấy ổn", rồi "Duyệt và xuất bản n mục" sẵn có.

**Không làm**
- AI tự duyệt hay tự xuất bản (cách B, đã loại). **Người vẫn bấm duyệt.**
- AI tự sửa nội dung. Muốn sửa thì admin mở trình soạn như hiện nay.
- Soát bài đọc, bộ chủ đề hay khoá học. Lần này chỉ soát **ghi chú ngữ pháp**.
- Lưu kết quả soát lên máy chủ hay chia sẻ giữa các admin.

**Tuyệt đối tránh**
- Một mục bị coi là ✓ khi AI không trả lời về mục đó: lỗi, bị cắt, hay trả thiếu.
- Kết quả soát cũ dính vào một ghi chú đã sửa sau đó.
- Vượt giới hạn lượt AI mỗi ngày (mặc định 50) chỉ vì soát 80 mục.

## Cách làm

Đã cân nhắc:
- **A. AI soát, đánh dấu mục đáng ngờ (chủ dự án chọn).**
- B. AI tự duyệt và xuất bản. Không chọn: nội dung sai tới thẳng học viên, và việc xác nhận quyền đăng phải do người làm.
- C. Không làm gì, xuất bản hàng loạt luôn. Vẫn dùng được trong lúc chờ.

## Máy chủ: `ai-fill` thêm loại `grammar_review`

Theo khuôn của các loại sẵn có (`grammar_note`, `pinyin`, `questions`): hàm `parse…Request`, `build…Request`, `parse…Reply` trong một file, có test, và một nhánh trong `index.ts`. Mỗi lần gọi tốn **1 lượt AI**, như các loại khác.

- **Yêu cầu:** `{ kind: 'grammar_review', notes: [{ id, word, pinyin, title, pattern, explanation, examples: [{ zh, pinyin?, translation }] }] }`, với `title`, `explanation`, `translation` là chuỗi tiếng Việt. Từ **1 đến 10 ghi chú** mỗi lần; ngoài khoảng đó thì `bad_request`. Có giới hạn độ dài chữ mỗi trường, cùng mức với `grammar_note`.
- **Câu lệnh gửi AI** (tiếng Anh hoặc tiếng Việt, người làm chọn). AI là người soát giáo trình tiếng Trung cho người Việt mới học. Với mỗi ghi chú, AI kiểm tra:
  1. giải thích và mẫu câu có đúng với điểm ngữ pháp không;
  2. mỗi câu ví dụ có tự nhiên, đúng ngữ pháp, và có dùng đúng điểm ngữ pháp không;
  3. bản dịch tiếng Việt có khớp nghĩa câu không;
  4. pinyin có đúng không (nếu có);
  5. có gì gây hiểu nhầm cho người mới học không.

  Lỗi chính tả nhỏ hay cách diễn đạt khác mà vẫn đúng thì **không** tính là vấn đề.
- **Trả về:** `{ results: [{ id, ok: boolean, issues: string[] }] }`. `issues` gồm tối đa 3 câu ngắn bằng tiếng Việt; khi `ok: true` thì `issues` phải rỗng.
  - Bỏ các `id` không có trong yêu cầu.
  - Mục nào trong yêu cầu mà AI không trả lời thì **không có trong kết quả**. Phía admin coi mục đó là "chưa soát", không bao giờ là ✓.
  - Câu trả lời không đọc được thì báo lỗi như các loại khác (`provider_error`).
- Phải deploy lại `ai-fill` (`supabase functions deploy ai-fill`) **trước khi** admin bản mới lên.

## Admin: danh sách Chờ duyệt

Trang `ContentListPage` khi lọc trạng thái "Chờ duyệt", chỉ admin:

```
Chờ duyệt                 [AI soát ghi chú ngữ pháp (80)]
                          Đã soát 74/80 · ⚠ 6
[Chọn các mục AI thấy ổn (68)]  [Duyệt và xuất bản 68 mục]

 ☐ ⚠ Bổ ngữ kết quả 完    Câu ví dụ 2 không dùng 完 …
 ☐ ⚠ Câu chữ 把           Giải thích lẫn với 被
 ☑ ✓ Câu với 是
 ☑ ✓ Trợ từ 吗
 ☐ · Lượng từ 个           (chưa soát)
```

- **Nút "AI soát ghi chú ngữ pháp (n)":** n là số ghi chú ngữ pháp đang chờ duyệt mà **chưa có kết quả** cho phiên bản hiện tại.
  - Gửi theo **lô tối đa 10 ghi chú**, lần lượt, có thanh tiến độ "Đang soát k/n" và nút Dừng.
  - Lỗi một lô thì dừng, báo lỗi bằng toast (dùng `aiErrorMessage`), và giữ kết quả các lô đã xong.
  - Hết lượt AI trong ngày (`daily_limit`) cũng dừng, báo rõ.
- **Mỗi dòng ghi chú ngữ pháp** có nhãn:
  - **✓** "AI thấy ổn";
  - **⚠** "Nên xem lại", kèm các `issues` ngay dưới tên;
  - **·** "Chưa soát".

  Tên ghi chú vẫn là link tới trang xem lại như hiện nay.
- **Nút "Chọn các mục AI thấy ổn (k)":** tick mọi dòng ✓ và bỏ tick các dòng khác. Nút "Duyệt và xuất bản n mục" và hộp thoại sẵn có giữ nguyên.
- **Lưu kết quả:** trong `localStorage` của trình duyệt admin, theo **mã nội dung và `updated_at`**. Ghi chú bị sửa (đổi `updated_at`) thì kết quả cũ không còn áp dụng, và dòng hiện "Chưa soát". F5 không mất kết quả.
- Các loại nội dung khác trong danh sách Chờ duyệt không có nhãn và không được gửi soát.
- Chuỗi giao diện trong `admin/src/text.ts`.

## Ràng buộc

- Không thêm thư viện. Không đổi bảng hay migration.
- Mỗi lô là 1 lượt AI: 80 ghi chú thành 8 lượt.
- **Test:**
  - `grammar_review` trong `ai-fill`:
    - yêu cầu 0 hoặc 11 ghi chú thì `bad_request`;
    - câu trả lời có `id` lạ thì bỏ;
    - `ok: true` kèm issues thì issues bị bỏ;
    - AI trả thiếu mục thì mục đó không có trong kết quả;
    - trả lời hỏng thì `null`.
  - Admin:
    - chia lô 10;
    - lưu và đọc kết quả theo `id` và `updated_at`;
    - kết quả cũ không áp dụng sau khi sửa;
    - mục thiếu kết quả hiện "Chưa soát" và không được chọn bởi "Chọn các mục AI thấy ổn";
    - lỗi ở lô 2 thì giữ kết quả lô 1;
    - nút chỉ hiện cho admin và chỉ khi lọc Chờ duyệt.

## Các điểm đã chốt sau khi đọc thử (quyết định của người viết)

1. `ok: false` mà `issues` rỗng thì vẫn hiện **⚠**, với lý do chung "AI không nêu lý do". Không bao giờ hiện ✓.
2. Ghi chú thiếu chữ tiếng Việt vẫn được gửi soát; trường thiếu gửi là chuỗi rỗng.
3. Câu ví dụ của ghi chú không có pinyin riêng. Vì vậy mục kiểm tra 4 chỉ áp dụng cho pinyin của từ (`pinyin`) và của mẫu câu.
4. Chỉ soát ghi chú **đang chờ duyệt**. Việc gửi duyệt diễn ra trước khi soát, nên `updated_at` thay đổi lúc gửi duyệt không làm mất kết quả soát.

## Để người làm tự quyết

- Câu lệnh gửi AI viết bằng tiếng Anh hay tiếng Việt.
- `max_tokens` cho lượt soát (10 ghi chú × tối đa 3 câu mỗi ghi chú), lấy theo các loại sẵn có.
- Tên file và cách chia component.
- Khoá `localStorage` và định dạng lưu.
