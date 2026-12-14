# Luyện viết: theo bài đang học và ôn chữ viết sai

Ngày: 2026-12-14 · Trạng thái: đã duyệt (14/12)

## Vì sao

Chủ dự án muốn học viên (14/12):
1. **tập viết đúng bài đang học trên lớp**;
2. **ôn lại những từ đã viết sai**, chỉ tính lỗi khi viết, không tính lỗi ở các dạng bài khác.

App đã có gần đủ phần luyện viết, nhưng học viên không dùng được hai việc trên:
- **Bảng viết** (`WritingPad`, dùng Hanzi Writer): xem nét chạy mẫu, tô theo, rồi viết lại theo trí nhớ. Có nút Gợi ý và "Viết giúp tôi".
- **Chấm điểm** (`gradeWriting`): dựa vào mức trợ giúp đã dùng.
- **Lịch ôn viết riêng** (`ProgressData.writing`).
- **Trang "Luyện viết"** (`/study/practice?focus=writing`, `WritingPractice` trong `PracticePage.tsx`): chỉ lấy những từ đã đọc được (`masteryLevel ≥ 1`), ưu tiên từ đến hạn ôn viết. Hiện **không có nút nào trên giao diện dẫn tới trang này**.

## Mục tiêu, không làm, tuyệt đối tránh

**Mục tiêu**
- **Trang danh sách phần của bài** (`LessonOverviewPage`) có nút **"✍ Luyện viết bài này (n từ)"**. Nút mở một buổi viết gồm các từ của bài.
- **Trang chủ** có nút **"Ôn chữ viết sai (n)"**, đặt cạnh nút ôn tập trong `CourseToday`. Nút chỉ hiện khi n > 0 và mở một buổi viết gồm các từ viết sai.
- Cả hai buổi chạy bằng cơ chế luyện viết hiện có. Kết quả ghi vào lịch ôn viết như bây giờ.

**Không làm**
- Thêm một phần mới vào danh sách phần của bài. Bước viết một từ có sẵn trong mỗi phần từ vựng (`WritingExercise inLesson`) vẫn giữ nguyên. Thêm phần mới sẽ đổi cách tính "xong bài" và bảng tiến độ của giáo viên.
- Tính cả lỗi ở các dạng bài khác (chọn nghĩa, nghe chọn chữ…) vào "chữ viết sai". Những lỗi đó đã có "Ôn từ khó".
- Giáo viên giao bài viết, hoặc giáo viên xem kết quả viết.
- Đổi cách viết, cách chấm hay bảng viết.

**Tuyệt đối tránh**
- Mất hoặc làm hỏng tiến độ đã lưu, kể cả khi đồng bộ với một máy đang chạy bản app cũ.
- Bắt học viên phải viết chữ chưa từng học mà không có bước dạy trước.

## Cách làm đã chọn: mở rộng trang "Luyện viết" (cách A, chủ dự án chọn 14/12)

Trang `/study/practice` nhận thêm hai nguồn từ:
- `?focus=writing&course=<slug>&lesson=<mã bài>`: các từ của một bài;
- `?focus=writing-mistakes`: các từ viết sai.

`?focus=writing` không kèm tham số thì vẫn chạy như cũ.

**Đã cân nhắc và không chọn:**
- **B. Làm thành một "phần" mới của bài, chạy bằng `LessonStepView`.** Mỗi phần có trạng thái xong hay chưa và được tính vào tiến độ khoá. Một phần không bắt buộc sẽ làm rối cách tính đó. Nút "Ôn chữ viết sai" vẫn phải làm riêng, nên sẽ có hai chỗ chạy luyện viết.
- **C. Viết một trang luyện viết mới.** Sẽ lặp lại gần hết phần đã có.

## Buổi viết theo bài

- **"Bài"** ở đây là một bài trên lộ trình khoá, tức một `LessonGroup`, gồm tất cả các phần của bài đó. Tham số `lesson` là mã của nhóm (`group.id`), chính là mã bài trong đường dẫn của trang danh sách phần.
- **Từ lấy vào:** các từ (`words`, là `StudyItemId`) của mọi phần trong bài, giữ thứ tự xuất hiện, bỏ trùng.
  - Chỉ lấy từ toàn chữ Hán và tối đa 4 chữ (`MAX_WRITING_LENGTH`), như `canWrite`.
  - **Không** bắt điều kiện đã thuộc mặt chữ (`WRITING_MIN_LEVEL`), vì học viên đang học chính bài này.
  - Từ phải có nghĩa để làm đề, như `canWrite`.
- **Số từ:** tất cả các từ của bài, theo thứ tự trong bài, không giới hạn bằng `sessionSize`, và **không xáo trộn**. *(Mình tự quyết: học viên chọn luyện cả bài.)*
- **Viết sai trong buổi theo bài** thì làm như phiên luyện viết hiện có (`PracticeSession`), không thêm gì. Nút "Làm lại" dựng lại đúng danh sách cũ, cùng thứ tự, không chạy cách chọn theo hạn ôn của `selectWritingItems`. Vì vậy cần một hàm chọn từ riêng.
- **Chữ chưa từng được dạy** được dạy trước như hiện nay (`getCharactersToTeach`): xem nét chạy mẫu, tô theo, rồi viết theo trí nhớ.
- **Nút trên trang bài** ghi số từ sẽ viết. Bài không có từ nào viết được thì không hiện nút.
- **Bài chưa mở khoá cũng luyện viết được** (chủ dự án chốt 14/12): trên lớp có thể đã dạy tới bài mà trong app học viên chưa mở.
  - Trên lộ trình (`CoursePage`), nút tròn của bài chưa mở vẫn hiện ổ khoá, nhưng giờ là liên kết tới trang của bài, thay cho `div aria-disabled`. Trình đọc màn hình vẫn đọc "chưa mở".
  - Trang của bài chưa mở (`LessonOverviewPage`) vẫn hiện như hiện nay: "Bài này chưa mở", các phần đều khoá. Trang có thêm nút "Luyện viết bài này".
  - Thứ tự học trong app không đổi: các phần của bài chưa mở vẫn không vào được.
- **Thoát:** quay về trang trước (`useExitSession`), tức trang bài.

## Buổi ôn chữ viết sai

- **Từ viết sai:** từ có **lần viết gần nhất bị chấm chưa đạt**, ở bất kỳ chỗ nào có viết:
  - trang luyện viết: chấm bằng `gradeWriting`, tức sai khi cần "Viết giúp tôi" hoặc sai một nét từ 3 lần trở lên;
  - bước viết trong bài: chấm dễ hơn, chỉ sai khi bấm "Viết giúp tôi".
  - Viết đạt một lần ở bất kỳ chỗ nào thì từ ra khỏi danh sách.
  - Viết đạt ở lượt làm lại ngay trong buổi (retry) **không** đưa từ ra khỏi danh sách; chỉ lần viết đầu (không phải lượt làm lại) mới tính. Viết sai ở lượt làm lại vẫn ghi là sai. *(Quyết định sau lần review cuối: buổi học hỏi lại từ sai cho tới khi đúng, nên nếu không thì danh sách gần như luôn trống.)*
  - Kết quả được ghi ngay trong `recordWritingAnswer`, nơi mọi lần viết đều đi qua. *(Mình tự quyết: một nơi ghi duy nhất, không phân biệt nguồn.)*
- **Lọc:** toàn chữ Hán, tối đa 4 chữ, có nghĩa. **Không** bắt điều kiện đã thuộc mặt chữ (`masteryLevel ≥ 1`), vì từ viết sai trong bài có thể chưa thuộc mặt chữ. *(Mình tự quyết.)*
- **Thứ tự:** từ sai nhiều lần nhất lên trước (`timesWrong` của bản ghi viết). Tối đa `sessionSize` từ một buổi.
- **Lưu kết quả lần viết gần nhất:** hiện bản ghi viết (`ItemProgress` trong `ProgressData.writing`) chỉ đếm tổng số lần đúng và sai, không cho biết lần gần nhất đúng hay sai. Cần lưu thêm thông tin này. Yêu cầu:
  - qua được bước kiểm tra khi đọc từ máy (`isItemProgress` trong `progress/storage.ts`);
  - không mất khi gộp dữ liệu đồng bộ (`sync/merge.ts`). Hai máy cùng có bản ghi thì theo bản ghi có `lastReviewedAt` mới hơn, như cách gộp hiện tại;
  - bản ghi cũ chưa có thông tin này thì **không** tính là viết sai. *(Mình tự quyết: không suy đoán từ dữ liệu cũ.)*
  - Máy chạy bản app cũ ghi một lần viết thì bản ghi mới mất thông tin này (`answeredRecord` dựng lại bản ghi), và từ đó không còn bị tính là viết sai. Như vậy là an toàn, không mất tiến độ. *(Mình tự quyết.)*
  - **Nên dùng trường mới** trên bản ghi viết. Không nên dùng `skills.writing`, vì kiểu `skills` không có `writing` và `summarizeSkills` đọc kỹ năng viết từ chỗ khác.
- **Nút trên trang chủ:** "Ôn chữ viết sai (n)", đặt trong `CourseToday` cạnh nút ôn tập, chỉ hiện khi n > 0.
  - Nút hiện **cả khi không có gì đến hạn ôn**. Các nhánh của `CourseToday` đang trả về `null` hoặc chỉ hiện nút ôn tập phải tính cả nút này. *(Mình tự quyết.)*
  - **n** đếm từ dữ liệu tiến độ: lần gần nhất viết sai, toàn chữ Hán, tối đa 4 chữ. Không cần tải từ điển ở trang chủ. Những từ này đều đã từng được viết nên đã có nghĩa, vì vậy n khớp với số từ trong buổi ôn. *(Mình tự quyết.)*
- **Danh sách rỗng** (ví dụ vừa ôn xong): trang hiện "Không còn chữ viết sai nào." kèm nút về trang chủ.

## Dữ liệu chữ

Từ của bài có thể chưa được tải vào từ điển. `WritingPractice` đã dùng `LoadEntries` cho trường hợp này, nên dùng lại như vậy. Nội dung khoá lấy bằng `usePublishedCourses`, sau đó `findGroup(course, lesson)`.

## Chữ hiển thị (tiếng Việt, kèm bản tiếng Anh tương ứng)

- `lessonOverview.practiceWriting`: "Luyện viết bài này ({n} từ)"
- `today.writingMistakes`: "Ôn chữ viết sai ({n})"
- `practice.writingMistakesTitle`: "Ôn chữ viết sai"
- `practice.writingMistakesEmpty`: "Không còn chữ viết sai nào."
- `practice.writingLessonTitle`: "Luyện viết: {lesson}"

## Để người làm tự quyết

- Lưu kết quả lần viết gần nhất bằng trường mới, hay ghi kỹ năng `writing` vào `skills` của bản ghi viết.
- Cách tách code chọn từ (ví dụ `selectLessonWritingItems`, `getWritingMistakes` trong `practice/writing.ts`).
- Khoá hoặc bài trong tham số không tồn tại thì hiện trang "Không tìm thấy" sẵn có hay một thông báo riêng.

## Kiểm tra

- Có test cho việc chọn từ:
  - thứ tự theo bài, bỏ trùng, bỏ từ quá 4 chữ;
  - từ chưa thuộc mặt chữ vẫn được lấy;
  - từ viết sai: sai rồi đúng thì ra khỏi danh sách, bản ghi cũ không bị tính.
- Có test cho việc lưu, đọc lại và gộp dữ liệu có kết quả lần viết gần nhất.
- Có test cho hai nút: số từ đúng, nút ẩn khi n = 0, đường dẫn đúng.
