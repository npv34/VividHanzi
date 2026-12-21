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

**Khi app chưa biết chắc** (khoá chỉ dẫn đường, không phải bảo mật, nên thà mở nhầm còn hơn khoá nhầm; khoá không có khoá trước thì không bao giờ phải chờ):
- Đang tải tài khoản, danh sách lớp, hoặc lần đồng bộ đầu tiên trên máy mới: hiện "đang tải", chưa hiện khoá. Quá 10 giây thì mở.
- Đồng bộ lần đầu bị lỗi, hoặc mất phiên đăng nhập mà máy vẫn giữ dữ liệu của tài khoản (mất mạng, phiên hết hạn; chỉ đăng xuất mới xoá): không khoá gì.
- Danh sách lớp tải một lần, dùng chung cho cả app; quá 10 giây không có trả lời thì tính là lỗi. Tải lại khi học viên quay lại app, có mạng lại, mở thẻ Lớp học, vào hoặc rời lớp. Tải lại bị lỗi thì giữ danh sách cũ.
- Trong lúc chờ, các gợi ý (Trang chủ, thẻ lớn ở trang Khoá học, nút sau khoá nhập môn) bỏ qua khoá có thể sẽ bị khoá.

**Đang ở trong khoá thì không bị khoá ngang:** đã vào được thì trang vẫn mở tới khi học viên rời trang hoặc sang khoá khác, kể cả khi làm trượt phần đầu tiên hay khoá vừa được thêm khoá trước. Rời ra rồi vào lại thì có thể bị khoá; chấp nhận điều này.

**Khoá bị khoá mà mới chỉ bấm bắt đầu** (chưa học phần nào): Trang chủ coi như chưa học, vẫn hiện nút cho người mới. Nhận xét hằng tuần cũng không chỉ tới bài của khoá đang bị khoá.

**Trang soạn khoá:** khi danh sách khoá đang tải hoặc tải lỗi, dưới ô chọn khoá trước có một dòng báo.

**Các cách khác đã cân nhắc:** bài kiểm tra để vượt cả khoá (cần bài kiểm tra mới, xếp lớp hiện chỉ hỏi khoảng 15 câu); không có ngoại lệ nào (người đã có trình độ bị giữ lại).

**Không làm:** nhiều khoá trước, chặn ở máy chủ (đây là lộ trình học, không phải bảo mật), nút sang khoá kế tiếp khi học xong.

**Sửa 21/12 (chủ dự án duyệt):** riêng bài **xếp lớp** mở được dù khoá đang bị khoá, vì nếu không, người đã biết tiếng không có đường vào. Trang chủ và màn khoá có nút tới bài này. Qua được ít nhất một chương thì khoá mở; không qua chương nào thì khoá vẫn khoá và app chỉ tới khoá cần học trước.
