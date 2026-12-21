# Bài khoá: câu hiện ra khi được nói

Ngày: 2026-12-11 · Trạng thái: đã duyệt (11/12)

## Vì sao

Chủ dự án dùng thử Bài khoá dạng khung chat và thấy **rất khó nhận ra ai đang nói**: cả bài hiện sẵn, chỉ khung đang đọc có viền màu. Chủ dự án muốn **câu nào chưa nói thì ẩn, nói tới mới hiện**, giống tin nhắn lần lượt hiện lên.

## Cách làm

Chỉ có một cách hợp lý: thêm trạng thái "đã hiện bao nhiêu câu" vào `DialogueView` (`src/features/lessons/components/DialogueView.tsx`). Phần đọc (`speakLines`, `onLine`, `onBoundary`), cách sắp xếp khung (`dialogueTurns`) và phần bấm từ xem nghĩa giữ nguyên.

Đã loại: chỉ làm mờ các câu chưa nói. Cả bài vẫn nằm trên màn hình nên vẫn khó theo, và người học vẫn đọc trước được.

## Thiết kế (chủ dự án duyệt)

- Lúc mở phần Bài khoá: **chưa câu nào hiện**. Có dòng `lesson.revealHint` ("Bấm Nghe từ đầu hoặc Câu tiếp để bắt đầu.").
- **"Nghe từ đầu"** (thay cho nút nghe cả bài hiện nay):
  - ẩn hết rồi đọc từ câu đầu;
  - máy bắt đầu đọc câu `i` thì hiện tới câu `i` (`shown = max(shown, i + 1)`), tô câu đó và cuộn tới;
  - bấm lần nữa thì dừng, các câu đã hiện vẫn giữ.
- **"Câu tiếp ›":** hiện thêm một câu và đọc câu đó nếu máy có giọng. Máy không có giọng thì chỉ hiện. Hiện hết rồi thì nút ẩn đi.
- **"Hiện cả bài":** hiện tất cả các câu. Hiện hết rồi thì nút ẩn đi.
- Câu còn ẩn không có trên màn hình. Dưới danh sách có dòng `lesson.linesLeft` ("Còn {n} câu").
- Câu đã hiện giữ mọi thứ hiện có: tên và màu người nói, nút 🔊 và 0.6×, bấm từ xem nghĩa, bản dịch, pinyin.
- Danh sách có `aria-live="polite"`, để trình đọc màn hình đọc câu vừa hiện.
- Nút "Tiếp tục" của bước học vẫn bấm được lúc nào cũng được, không bắt phải hiện hết.
  - **Sửa 21/12 (chủ dự án duyệt):** khi chưa hiện câu nào, nút này là nút phụ và ghi "Bỏ qua hội thoại".

**Không làm:** hiệu ứng gõ chữ, ảnh đại diện, tự chuyển câu theo thời gian khi máy không có giọng.

**Test:**
- Lúc đầu không có câu nào.
- "Câu tiếp" hiện 1 câu và gọi `speakLines` với đúng câu đó.
- "Nghe từ đầu" rồi `onLine(1)` thì hiện 2 câu, câu thứ 2 có `aria-current`.
- Bấm "Nghe từ đầu" lần nữa thì dừng, số câu đã hiện giữ nguyên.
- "Hiện cả bài" hiện đủ, và hai nút "Câu tiếp" và "Hiện cả bài" biến mất.
- Máy không có giọng: "Câu tiếp" vẫn hiện câu, không gọi đọc.
- Dòng "Còn n câu" đúng số.
