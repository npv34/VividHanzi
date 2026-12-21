# Giảng viên AI giảng từng ví dụ, đọc tới đâu tô xanh tới đó

Ngày: 2026-12-16 · Trạng thái: chủ dự án đã duyệt (16/12) · Sửa tiếp `2026-12-16-ai-lecture-design.md`

## Vì sao

Giảng viên chỉ đọc lời giảng rồi dừng: các chữ ví dụ không được giải thích, học viên phải tự bấm nghe. Chủ dự án muốn bài giảng có diễn giải chi tiết và đọc mẫu từng chữ, đọc tới chữ nào thì chữ đó có nền xanh.

## Dữ liệu

`LectureExample` thêm `note?: LocalizedText`: lời giảng của ví dụ đó, tối đa 400 ký tự mỗi ngôn ngữ. Không có thì bỏ trường. Không bắt buộc, nên database không cần đổi.

## Trình tự giảng của một khối `say`

1. Lời giảng (`text`).
2. Với từng ví dụ: đọc mẫu `zh` → đọc `note`, không có thì đọc nghĩa → đọc mẫu `zh` lần nữa ở tốc độ chậm (`SLOW_RATE`).

- Chữ Hán nằm trong lời giảng hay `note` thì giọng tiếng Trung đọc, phần còn lại giọng tiếng Việt đọc.
- Chỉ đọc chữ tiếng Việt và chữ Hán. Học viên chọn tiếng Anh thì chỉ nghe đọc mẫu.
- Máy thiếu giọng nào thì bỏ các đoạn của giọng đó, đoạn còn lại vẫn đọc.
- Tự bắt đầu khi vào khối nếu đang bật giọng giảng. Trang vừa mở lại thì đọc ở lần chạm đầu tiên, như hiện nay.

## Màn hình

- (**Sửa 21/12, chủ dự án duyệt:** nền đỏ nhạt thay cho nền xanh, vì xanh là màu của câu đúng và thanh 3.) Đang đọc tới từ nào thì từ đó có **nền xanh**, trong lời giảng, `note` và chữ Hán của ví dụ. Giọng không báo vị trí thì tô cả đoạn đang đọc. Không chỉ dùng màu: ví dụ đang giảng có thêm khung.
- Ví dụ đang giảng tự cuộn vào tầm nhìn.
- `note` hiện thành chữ dưới ví dụ.
- Một nút chính: đang giảng là **Dừng**; dừng giữa chừng là **Nghe tiếp** (từ đầu đoạn đang dở); xong là **Giảng lại**. Nút bật/tắt giọng giữ như cũ.
- Bấm nghe một ví dụ, ghi âm, hỏi giảng viên, bấm Tiếp tục hoặc thoát thì giảng viên dừng ngay và không tự đọc tiếp.
- "Tiếp tục" luôn bấm được, không phải nghe hết.
- Ước lượng thời gian: 1 phút mỗi khối bài giảng (trước là 0,5).

## Trang quản trị

- Mỗi ví dụ có ô "Lời giảng" tiếng Việt và tiếng Anh. Trang duyệt và AI soát nội dung đều thấy phần này.
- AI soạn nháp viết `note` cho mọi ví dụ: 1–3 câu, giải thích nghĩa, cách đọc hoặc mẹo nhớ. Cần deploy lại `ai-fill`.
- "Hỏi giảng viên" gửi kèm `note` của khối đang xem.

## Không làm

Giọng thuê ngoài, ghi âm giọng người, tự chuyển sang khối sau khi giảng xong, giảng trong câu đố.
