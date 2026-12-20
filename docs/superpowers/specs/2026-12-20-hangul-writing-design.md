# Luyện viết Hangul (dữ liệu nét tự làm)

## Vì sao
App chỉ dạy viết chữ Hán (Hanzi Writer + hanzi-writer-data); bộ dữ liệu đó không có Hangul, nên khoá tiếng Hàn không có thứ tự nét hay bài tập viết. Người dùng chọn hướng A: tự làm dữ liệu nét Hangul và dùng lại công cụ sẵn có.

## Thiết kế
- `src/features/dictionary/hangulStrokes.ts`: đường đi (median) từng nét của 14 phụ âm, 14 nguyên âm đơn, vẽ tay theo thứ tự viết chuẩn; phụ âm đôi, phụ âm cuối đôi và nguyên âm ghép ghép từ chữ đơn; khối âm tiết (U+AC00–D7A3) đặt phụ âm đầu / nguyên âm / phụ âm cuối theo kiểu nguyên âm (dọc, ngang, ghép) và có hay không phụ âm cuối. Nét được đổi sang khung Hanzi Writer (x 0–1024, y 900→−124) và có viền độ dày cố định; vòng tròn ㅇ là hình vành khuyên.
- `loadStrokes` trả dữ liệu Hangul ngay (không tải mạng), nên `StrokeOrder` và `WritingPad` dùng được cho chữ Hàn.
- Luyện viết: `isWritable`/`lessonWritingIds` chấp nhận từ viết bằng khối Hangul (tối đa 4 khối, không dấu cách); bài học tiếng Hàn có bước tập viết (và bước đọc theo, vì đã chấm được tiếng Hàn); gói tiếng Hàn có `writing` (bài tập và ô "Luyện viết" với ký hiệu 쓰).
- Bài giảng: giáo viên bật "hiện cách viết ví dụ đầu" cho một chữ cái hoặc một khối Hangul; AI soạn bài giảng tiếng Hàn được dùng `strokes` (cần deploy `ai-fill`).

## Đã kiểm
Hiển thị 40 chữ cái và khối mẫu; Hanzi Writer thật: hoạt hình 한, bài viết 가 (nét sai bị báo, đúng thứ tự thì xong) và 꽃 (7 nét).

## Không làm
Hình chữ theo phông in; thứ tự nét riêng của từng phụ âm đôi (ㅃ viết hai ㅂ lần lượt).
