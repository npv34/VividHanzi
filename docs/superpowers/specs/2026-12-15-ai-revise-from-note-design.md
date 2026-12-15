# AI sửa khoá theo ghi chú của người duyệt

Ngày: 2026-12-15 · Trạng thái: chủ dự án đã duyệt.

## Vì sao

Khi một khoá bị trả về, "AI hoàn thiện khoá" chỉ điền chỗ trống và không đọc ghi chú. Người soạn phải tự tìm từng chỗ trong ghi chú rồi sửa tay. Ghi chú thường dài, vì có thể chép từ kết quả AI soát của cả khoá.

## Mục tiêu

- Từ ghi chú của người duyệt, AI đề xuất từng chỗ sửa cụ thể: câu cũ, câu mới, lý do.
- Người soạn chọn từng chỗ để áp dụng. Không có gì thay đổi nếu họ chưa chọn.
- Ý nào trong ghi chú AI không xử lý được thì nói rõ, để người soạn sửa tay.

## Không làm đợt này

- Ngữ pháp, bài đọc, bộ từ: làm sau khi khoá học chạy tốt.
- Thêm hay bỏ câu, từ, câu hỏi. Dựng lại hội thoại còn thiếu: đã có "Dựng lại từ PDF".
- Tự chạy khi khoá bị trả về, hoặc đưa vào "AI hoàn thiện khoá".

## Không được phép

- **Sửa mà người soạn không thấy.** Lần soát thật đầu tiên, 5/10 lý do AI nêu là báo sai, và ghi chú có thể chép từ đó.
- Sửa chỗ ngoài những gì ghi chú nói tới.
- Áp dụng đề xuất lên nội dung đã đổi từ lúc hỏi AI.
- Xoá ghi chú hay tự gửi duyệt.

## Cách làm đã cân nhắc

1. **AI trả về danh sách chỗ sửa (đề xuất chọn).** Mỗi ô của bài có mã riêng, AI chỉ được trả mã đã gửi kèm giá trị mới. Dễ so sánh, dễ kiểm tra, sai một chỗ không ảnh hưởng chỗ khác.
2. AI viết lại cả bài. Đơn giản hơn phía máy chủ, nhưng có thể đổi ngầm những câu đang đúng, và người soạn phải đọc lại cả bài.
3. Chỉ đưa người soạn tới đúng chỗ ghi chú nói, không có AI. An toàn và rẻ nhất, nhưng vẫn phải sửa tay hết.

## Người soạn thấy gì

Dưới ghi chú của người duyệt trên trang soạn khoá có nút **"AI đề xuất sửa theo ghi chú"**.

1. **Chọn bài.** Dòng ghi chú bắt đầu bằng tên bài (dạng AI soát tạo ra) thì bài đó được chọn sẵn. Dòng không rõ bài nào thì người soạn tự chọn. Hiện số lượt AI trước khi chạy.
2. **Xem đề xuất.** Gom theo bài. Không có chỗ nào được chọn sẵn.

   ```
   Hội thoại 1: Lần đầu gặp gỡ
   [ ] Câu mẫu 6, tiếng Trung
       cũ:  他李贵。
       mới: 他叫李贵。
       Thiếu động từ 叫.

   AI không sửa được
   - "Bài 13 chưa có hội thoại": cần dựng lại từ PDF
   ```
3. **Áp dụng n chỗ đã chọn.** Lưu vào bản nháp. Ghi chú vẫn còn tới khi gửi duyệt lại.

## AI sửa được những ô nào

| Ô | Kiểm tra trước khi hiện |
|---|---|
| Tên bài, nghĩa của từ, bản dịch của câu | không rỗng, trong giới hạn độ dài |
| Câu hỏi: đề, lựa chọn, đáp án đúng | đáp án là một trong các lựa chọn, không có hai lựa chọn giống nhau |
| Câu tiếng Trung (câu mẫu, hội thoại) | có chữ Hán; máy tách từ và ghi pinyin lại bằng bộ có sẵn, nghĩa riêng của từ nào còn thì giữ |
| Tách từ, pinyin và nghĩa từng từ của một câu | ghép lại đúng câu cũ, mỗi từ đúng số âm tiết theo quy tắc hiện có |

Tên khoá, mô tả và tên chương không có trong danh sách, vì ngắn và dễ sửa tay. *(Claude)*

## Quyết định khác *(Claude)*

- **Một lượt AI cho mỗi bài**, gồm ghi chú liên quan và các ô của bài. Bài quá dài được chia như AI soát. Tính vào giới hạn hằng ngày.
- Máy chủ (`ai-fill`) có thêm một loại yêu cầu, giới hạn kích thước từng trường, và bỏ mọi mã AI tự nghĩ ra.
- Ghi chú là chữ do người khác viết: prompt coi nó là dữ liệu, và AI chỉ sửa được các ô đã gửi.
- Khi áp dụng, ô nào đã khác lúc hỏi thì bỏ qua và báo lại.
- Đề xuất chỉ có trong phiên đang mở, không lưu.

## Triển khai

Cần deploy `ai-fill` trước khi trang admin mới lên. Không đổi database.

## Đo thành công

Chạy trên ghi chú thật của Tiếng Trung Sơ Cấp 1: các lỗi thật đã biết được đề xuất đúng, và đếm số đề xuất sai. Nếu quá một nửa đề xuất là sai thì dừng lại xem prompt trước khi cho giáo viên dùng.
