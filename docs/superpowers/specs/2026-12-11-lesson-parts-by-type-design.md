# Bài học chia phần theo loại, người học tự chọn phần

Ngày: 2026-12-11 · Trạng thái: đã duyệt (11/12)

## Vì sao

Chủ dự án muốn **học viên chọn học từng phần riêng**, giống SuperChinese. Ở SuperChinese, bấm một bài thì mở trang của bài, liệt kê các phần Từ vựng 1, Từ vựng 2, Ngữ pháp, Bài khoá, Bài kiểm tra, Luyện nói. Mỗi phần có điểm % và dấu ✓, bấm phần nào cũng được.

**App hiện nay:**
- Bài trên 8 từ được chia thành các phần `<id>~k` (`src/features/courses/lessonParts.ts`, spec `2026-12-10-lesson-parts-design.md`). Mỗi phần **trộn đủ loại**: Từ vựng → Ngữ pháp → Hội thoại → Kiểm tra nhanh, và hội thoại, câu hỏi, ngữ pháp dồn vào phần cuối.
- Bấm nút tròn trên lộ trình thì vào thẳng phần đang học.
- Người học không chọn được "chỉ ôn ngữ pháp" hay "chỉ đọc lại bài khoá", và không thấy điểm từng phần.

## Mục tiêu, không làm, tuyệt đối tránh

**Mục tiêu**
- Mỗi bài có các phần **theo loại**, người học tự chọn phần.
- Có **trang bài** liệt kê các phần, mỗi phần kèm điểm % và trạng thái xong.
- **Bài xong khi mọi phần bắt buộc xong** (chủ dự án chốt 11/12). Bài xong thì mở khoá bài sau trên lộ trình.

**Không làm**
- Giáo viên tự chia phần trong admin (cách C, đã loại).
- Thời lượng ước tính, điểm năng lượng, ảnh minh hoạ của bài, danh sách người đã học.
- Luyện nói với AI.
- Đổi dữ liệu khoá hay trình soạn admin. Việc chia phần vẫn chỉ diễn ra trong app người học.

**Tuyệt đối tránh**
- **Mất tiến độ đã có.** Khoá "Tiếng Trung Sơ Cấp 1" (`tieng-trung-so-cap-1`) đã xuất bản: 14 bài, bài nào cũng trên 8 từ (nhiều nhất 32), 13 bài có hội thoại, cả 14 bài có ngữ pháp. Có thể đã có học viên có tiến độ theo mã cũ.
- Bài nào đã xong trước đây thì sau thay đổi vẫn phải là xong.
- Mở khoá được bài sau mà chưa xong các phần bắt buộc, trừ khi qua kiểm tra vượt hoặc kiểm tra xếp lớp như hiện nay.

## Cách làm

Đã cân nhắc:
- **A. Vẫn là "bài con", nhưng chia theo loại (chủ dự án chọn).** Giữ nguyên cơ chế hiện nay: mỗi phần là một `LessonContent` có mã `<id>~<phần>`. Lộ trình, tiến độ, Học tiếp, kiểm tra vượt và xếp lớp đều đang chạy theo các mã này. Phần dựng bước (`buildLessonSteps`) đã tự bỏ qua những gì một phần không có.
- B. Giữ các phần trộn như cũ, và trang bài chỉ là lối vào theo loại (lọc bước theo `section`). Không chọn: phải lưu tiến độ theo loại bên cạnh tiến độ theo phần, hai thứ chồng nhau và dễ lệch.
- C. Giáo viên tự chia phần trong admin. Không chọn: phải đổi dữ liệu khoá, trình soạn và bước nhập PDF.

## Các phần của một bài

Áp dụng cho **mọi bài**, kể cả bài từ 8 từ trở xuống. `splitLesson` không còn giữ bài ngắn nguyên vẹn.

| Mã | Tên (vi / en) | Nội dung | Có khi | Bắt buộc |
|---|---|---|---|---|
| `~v1`, `~v2`… | Từ vựng 1, 2… / Vocabulary 1, 2… | các từ, tối đa 8 từ mỗi phần, chia đều như `splitLesson` hiện nay; kèm câu mẫu mà mọi từ của bài trong câu đã được giới thiệu ở phần này hoặc phần trước | bài có từ | có |
| `~g` | Ngữ pháp / Grammar | ghi chú ngữ pháp và câu điền chỗ trống (`blank`) | bài có `grammar` | có |
| `~d` | Bài khoá / Text | hội thoại và câu hỏi đọc hiểu | bài có `dialogue` | có |
| `~t` | Kiểm tra / Review | câu hỏi có chấm điểm trên cả bài, không có thẻ giới thiệu | bài đủ câu theo `canTestOut` (tính từ nội dung, không theo máy) | có |
| `~s` | Luyện nói / Speaking | bước "Nói câu này" cho tối đa 5 câu mẫu có chữ Hán | bài có câu mẫu **và** máy ghi âm được | **không** |

- Thứ tự trên trang bài: Từ vựng → Ngữ pháp → Bài khoá → Kiểm tra → Luyện nói.
- Tên bài con, ví dụ để hiện trên thẻ Học tiếp: `<tên bài> · <tên phần>`.
- Câu mẫu không thuộc phần Từ vựng nào, vì không có từ nào của bài, thì đi theo `~v1`.
- **Câu hỏi đọc hiểu mà bài không có hội thoại:** không hiện, như hiện nay.
- **Bài 13 không có hội thoại:** không có phần `~d`.
- **Luyện nói không bắt buộc:** có máy không ghi âm được, và việc này không chấm điểm.
- Phần Kiểm tra thay cho "Kiểm tra nhanh" ở cuối mỗi phần hiện nay. Khối `check` bỏ khỏi các phần Từ vựng.

## Trang bài (mới)

Đường dẫn: `/courses/:courseSlug/lessons/:lessonId`, với `lessonId` là mã bài **không có** hậu tố `~`. Đường dẫn chạy một phần là `/courses/:courseSlug/lessons/:lessonId~v1`, như hiện nay.

```
← Khoá: Tiếng Trung Sơ Cấp 1
Bài 3 · Giới thiệu bản thân
[████████░░░░] 3/5 phần

 Từ vựng 1   你, 好, 我, 叫            88% ✓
 Từ vựng 2   是, 学生, 工程师           —
 Ngữ pháp    Câu với 是                 —
 Bài khoá    Hội thoại · 12 câu          —
 Kiểm tra    Ôn lại cả bài               —
 Luyện nói   Không tính vào tiến độ      —
           [ Học tiếp: Từ vựng 2 ]
           Kiểm tra vượt
```

- **Mỗi dòng là một link** gồm tên phần và một dòng phụ:
  - Từ vựng: chữ Hán của các từ, tối đa khoảng 6 chữ rồi "…".
  - Ngữ pháp: tên ghi chú đầu tiên.
  - Bài khoá: số câu của hội thoại.
  - Kiểm tra: "Ôn lại cả bài".
  - Luyện nói: "Không tính vào tiến độ".
- Bên phải mỗi dòng là điểm % (lấy `score` của phần, làm tròn) và dấu ✓ khi phần đã xong.
- Thanh tiến độ đếm số phần **bắt buộc** đã xong.
- Nút **"Học tiếp: <phần>"** mở phần bắt buộc đầu tiên chưa xong. Khi mọi phần đã xong thì không có nút này.
- Bài đang khoá: trang vẫn mở được, nhưng các dòng chỉ là chữ, không bấm được, kèm dòng "Học xong bài trước để mở bài này". Hiện nay bài khoá không có link, nên trang này chỉ mở được bằng URL.
- Link "Kiểm tra vượt" giữ như hiện nay, dùng `canTestOut` trên cả bài.

## Lộ trình, tiến độ, điều hướng

- **Nút tròn trên lộ trình** mở trang bài. Thẻ "Học tiếp" trên trang khoá và trên trang chủ (`ContinueCard`) vẫn mở thẳng phần cần học.
- **Trạng thái:**
  - Một bài **mở** khi: là bài đầu tiên, hoặc bài trước đã xong, hoặc có một bài sau đã xong (do xếp lớp). Đây đúng là quy tắc của `lessonStatus` hiện nay, nhưng áp dụng theo **bài** thay vì theo phần.
  - Trong một bài đã mở, **mọi phần đều mở**.
  - Một bài **xong** khi mọi phần bắt buộc đã xong.
- `continueLesson`:
  - Nếu phần đang học dở (`current`) chưa xong, mở tiếp phần đó.
  - Nếu không, mở phần bắt buộc đầu tiên chưa xong của bài mở đầu tiên chưa xong.
- **Học xong một phần,** nút "Tiếp" ở màn tổng kết đi tới phần bắt buộc kế tiếp chưa xong **trong cùng bài**. Nếu bài đã xong thì nút đó mở trang bài của bài sau. Nút "Thoát" về trang bài.
- **Đếm tiến độ khoá** (`courseProgress`) và các vạch trên thẻ Học tiếp: chỉ đếm phần bắt buộc.
- **Kiểm tra vượt:** qua thì đánh dấu xong mọi phần bắt buộc của bài.
- **Kiểm tra xếp lớp:** đánh dấu xong mọi phần bắt buộc của các bài được tính là đã biết.
- **Điểm:** dùng `LessonDone.score` như hiện nay. Học lại một phần đã xong thì giữ điểm cao nhất, như `mergeLesson`.

## Giữ tiến độ cũ

Tiến độ lưu theo mã phần, trong `hanzivocab.courses` và được đồng bộ. Sau thay đổi:
- **Coi bài cũ là đã xong** khi:
  - bài trên 8 từ: đã có mọi mã cũ `<id>~1` … `<id>~n` mà cách chia cũ tạo ra;
  - bài ngắn: đã có mã `<id>`.

  Khi đó coi **mọi phần bắt buộc** của bài là xong, với điểm và thời điểm lấy từ mã cũ: điểm thấp nhất, thời điểm muộn nhất.
- **Bài cũ mới xong một phần** (một số mã `~k`): không tính. Người học học lại các phần mới của bài đó. Chấp nhận được, vì khoá mới xuất bản.
- **Phần đang học dở có mã cũ:** bỏ qua (dấu vân tay đã khác).
- **Không xoá mã cũ** khỏi dữ liệu lưu, để đồng bộ giữa máy cũ và máy mới vẫn gộp đúng.
- **Cách làm** (chuyển một lần khi tải, hay tính lúc đọc) để người làm quyết định. Kết quả phải như trên và có test.

## Ràng buộc

- Không thêm thư viện. Chuỗi mới có trong `src/i18n/vi.ts` và `en.ts`.
- Không đổi định dạng `CourseContent` và không đổi admin.
- Nút bấm cao tối thiểu 44 px. Giao diện sáng và tối đều đúng. Mỗi dòng phần là link có tên đọc được, ví dụ "Từ vựng 1, 88%, đã xong".
- **Test:**
  - `splitLesson`: đủ các phần theo bảng trên; câu mẫu đi đúng phần Từ vựng; bài không có ngữ pháp hay hội thoại thì không có phần đó; bài ngắn cũng có `~v1`.
  - Trạng thái mở, khoá, xong theo bài, có tính đến Luyện nói không bắt buộc.
  - Giữ tiến độ cũ: bài cũ đã xong vẫn xong; bài cũ xong một phần thì không tính.
  - Trang bài: các phần, %, ✓, nút Học tiếp, bài khoá.
  - Màn tổng kết đi tới phần kế tiếp.
  - Kiểm tra vượt và xếp lớp đánh dấu mọi phần bắt buộc.

## Các điểm đã chốt sau khi đọc thử (quyết định của người viết, chủ dự án xem lại)

1. **Phần bắt buộc chỉ tính từ nội dung bài, không phụ thuộc máy.** Có phần `~t` hay không dựa trên `canTestOut`, không dựa trên `quizSteps`, vì `quizSteps` còn tuỳ máy có giọng đọc và từ điển. Nhờ vậy, sau khi đồng bộ, mọi máy thấy cùng một danh sách phần bắt buộc. Riêng phần Luyện nói tuỳ máy, nhưng không bắt buộc.
2. **Chỉ phần Từ vựng đưa từ vào lịch ôn** (`introduceItem`), và màn tổng kết chỉ đếm "từ mới" ở phần Từ vựng. Các phần Ngữ pháp, Bài khoá, Kiểm tra cần danh sách từ để dựng câu hỏi, nhưng không đưa từ vào lịch ôn, và tổng kết không ghi "32 từ mới".
3. **Đường dẫn:**
   - `/lessons/:lessonId` có `~` thì chạy phần; không có `~` thì mở trang bài.
   - Kiểm tra vượt dùng mã bài: `/lessons/:lessonId/test`.
   - Đường dẫn kiểm tra vượt cũ có mã phần (`~k`) thì chuyển về mã bài.

## Để người làm tự quyết

- Tên hàm và file. Nên gom phần định nghĩa loại phần, gồm tên, thứ tự và bắt buộc hay không, vào một chỗ.
- Cách đánh dấu loại của một phần khi dựng bước: theo hậu tố mã, hay thêm trường vào bài con. Phần Kiểm tra và Luyện nói cần dựng bước riêng; phần Kiểm tra có thể dựa trên `quizSteps`.
- Số câu của phần Kiểm tra, khoảng 10 như `TEST_OUT_QUESTIONS`.
- Cách giữ tiến độ cũ (xem mục trên).
