# Ôn tập theo lỗi thật: sổ câu sai

Ngày: 2026-12-16 · Trạng thái: chủ dự án đã duyệt (16/12) · Tiếp theo `2026-12-14-adaptive-review-design.md`

## Vì sao

Chủ dự án muốn ôn tập dựa vào điểm yếu thật của người học, ví dụ các câu hay sai. Hiện nay:
- câu sai ở dạng bài của bài học (nghe chọn chữ, nhìn hình chọn chữ, xếp câu, điền từ, đọc hiểu) và câu đố của giảng viên AI **không được ghi lại**: `LessonStepView` chỉ ghi kết quả của bước `practice` và `writing`;
- Ôn nhanh chỉ hỏi từng từ;
- từ hay sai đứng sau mọi từ đến hạn, nên dễ bị đẩy khỏi phiên 10 câu.

## Sổ câu sai

`ProgressData` thêm `mistakes`: mỗi mục là một câu từng trả lời sai. Sổ chỉ ghi **câu nào** (khoá, bài, dạng, chữ của câu hoặc của đề), số lần sai và ngày, không chép nội dung. Khi ôn, câu hỏi được dựng lại từ khoá học đang xuất bản, hoặc từ điển với câu về một từ. Câu đã bị sửa hoặc gỡ thì bỏ qua.

**Ghi khi nào**
- Chỉ trong bài học và bài giảng có lưu tiến độ, và trong phiên ôn. Không ghi ở xem thử, xếp lớp, kiểm tra vượt bài.
- Chỉ lần trả lời **đầu tiên** trong buổi. Làm lại cuối buổi không tính là đã thuộc.
- Câu `practice` và `writing` giữ cách ghi theo từ như hiện nay, không vào sổ.

**Rời sổ khi** đúng ở lần đầu trong **hai ngày khác nhau** (giờ máy) kể từ lần sai gần nhất. Sai lại thì tính từ đầu. Làm lại bài học mà đúng cũng được tính.

**Đồng bộ:** gộp theo từng câu, bản thay đổi sau thắng. Câu đã rời sổ vẫn giữ dấu để thiết bị khác không đưa nó trở lại. Xoá tiến độ thì xoá cả sổ. Tối đa 300 mục, bỏ mục đã rời sổ cũ nhất trước. Dữ liệu cũ không có `mistakes` đọc như sổ trống.

## Phiên Ôn nhanh (nút Ôn tập ở trang chủ)

10 câu, chọn theo suất:

| Suất | Nguồn |
|---|---|
| 5 | Câu trong sổ, trừ câu hôm nay đã trả lời đúng. Sai nhiều trước, rồi sai gần đây |
| 3 | Từ hay sai (`getDifficultItems`), trừ từ hôm nay đã trả lời đúng |
| 2 | Từ đến lịch ôn, chờ lâu nhất trước |

Nguồn nào thiếu thì suất còn lại chia cho từ đến lịch, rồi câu trong sổ, rồi từ hay sai, rồi từ sắp đến lịch như hiện nay. Mỗi từ xuất hiện một lần. Thứ tự trong phiên được trộn.

- Câu trong sổ giữ nguyên dạng đã sai, đáp án đổi thứ tự. Câu nghe tự phát như trong bài học.
- Đọc hiểu kèm hội thoại của bài, gập sẵn, mở ra xem lại được.
- Máy không có giọng tiếng Trung thì bỏ câu nghe, không tính là sai.
- Câu sai trong phiên được hỏi lại cuối phiên như hiện nay. Trả lời vẫn tính vào mục tiêu ngày và chuỗi ngày.
- Không có gì để ôn thì như hiện nay. Nút Ôn tập cũng hiện khi trong sổ có câu cần ôn dù chưa có từ nào.

## Trang chủ

Dòng tập trung nêu tối đa hai điểm yếu. Trước hết là nhóm có từ 2 câu cần ôn trở lên (trong sổ, hôm nay chưa trả lời đúng, máy này hỏi được), nhiều nhất trước: **Nghe**, **Ngữ pháp** (kèm chữ hay sai nhất, ví dụ "Ngữ pháp 了"), **Xếp câu**, **Đọc hiểu**. Còn chỗ thì thêm kỹ năng của `focusSkill` như hiện nay. Không có gì thì không hiện.

## Không làm

*(Sửa 21/12, chủ dự án duyệt: trang Sổ lỗi `/study/mistakes` liệt kê sổ câu sai và từ hay sai. Sổ vẫn không lưu đáp án người học đã chọn.)*

Trang liệt kê sổ câu sai, AI tạo câu mới, giáo viên xem sổ của học viên, đổi lịch ôn từ, lấy lại lỗi đã làm trước khi có bản này.
