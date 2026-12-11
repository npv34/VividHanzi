# Lộ trình cải tiến app người học (sau đợt giao diện 10/12)

Ngày: 2026-12-11 · Trạng thái: chủ dự án đã duyệt thứ tự và các quyết định.

## Vì sao

Chủ dự án thấy trang chủ quá nhiều thông tin. Khi so với SuperChinese, còn thiếu bốn thứ: trang chủ gọn, ôn nhanh mỗi ngày, thứ tự cố định trong bài, và chấm phát âm. Đợt giao diện ngày 10/12 (`2026-12-10-learner-ui-design.md`) đã làm xong lộ trình dạng nút, thẻ Học tiếp, phản hồi và tổng kết. Lộ trình này tiếp nối đợt đó.

## Các đợt, làm theo thứ tự

Mỗi đợt có spec và kế hoạch riêng. Làm xong đợt nào là dùng được ngay đợt đó.

### A. Trang chủ gọn (việc nhỏ)
Spec: `2026-12-11-home-cleanup-design.md`.
- Trang chủ còn 3 khối: Học tiếp, Hôm nay (mục tiêu ngày + ôn), Từ của ngày một dòng.
- Bộ từ của tôi chuyển hết sang tab Học, không giữ lại trên trang chủ (chủ dự án quyết định).
- Mục tiêu ngày hiện thêm ở đầu trang lộ trình khoá.

### A2. Offline và mở nhanh (việc vừa)
Chủ dự án thêm đợt này ngày 11/12, sau khi đánh giá app trên điện thoại.
- **Vì sao:**
  - App chưa có service worker, nên mất mạng là không mở được, kể cả khi đã cài lên màn hình chính. Spec khoá học 08/12 đã hứa làm phần này ngay sau.
  - Lần mở đầu phải tải khoảng 400 KB nén (khoảng 1,3 MB JS) trước khi hiện trang. Bộ dữ liệu 228 KB nén đang được nạp ngay từ đầu.
- **Phạm vi:**
  - Service worker lưu sẵn mã app, bộ dữ liệu, hình từ và khoá học đã xuất bản, để học được khi mất mạng.
  - Bộ dữ liệu không chặn lần hiện trang đầu tiên.
  - Khi có bản mới, báo cho người học.
- **Chưa làm:**
  - Nhắc học bằng web push: cần phần máy chủ.
  - Tải trước nét chữ của mọi chữ.

### B. Ôn nhanh mỗi ngày (việc vừa)
- Một phiên khoảng 3 phút (khoảng 10 câu). Chọn từ đến hạn trước, sau đó đến từ vừa trả lời sai.
- Dùng các dạng bài tập và lịch ôn SRS sẵn có.
- Nút "Ôn ngay" trên trang chủ dẫn vào phiên này. Cuối phiên dùng màn tổng kết của bài học.
- Chưa làm: báo cáo mức thành thạo, ôn theo chủ đề tự chọn.

### C. Thứ tự cố định trong mỗi phần bài (việc vừa)
- Giữ cách chia bài thành các phần, mỗi phần tối đa 8 từ (`2026-12-10-lesson-parts-design.md`). Mã phần và tiến độ không đổi.
- Trong mỗi phần, các bước xếp theo khối: Từ vựng → Ngữ pháp → Hội thoại → Kiểm tra nhanh.
- Kiểm tra nhanh **không bấm giờ** (chủ dự án quyết định). Khối này trộn lại các câu đã gặp trong phần.
- Thanh tiến độ trong bài hiện tên khối đang học.

### D. Luyện nói, chấm phát âm (việc lớn, là "dự án 3")
**Kết quả làm thử (11/12, Chrome máy tính, giọng máy đọc qua loa vào mic, 10 câu HSK 1–2):**
- **Đọc đúng:** 10/10 câu được nhận dạng đúng hoàn toàn.
- **Đọc sai thanh một âm tiết:** 8/9 câu vẫn ra câu gốc, vì máy tự sửa (ví dụ đọc 和茶 hé chá vẫn ra 喝茶). Máy chỉ "nghe ra" lỗi khi bản sai thành một câu khác có nghĩa: 买 mǎi → 卖 mài ra đúng 卖.
- **Kết luận:**
  - Nhận dạng giọng nói của trình duyệt **không dùng để chấm thanh điệu được**.
  - Nhận dạng giọng nói của trình duyệt **dùng được để kiểm tra "máy có hiểu câu không"**. Người chưa học tiếng Trung tự đọc thì các câu dài bị nghe ra câu khác hẳn.

**Hướng đã chọn (chủ dự án đồng ý ngày 11/12):**
- **Nấc 1, không tốn tiền:** thêm bài tập "Nói câu này" vào khối Hội thoại.
  - Người học nghe mẫu, ghi âm giọng mình, rồi nghe lại xen kẽ với mẫu.
  - Nếu trình duyệt có nhận dạng giọng nói thì hiện thêm dòng "Máy hiểu: …". Dòng này ghi rõ là không chấm thanh điệu.
- **Nấc 2, cần tìm hiểu trước:** dịch vụ chấm phát âm chuyên dụng (Azure Pronunciation Assessment và các dịch vụ khác). Cần xem chấm thanh điệu đến mức nào, giá ra sao, và cách gọi qua Supabase Edge Function. Chủ dự án sẽ quyết định có trả tiền hay không.
- Giọng đọc thu sẵn trên máy chủ là việc riêng.

## Không làm

- Bảng xếp hạng, thẻ sưu tầm, xu ảo, phòng chat (spec khoá học 08/12 đã loại).
- Paywall.
- Gộp trang Tiến độ vào Hồ sơ: vẫn là việc nhỏ đang chờ, không nằm trong đợt A.
