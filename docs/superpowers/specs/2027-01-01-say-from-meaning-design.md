# Nói từ nghĩa: xem tiếng Việt, tự nói tiếng Trung hoặc tiếng Hàn

Ngày: 2027-01-01 · Trạng thái: chủ dự án cho phép thử TinyASR rồi làm luôn; các quyết định dưới đây là của người làm.

## Vì sao

App đã có bài đọc theo câu mẫu, nhưng chưa có bài nào bắt học viên tự nhớ ra câu rồi nói. Duolingo có dạng này. Trước đây không làm được vì bộ chấm phải biết trước câu; TinyASR (`research/2027-01-01-tinyasr.md`) cho biết học viên vừa nói gì, ngay trên máy.

## Thiết kế

- **Vào từ:** ô "Nói từ nghĩa" ở trang Luyện tập, cạnh "Luyện nói". 8 câu lấy ngẫu nhiên từ các bài đã học, chỉ câu có nghĩa.
- **Một câu:** hiện nghĩa. Nút "Gợi ý" mở dần từng từ. Bấm mic rồi nói; đọc xong tự dừng như bài Luyện đọc. "Xem câu mẫu" khi không nhớ.
- **So với câu mẫu theo âm, không kể thanh điệu và dấu câu:** 他/她 nghe như nhau, và bộ nhận dạng không chấm được thanh. Số viết bằng chữ số được đổi ra chữ.
- **Kết quả:**
  - Trùng: "Bạn nói đúng rồi!", câu mẫu hiện màu xanh, tiếng "ting".
  - Khác: hiện "Máy nghe được: …" và câu mẫu, những chữ đã nói đúng màu xanh. Không nói là sai, vì một nghĩa có nhiều cách nói: học viên tự bấm "Tôi nói đúng ý" hoặc "Nói lại".
- **Cuối buổi:** nói được mấy câu, và các câu nên xem lại kèm nút nghe.
- **Tính vào mục tiêu ngày và chuỗi ngày** (chủ dự án đồng ý 01/01): mỗi câu máy nghe được tính một lần; chỉ xem câu mẫu thì không. Không tính vào lịch ôn.
- **Bộ nhận dạng** tải một lần, khoảng 40 MB mỗi tiếng, khi học viên bấm đồng ý; lưu trong trình duyệt. Chưa tải thì vẫn xem nghĩa, gợi ý và câu mẫu được.
- Giọng không rời máy, không lưu bản ghi âm.

## Các cách đã cân nhắc

| Cách | Được | Mất |
|---|---|---|
| **TinyASR trên máy (chọn)** | Riêng tư, không tốn phí, chạy khi mất mạng | Tải 40 MB |
| Nhận dạng của trình duyệt | Không phải tải | Gửi giọng ra ngoài, không phải máy nào cũng có |
| Chấm bằng Pronunciada theo câu mẫu | Không tải thêm | Chỉ biết "giống câu mẫu hay không", không nói được máy nghe ra gì |

## Không làm

- Chấm thanh điệu trong bài này: hai bộ máy cùng lúc cần hơn 400 MB bộ nhớ.
- Nhờ AI chấm các cách nói khác câu mẫu.
- Dùng TinyASR làm chữ sáng cho tiếng Hàn: chế độ trực tiếp quá nặng cho điện thoại.

## Rủi ro

Mới thử bằng giọng máy. Người mới học nói chưa chuẩn có thể bị nghe thành câu khác; vì vậy bài không báo "sai".
