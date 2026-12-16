# Khoá học phải học xong khoá trước

Ngày: 2026-12-16 · Trạng thái: chủ dự án đã duyệt (16/12)

**Vì sao:** chủ dự án muốn học viên học đúng lộ trình: muốn học khoá 2 phải xong khoá 1.

**Chủ dự án chốt:**
- Khi soạn khoá, chọn một khoá phải học xong trước, hoặc để trống.
- Học viên được xếp vào lớp có khoá đó thì khoá tự mở (phương án A).

**Cách làm:** `CourseContent.requires?: string` là slug của khoá trước, nằm trong nội dung khoá nên đi qua duyệt và xuất bản như cũ. Không đổi database. App học viên tự tính khoá có bị khoá không.

**Khoá mở khi có một trong các điều sau:**
- không có khoá trước, hoặc khoá trước không còn xuất bản;
- khoá trước đã học xong (`continueLesson` không còn gì, nên không tính Luyện nói và bài giảng không bắt buộc);
- học viên đã học ít nhất một phần của khoá này, hoặc đang học dở;
- khoá nằm trong lớp của học viên;
- đang đăng nhập mà không tải được danh sách lớp (mất mạng), vì khi đó không biết học viên có được xếp lớp hay không;
- các khoá đòi lẫn nhau thành vòng.

**Học viên thấy:** khoá bị khoá vẫn nằm trong danh sách, có ổ khoá, tên khoá cần học và nút tới khoá đó. Mở bằng đường dẫn trực tiếp (trang khoá, bài, xếp lớp, kiểm tra vượt bài) cũng ra màn này. Trang chủ và nút sau khoá nhập môn không gợi ý khoá đang bị khoá.

**Các cách khác đã cân nhắc:** bài kiểm tra để vượt cả khoá (cần bài kiểm tra mới, xếp lớp hiện chỉ hỏi khoảng 15 câu); không có ngoại lệ nào (người đã có trình độ bị giữ lại).

**Không làm:** nhiều khoá trước, chặn ở máy chủ (đây là lộ trình học, không phải bảo mật), nút sang khoá kế tiếp khi học xong.
