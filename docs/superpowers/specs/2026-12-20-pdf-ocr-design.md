# OCR cho PDF giáo trình bản scan

Ngày: 2026-12-20 · Trạng thái: chủ dự án đã duyệt (20/12)

**Vì sao:** giáo trình tiếng Hàn trung tâm có (ví dụ "Tiếng Hàn Tổng hợp – Sơ cấp 1", 378 trang) là bản scan, không có lớp chữ, nên admin không import được.

## Chủ dự án chốt
- OCR ngay trong trình duyệt bằng tesseract.js. Miễn phí, và file không rời khỏi máy.
- **Hai lượt** (theo bản thử ngày 20/12):
  - lượt 1 nhận dạng Hàn + Việt, chạy trên **cả cuốn** để dựng dàn ý; tiến trình được lưu lại để chạy tiếp được;
  - lượt 2 chỉ nhận dạng tiếng Hàn, chạy trên các trang của từng bài khi dựng bài đó;
  - AI ghép hai lượt: chữ Hàn lấy từ lượt 2, tiếng Việt lấy từ lượt 1.
- **Hộp thoại "Nhập từ PDF" hiện rõ từng bước** hệ thống đang làm và kết quả của mỗi bước: đọc file → nhận dạng chữ (nếu là bản scan) → dựng dàn ý → dựng bài.
- Bài dựng từ bản scan có ghi chú "cần kiểm tra kỹ" cho giáo viên.

## Cách làm
- **Gói OCR:**
  - worker và lõi WebAssembly của tesseract.js được đóng gói cùng admin, vì CSP chỉ cho chạy script cùng nguồn;
  - dữ liệu nhận dạng tải từ cdn.jsdelivr (CSP `connect-src` đã cho phép).
- **Ngôn ngữ OCR theo khóa:**
  - tiếng Hàn: lượt 1 là `kor+vie`, lượt 2 là `kor`;
  - tiếng Trung: lượt 1 là `chi_sim+vie`, lượt 2 là `chi_sim`.
- **Lưu kết quả lượt 1:** lưu trong localStorage theo dấu vân tay của file (giống bản ghi import). Mở lại thì chạy tiếp từ trang chưa làm.
- **Không đổi:** PDF có lớp chữ vẫn đi đúng luồng cũ.

## Không làm
- OCR trên server hoặc dịch vụ cloud.
- Sửa bố cục bảng biểu (để AI và giáo viên lo).
