# Màn luyện phát âm theo ảnh thiết kế

Ngày: 2026-12-20 · Trạng thái: chủ dự án đã duyệt (20/12)

**Vì sao:** chủ dự án gửi ảnh thiết kế và muốn màn luyện phát âm trông giống như vậy.

**Áp dụng cho:** cả ba chỗ dùng `PronunciationPractice`: giới thiệu từ mới (IntroStep), bước Luyện nói câu (SpeakStep) và ví dụ trong bài giảng (LectureStep).

## Chủ dự án chốt
- **Thẻ từ/câu:**
  - pinyin, rồi dưới pinyin là nhãn thanh điệu cho từng âm tiết ("Thanh 1"…"Thanh 4", "Thanh nhẹ"); chỉ hiện khi có pinyin;
  - nghĩa;
  - ba nút ngang hàng: Nghe, 0.6×, Ẩn Pinyin. "Ẩn Pinyin" ẩn cả pinyin lẫn nhãn thanh điệu, chỉ cho màn đang mở và không lưu lại.
- **Ô kết quả:**
  - tiêu đề một dòng: "✓ Chính xác · Đúng thanh điệu" khi đúng;
  - hàng "Mẫu ▶ | Bạn ▶" kèm điểm %, lấy từ `prob` mà bộ chấm trả về cho cả câu;
  - chip từng chữ có ✓/✗, luôn hiện, kể cả với từ đơn;
  - khi sai, giữ các dòng "nghe thành…", mẹo sửa và link "Để sau".
- **Bỏ nút "so sánh"** của bước Luyện nói. Mẫu và Bạn là hai nút riêng.
- **Nút thu âm:**
  - một nút mic tròn lớn ở giữa, dưới ô kết quả;
  - trong lúc thu có vòng tiến trình chạy hết trong thời gian thu tối đa (15 giây);
  - dòng chữ dưới nút: "Nhấn để nói", và sau khi có kết quả là "Nhấn để thu lại";
  - nút này thay cho "Thử lại" và "Đọc lại", và giữ đúng các tên đó cho trình đọc màn hình.
- **Không đổi:** cách chấm điểm, nút "Tiếp tục" ở thanh dưới, thông báo trực tiếp (live region).

## Các phương án đã cân nhắc
Chỉ có một cách hợp lý: sửa giao diện của các component hiện có. Viết lại màn mới sẽ đụng tới việc thu âm và chấm điểm, những phần chủ dự án không yêu cầu đổi.
