# Học bảng chữ cái tiếng Hàn

Ngày: 2027-01-01 · Trạng thái: chủ dự án yêu cầu làm; các quyết định dưới đây là của người làm.

**Vì sao:** người mới học tiếng Hàn chưa đọc được chữ thì không học được bài nào. App đã có dữ liệu nét và chấm viết Hangul, nhưng chưa có chỗ dạy chữ cái.

**Thiết kế**
- Mục "Bảng chữ cái tiếng Hàn" ở trang Luyện tập, hiện ngay cả khi chưa học bài nào. Chỉ có khi học tiếng Hàn.
- 8 nhóm, 40 chữ: 5 nhóm đầu là 14 phụ âm và 10 nguyên âm cơ bản, 3 nhóm sau là nguyên âm ghép và phụ âm căng. Nguyên âm trước, để các nhóm sau ghép được âm tiết. Mọi nhóm đều mở sẵn, vì nhiều học viên đã biết vài chữ.
- Mỗi nhóm: từng chữ (cách đọc kiểu Latinh, gợi ý cho người Việt, nghe trong một âm tiết, thứ tự nét) → tô chữ có chấm nét, bỏ qua được → một câu hỏi cho mỗi chữ → 4 câu nhận âm tiết chỉ gồm chữ đã học. Câu sai được hỏi lại tới khi đúng.
- ㅐ/ㅔ, ㅒ/ㅖ, ㅙ/ㅚ/ㅞ ngày nay đọc gần như nhau, nên không bao giờ là hai lựa chọn trong cùng một câu hỏi.
- Không có giọng tiếng Hàn trên máy thì các câu nghe đổi thành câu đọc.
- Câu trả lời đầu tính vào mục tiêu ngày. Nhóm đã xong lưu trong tiến độ khoá học dưới tên `~hangul`, nên đồng bộ giữa các máy mà không đổi cơ sở dữ liệu. Chữ cái không vào lịch ôn từ vựng.

**Không làm:** phụ âm cuối (받침) và biến âm khi nối chữ: nên là đợt sau; bắt buộc học xong bảng chữ cái mới được vào khoá.

**Cần giáo viên tiếng Hàn xem lại:** 40 dòng gợi ý cách đọc trong `src/features/hangul/hangul.ts` (ví dụ "ㅓ như o trong lo").

## Bổ sung ngày 2027-01-02 (chủ dự án yêu cầu làm cả bốn)
- **Vào khoá học:** trong khoá nhập môn tiếng Hàn, bài đầu tiên có bài giảng nhắc đủ các chữ của một nhóm thì được thêm phần "Luyện chữ" của nhóm đó, ngay sau bài giảng (`splitCourse`). Giáo viên không phải làm gì. Học ở khoá hay ở trang bảng chữ cái đều tính cho cả hai. Bài đã học xong trước đó vẫn là xong.
- **Mức thuộc từng chữ** 0–4 (`ProgressData.letters`, không bắt buộc): đúng tăng 1, sai giảm 2, chỉ tính lần trả lời đầu. Đồng bộ giữ bản mới nhất của từng chữ. "Luyện chữ yếu" lấy 8 chữ thuộc kém nhất; chữ đã thuộc quay lại sau 14 ngày.
- **Ghép âm tiết và nối cặp**; nối nhầm thì chữ bị nhầm hạ mức, nhưng không phải nối lại cả bài.
- **Nhóm phụ âm cuối** (7 âm), viết trong dữ liệu là "-ㄱ". Huy hiệu bảng chữ cái vẫn tính 40 chữ.
