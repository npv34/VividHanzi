# Ôn tập theo năng lực: dạng bài theo điểm yếu và độ khó theo mức thuộc

Ngày: 2026-12-14 · Trạng thái: đã duyệt (14/12)

## Vì sao

Chủ dự án muốn (14/12): "AI sẽ đưa ra ôn tập phù hợp với năng lực, và cá nhân hoá học tập được". Bàn xong, chủ dự án đồng ý chia làm ba việc:
1. **Ôn theo điểm yếu và độ khó**, chạy bằng quy tắc, không cần AI. **Tài liệu này là việc 1.**
2. **AI viết nhận xét và gợi ý hằng tuần.** Làm sau, dựa trên việc 1.
3. **AI tạo bài ôn mới.** Để sau nữa.

**Hiện trạng:**
- **Cá nhân hoá theo từng từ đã có:** `pickDefinition` (`practice/session.ts`) chọn dạng bài cho mỗi từ với trọng số `1 / (1 + chuỗi đúng liên tiếp của kỹ năng đó ở từ này)`. Kỹ năng nào từ đó vừa sai thì hay được hỏi hơn.
- **Chưa có ba thứ:**
  - nhìn điểm yếu **chung** của học viên (ví dụ chỉ đúng 55% câu thanh điệu trên mọi từ);
  - **thang độ khó** theo mức thuộc của từ;
  - cho học viên **thấy** app đang cá nhân hoá.

## Mục tiêu, không làm, tuyệt đối tránh

**Mục tiêu**
- **Dạng bài theo điểm yếu chung:** khi chọn dạng bài, kỹ năng (nghĩa, pinyin, thanh điệu) có độ chính xác chung thấp được hỏi nhiều hơn, cộng thêm vào trọng số theo từng từ đang có.
- **Độ khó theo mức thuộc:** từ mới thuộc chỉ được hỏi dạng dễ, từ đã chắc mới được hỏi dạng khó.
- **Trang chủ hiện "Hôm nay tập trung: <kỹ năng> (đúng X%)"** khi có một kỹ năng yếu rõ ràng.
- **Áp dụng cho mọi phiên dùng `createSessionExercises`:** phiên ôn thường, Ôn nhanh, Từ khó.

**Không làm**
- Gọi AI. Việc này hoàn toàn chạy trên máy, offline được, và không gửi dữ liệu ra ngoài.
- Câu hỏi trong bài học (`LessonPlayer`): bài học theo giáo trình của giáo viên.
- Phiên chỉ một dạng bài (`?type=…`) và phiên luyện viết: người học đã tự chọn dạng.
- Cách chọn **từ** cho phiên (`selectSessionItems`, `selectQuickReview`) và lịch ôn.
- Đổi dữ liệu tiến độ đã lưu. Mọi thứ đều tính ra từ dữ liệu sẵn có.

**Tuyệt đối tránh**
- **Một kỹ năng biến mất khỏi phiên ôn.** Mọi dạng bài dựng được vẫn phải còn cơ hội xuất hiện, trừ khi bị chặn bởi độ khó.
- **Một từ không còn dạng bài nào để hỏi** vì bị chặn độ khó. Khi đó bỏ chặn cho từ ấy.
- **Kết luận "yếu" từ quá ít dữ liệu**, ví dụ 2 câu sai trên 3.

## Cách làm đã chọn: A, chỉnh cách chọn dạng bài và cho học viên thấy lý do

Chủ dự án chọn ngày 14/12.

Đã cân nhắc và không chọn **B. thêm một phiên riêng "Luyện điểm yếu"**: dễ làm, nhưng các phiên ôn khác vẫn không thay đổi, trong khi "phù hợp năng lực" nên áp dụng cho mọi lần ôn.

## Chi tiết

### 1. Độ chính xác chung theo kỹ năng

- **Nguồn số liệu:** `summarizeSkills(progress)` (`progress/skills.ts`) đã có `accuracy` và `answers` cho mỗi kỹ năng.
- **Ngưỡng đủ dữ liệu:** một kỹ năng chỉ được tính là có số liệu khi có từ **`MIN_SKILL_ANSWERS = 20`** câu trả lời trở lên. Chưa đủ thì kỹ năng đó trung tính. *(Mình tự quyết.)*
- **Hệ số kỹ năng:** `skillFactor(skill) = 1 + WEAKNESS_BOOST × (1 − accuracy)`, với **`WEAKNESS_BOOST = 2`**. *(Mình tự quyết.)*
  - Đúng 55% thì hệ số là 1,9. Đúng 95% thì hệ số là 1,1.
  - Kỹ năng chưa đủ dữ liệu có hệ số 1.
- **Trọng số mới trong `pickDefinition`:** `trọng số cũ × skillFactor(kỹ năng của dạng bài)`.
- **Kỹ năng `writing`** không thuộc phần này. Dạng viết vẫn được chọn theo `isWritingDue` như hiện nay.

### 2. Độ khó theo số lần từ đã được trả lời đúng

Không dùng `masteryLevel`, vì `masteryLevel` về 0 sau **mỗi** lần sai (`srs.ts`). Nếu dùng nó, từ khó (hay sai) sẽ luôn chỉ được hỏi dạng dễ, và từ vừa sai thanh sẽ không được hỏi lại thanh cho tới khi đúng hai lần liền. Như vậy ngược với mục đích luyện điểm yếu.

Thay vào đó, dùng **`timesCorrect` của từ** (tổng số lần đúng, không bao giờ giảm). *(Mình tự quyết, sau bước đọc thử.)*

| Bậc | Dạng bài | Được hỏi khi từ đã đúng |
|---|---|---|
| Dễ | `flashcard`, `meaning-choice`, `match-meaning` | mọi lúc |
| Vừa | `hanzi-choice`, `pinyin-choice`, `match-pinyin` | từ 1 lần |
| Khó | `tone-choice` | từ 2 lần |

- Từ chưa có bản ghi được tính là 0 lần.
- Với dạng nối (`match-*`), chỉ xét từ chính, không xét 3 từ nhiễu.
- **Lưới an toàn:** nếu sau khi chặn theo độ khó mà từ không còn dạng nào dựng được, thì dùng lại toàn bộ danh sách dạng dựng được, không chặn.
- Phiên chỉ một dạng bài (`definitions` có 1 phần tử) thì **không chặn**.

### 3. Dòng "Hôm nay tập trung" trên trang chủ

- Hàm thuần `focusSkill(progress, enabledTypes: readonly ExerciseType[]): { skill: RecognitionSkill; accuracy: number } | undefined`.
  - Trả về kỹ năng nhận biết (nghĩa, pinyin, thanh điệu) có độ chính xác thấp nhất, trong số các kỹ năng đủ `MIN_SKILL_ANSWERS` câu **và** đúng dưới **`FOCUS_BELOW = 0.8`**. *(Mình tự quyết.)*
  - **Bỏ qua kỹ năng không còn dạng bài nào được bật** trong Cài đặt (`settings.exerciseTypes`), để trang chủ không hiện "tập trung: Thanh điệu" khi học viên đã tắt mọi dạng thanh điệu. *(Mình tự quyết, sau bước đọc thử.)*
  - Không có kỹ năng nào như vậy thì trả về `undefined`.
- **Số liệu tính trên toàn bộ lịch sử**, như `summarizeSkills`, nên học viên đã tiến bộ thì dòng này vẫn hiện thêm một thời gian. Chấp nhận được cho việc 1. Việc 2 (AI nhận xét) có thể nhìn theo từng tuần.
- Tính `summarizeSkills` **một lần cho mỗi phiên**, không tính lại cho từng từ.
- **Cách hiện:** đặt trong phần `review` dùng chung của `CourseToday`, nên hiện ở cả ba nhánh (chưa có khoá, ngày đầu, học tiếp), ngay trên nút ôn tập. Nút "Ôn chữ viết sai" vẫn nằm cạnh nút ôn tập. *(Mình tự quyết.)*
  > Hôm nay tập trung: Thanh điệu (đúng 55%)
- Tên kỹ năng dùng chữ sẵn có trong i18n (trang Hồ sơ đã hiện tên các kỹ năng).
- **Chữ mới:** `today.focus`: "Hôm nay tập trung: {skill} (đúng {percent}%)" / "Today's focus: {skill} ({percent}% right)".
- Dòng này chỉ để thông báo, không có nút riêng. Bấm nút ôn tập thì phiên ôn đã tự nghiêng về kỹ năng đó.

## Kiểm tra

Có test thuần cho các phần sau:
- **`skillFactor`:**
  - dưới 20 câu thì hệ số là 1;
  - đúng 55% thì 1,9;
  - đúng 100% thì 1.
- **`pickDefinition`:**
  - với `random` cố định, kỹ năng yếu được chọn nhiều hơn;
  - mọi dạng vẫn có xác suất lớn hơn 0.
- **Chặn độ khó:**
  - từ mức 0 không nhận `tone-choice` hay `hanzi-choice`;
  - từ mức 2 thì nhận được;
  - lưới an toàn hoạt động khi chỉ còn dạng khó;
  - phiên một dạng bài không bị chặn.
- **`focusSkill`:**
  - trả về kỹ năng yếu nhất;
  - không trả gì khi các kỹ năng đều từ 80% trở lên hoặc chưa đủ 20 câu.
- **Test component `CourseToday`:** có dòng tập trung khi có kỹ năng yếu, không có khi không.

## Để người làm tự quyết

- Đặt hằng số và hàm mới ở đâu (`practice/session.ts` hay một file mới như `practice/adaptive.ts`).
- Cách đưa `progress` tới `pickDefinition`: hàm này đã nhận `progress`.
