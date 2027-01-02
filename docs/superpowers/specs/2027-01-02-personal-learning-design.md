# Học theo từng người: lịch ôn FSRS, câu vừa sức, từ cũ trong bài mới

Ngày: 2027-01-02 · Trạng thái: chủ dự án đồng ý làm cả bốn phần; các con số dưới đây là của người làm.

**Vì sao:** lịch ôn cũ (Leitner) cho mọi từ cùng một nhịp, và sai một lần là về vạch đầu. Trả lời đúng nhiều lần trong một buổi cũng bị tính là đã nhớ lâu.

Tất cả chạy trên máy học viên, không gọi AI.

## 1. Lịch ôn (`src/features/srs/srs.ts`)
- FSRS-6, bộ tham số mặc định: https://github.com/open-spaced-repetition/awesome-fsrs/wiki/The-Algorithm. Mỗi từ có độ bền trí nhớ (số ngày tới khi khả năng nhớ còn 90%) và độ khó.
- Ôn khi khả năng nhớ còn 90%. Ít nhất 1 ngày, nhiều nhất 180 ngày. Trả lời sai: ôn lại trong ngày, độ bền giảm chứ không về 0.
- Chỉ có đúng hoặc sai, ứng với "good" và "again" của FSRS.
- `masteryLevel` vẫn còn, tính từ số ngày chờ (1, 3, 7, 14, 30), nên "đã thuộc" vẫn là từ 14 ngày trở lên.
- Tiến độ cũ giữ nguyên. Từ chưa có `memory` thì suy ra ở lần trả lời tiếp theo: độ bền từ cấp cũ, độ khó từ tỉ lệ sai.

## 2. Câu vừa sức (`practice/adaptive.ts`)
- Xét các ngày gần nhất cho đủ 20 câu, tối đa 7 ngày, theo ngôn ngữ đang học.
- Đúng trên 90%: dạng khó mở sớm hơn một lần đúng và ra nhiều gấp đôi. Đúng dưới 70%: mở muộn hơn hai lần đúng và ra còn một nửa.
- Tính lúc tạo buổi ôn, không đổi giữa buổi.

## 3. Từ cũ trong bài mới (`lessons/oldWords.ts`)
- Phần từ vựng thêm tối đa 3 câu (mỗi 4 bước một câu) về từ đã đến hạn, từ dễ quên nhất trước.
- Id các từ được lưu cùng vị trí bài đang học, để mở lại đúng bài đó.

## 4. Đo (`activity[ngày].recall`)
- Mỗi lần gặp lại một từ sau ít nhất một ngày, lưu: có nhớ không, và thuật toán dự tính khả năng nhớ bao nhiêu.
- Trang thống kê hiện cả hai con số trong 30 ngày, khi có từ 20 lượt trở lên. Hai số gần nhau nghĩa là lịch ôn đúng.

**Không làm:** tự chỉnh tham số theo từng người (cần vài trăm lượt ôn mỗi người; đã có số đo để quyết định sau); độ khó trong bài học của khoá.
