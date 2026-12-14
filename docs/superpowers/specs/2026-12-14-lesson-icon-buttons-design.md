# Màn học: nút icon thay cho chữ Nghe và Ghi âm

Ngày: 2026-12-14 · Trạng thái: đã duyệt (14/12) · Việc nhỏ

## Vì sao

Chủ dự án gửi 3 ảnh tham khảo và muốn các nút Nghe và Ghi âm dùng icon thay cho chữ, để màn học gọn hơn.

## Làm gì

- **Bước "Nói câu này" (`SpeakStep`):** các nút chỉ còn icon, hình tròn.
  - **Ghi âm:** icon micro, nút to nhất.
  - **Dừng:** nút đỏ, icon vuông. Dưới nút có dòng nhỏ "Đang ghi âm… nhấn để dừng", vì chỉ nhìn icon thì khó biết máy có đang ghi hay không.
  - **Nghe giọng tôi:** icon ▶.
  - **Mẫu rồi tôi:** icon loa kèm ▶.
- **Bài khoá (`DialogueView`):** nút "Nghe từ đầu/Dừng nghe" chỉ còn icon loa hoặc ■.
- **Chữ cũ vẫn giữ** trong `aria-label` và `title`. Trình đọc màn hình và các test tìm nút theo tên vẫn dùng được.

## Cách làm

Chỉ có một cách hợp lý: tự vẽ icon bằng SVG theo kiểu `SpeakerIcon`, đặt trong `src/features/speech/icons.tsx`.

Không thêm thư viện icon: dự án chưa dùng thư viện nào, mà chỉ cần 3 icon.

## Không làm

- Trang chi tiết từ trong từ điển.
- Cách ghi âm và chấm thanh điệu.
- Bố cục khác trong 3 ảnh tham khảo: ảnh lớn, từ loại, thanh 4 nút.
- Không chép hình, màu hay icon của app trong ảnh.
