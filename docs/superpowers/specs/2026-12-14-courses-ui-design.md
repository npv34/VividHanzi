# Làm lại giao diện phần Khóa học (3 màn)

Ngày: 2026-12-14 · Trạng thái: đã duyệt (14/12)

## Vì sao

Chủ dự án gửi ảnh màn danh sách khoá trên điện thoại (14/12): "hiện tại đang hiển thị không ổn, chưa tối ưu".

**Màn danh sách khoá hiện tại có các vấn đề:**
- mỗi khoá là một khối chữ to, không có thanh tiến độ và không có nút bấm;
- mô tả khoá trùng tên khoá ("Tiếng Trung Sơ cấp II" lặp lại);
- nửa dưới màn hình bỏ trống;
- học viên phải mở khoá ra mới biết mình đang học tới đâu.

**Tham khảo:** chủ dự án gửi case study LiuLi Talk trên Behance. Chỉ lấy **cách sắp xếp**, không lấy linh vật, màu hay hình ảnh của họ:
- trên cùng là một thẻ lớn cho bài đang học: tiến độ và một nút bấm chính;
- danh sách "Bài tiếp theo", bài chưa mở có ổ khoá;
- mục "Trong bài này" liệt kê từng phần kèm số lượng và thời gian ước tính;
- lộ trình có nhãn "Bạn đang ở đây".

**Chủ dự án chốt (14/12):**
- làm lại **cả ba màn** cho đồng bộ: danh sách khoá, lộ trình khoá, trang một bài;
- **giữ bộ giao diện của app**;
- viết bản thiết kế luôn, không cần bản mẫu trước.

## Mục tiêu, không làm, tuyệt đối tránh

**Mục tiêu**
- Mở bất kỳ màn nào trong ba màn đều thấy ngay **đang học tới đâu** và **bấm vào đâu để học tiếp**.
- Ba màn dùng chung một kiểu thẻ, cùng thanh tiến độ, cùng cách hiện ổ khoá và cùng nút chính.
- Gọn trên điện thoại 375px, không có khoảng trống vô ích.

**Không làm**
- Đổi màu thương hiệu, phông chữ, chế độ tối. Thêm linh vật hay hình minh hoạ.
- Đổi đường dẫn, dữ liệu tiến độ, cách mở khoá bài, kiểm tra xếp lớp, kiểm tra vượt bài.
- Đổi màn học bên trong bài, trang chủ hay thẻ "Học tiếp" ở trang chủ.
- Thêm dữ liệu mới lên máy chủ.

**Tuyệt đối tránh**
- Mất lối vào đang có: kiểm tra xếp lớp, kiểm tra vượt bài, luyện viết bài, mục tiêu hằng ngày, chuỗi ngày học, khoá của lớp.
- Học viên dùng trình đọc màn hình không biết bài nào xong, bài nào đang học, bài nào chưa mở.
- Ước tính thời gian sai một cách lố, ví dụ "1 phút" cho một bài 20 từ.

## Cách làm

Chỉ có một cách hợp lý: **giữ bộ giao diện** (`Card`, `ProgressBar`, `ButtonLink`, màu và chữ hiện có), **chỉ sắp xếp lại bố cục** của ba trang.

Không chọn đổi sang phong cách của tham khảo (nền xanh, linh vật): phần Khóa học sẽ khác hẳn phần còn lại của app, và không nên chép nhận diện của sản phẩm khác.

**Phần dùng chung**, đặt trong `src/features/courses/components/`:
- **`CourseProgressLine`:** thanh tiến độ kèm chữ "x/y bài" hoặc "x/y phần".
- **`LessonRow`:** một dòng bài hoặc phần, gồm biểu tượng trạng thái (✓ xong, ▶ đang học, ○ chưa học, 🔒 chưa mở), tên, dòng phụ và số lượng ở bên phải. Toàn dòng là liên kết khi mở được. Trạng thái luôn có chữ cho trình đọc màn hình.
- **`useActiveCourse({ fallbackToFirst })`:** lấy logic chọn khoá đang học từ `ContinueCard`.
  - Logic thật: khoá học gần nhất (`activeCourseSlug`); nếu chưa học khoá nào thì khoá đầu tiên của lớp (`useClassCourses()[0]`); nếu không có lớp thì `null`.
  - `ContinueCard` dùng với `fallbackToFirst: false`, nên giữ nguyên hành vi (trang chủ không hiện gì). Test của nó giữ nguyên.
  - `/courses` dùng với `fallbackToFirst: true`. Khi không có lớp, thẻ lớn là khoá đầu tiên trong danh sách đã sắp theo cấp (`sortCourses`).
  - **Khoá đã ngừng (`retired`) không bao giờ được chọn cho thẻ lớn ở `/courses`.** Hook nhận danh sách khoá làm đầu vào: `/courses` truyền danh sách đã lọc khoá ngừng, còn `ContinueCard` truyền như hiện nay.
  - Khoá có hoạt động gần nhất đã học xong thì thẻ lớn hiện "Ôn lại khoá". Chấp nhận được. *(Mình tự quyết, sau bước đọc thử.)*

## Màn 1: Danh sách khoá (`/courses`, `CoursesPage`)

```
Khoá học
┌ Lớp Trung cấp 01 · HSK 1 ─────────────┐
│ Tiếng Trung Sơ Cấp 1                  │
│ Bài 3 · Gia đình                      │
│ ▓▓▓▓░░░░░  2/14 bài                   │
│ [   Học tiếp: Từ vựng 2   ]           │
└───────────────────────────────────────┘
Bài tiếp theo
 🔒 Bài 4 · Nghề nghiệp
 🔒 Bài 5 · Thời gian
Khoá của lớp bạn      (chỉ khi còn khoá lớp khác ngoài khoá ở trên)
Tất cả khoá học
 ┌ HSK 1 · Tiếng Trung Sơ cấp II ──── › ┐
 │ ░░░░░░░░  0/12 bài                   │
 └──────────────────────────────────────┘
```

**Thẻ lớn của khoá đang học** (khoá lấy từ `useActiveCourse`):
- **Dòng nhỏ đầu thẻ:** tên lớp (nếu là khoá lớp) và cấp HSK (nếu có).
- **Tên khoá** là liên kết tới lộ trình. Cả thẻ bấm được như hiện nay.
- **Bài đang học** ("Bài n · tên bài"), lấy từ `continueLesson` và `groupsOf`.
- **`CourseProgressLine`** theo số bài.
- **Nút chính:**
  - "Học tiếp: <tên phần>", dẫn tới trang của bài đang học (giống ContinueCard);
  - chưa học gì thì "Bắt đầu: Bài 1";
  - học xong khoá thì "Ôn lại khoá", dẫn tới lộ trình.
- **Dưới thẻ:** "Bài tiếp theo" gồm 2 bài kế, dạng `LessonRow`.
  - Bài kế tính theo `groupsOf` (đi qua ranh giới chương).
  - Trạng thái theo đúng quy tắc của lộ trình (`groupStatus`): ✓ xong, ○ mở, 🔒 chưa mở. Áp dụng cả khi đã xếp lớp và các bài sau đã xong.
  - Bài chưa mở vẫn bấm vào được để luyện viết, như đã làm.
  - Ở bài cuối thì không còn dòng nào, và ẩn luôn tiêu đề. Khi "Bắt đầu" thì hai dòng là bài 2 và bài 3.
- **Không làm cả thẻ lớn thành một liên kết**, vì trong thẻ đã có nút và các dòng bài. Chỉ tên khoá là liên kết. Thẻ gọn bên dưới vẫn bấm được cả thẻ.
- Tên phần trên nút lấy từ `continueLesson`, giống thẻ ở trang chủ. Nó có thể khác phần ▶ trên trang bài, vì `continueLesson` ưu tiên phần đang làm dở. Chấp nhận được.

**Các khoá còn lại** (không gồm khoá ở thẻ lớn):
- Là thẻ gọn: dòng nhỏ (lớp, cấp), tên, `CourseProgressLine`, và dấu ›.
- Xếp nhóm như hiện nay: "Khoá của lớp bạn" trước, rồi "Tất cả khoá học". Nhóm nào trống thì ẩn tiêu đề.
- **Mô tả chỉ hiện khi khác tên khoá**, cắt còn 2 dòng.

**Trường hợp đặc biệt:**
- Không có khoá nào: giữ thông báo hiện có.
- Đang tải: giữ dòng "đang tải".

## Màn 2: Lộ trình khoá (`/courses/<khoá>`, `CoursePage`)

**Đầu trang** giữ khung hiện có (tên, tóm tắt, mô tả, `StreakChip`, thanh tiến độ, `DailyGoal`, kiểm tra xếp lớp, "đã học xong"), thêm hoặc đổi các điểm sau:
- **Không thêm nút "Học tiếp" ở đầu trang**, vì ô của bài đang học trên lộ trình đã có nút này. *(Mình tự quyết, sau bước đọc thử: tránh hai nút trùng nhau.)*
- **Mô tả chỉ hiện khi khác tên khoá.**

**Các chương:**
- Tiêu đề chương kèm "x/y bài" (dùng lại `courses.lessonsDone`).
- **Chương đứng trước chương đang học mà đã xong hết** được thu gọn mặc định bằng `<details>`, mở ra được. *(Mình tự quyết: khoá dài thì không phải cuộn qua các chương đã học.)*
  - Khi đã xong cả khoá, không chương nào bị thu gọn.
  - Chương xong nhờ xếp lớp nhưng đứng sau chương đang học cũng không thu gọn.

**Nút tròn của bài:** giữ như hiện nay. Bài đang học có thêm **nhãn "Bạn đang ở đây"** phía trên ô "Học tiếp" hiện có. Ô này vẫn có các vạch phần, tên phần và nút "Học tiếp".

## Màn 3: Trang một bài (`/courses/<khoá>/lessons/<bài>`, `LessonOverviewPage`)

```
← Tiếng Trung Sơ Cấp 1
Bài 3 · Gia đình
Khoảng 25 phút · 5 phần
▓▓░░░  1/5 phần
[ Học tiếp: Từ vựng 2 ]          (hoặc "Bài này chưa mở" khi bị khoá)
Kiểm tra vượt bài                (giữ, khi có)
Trong bài này
 ✓ Từ vựng 1       你, 好, 我…      8 từ   92%
 ▶ Từ vựng 2       他, 她…          7 từ
 ○ Ngữ pháp        Câu chữ 是       2 mục
 ○ Bài khoá        Hội thoại        6 câu
 ○ Kiểm tra                         10 câu
 ○ Luyện nói (không bắt buộc)       3 câu
[ ✍ Luyện viết bài này (15 từ) ]
```

**Dòng "Khoảng N phút · M phần"**, tính bằng hàm thuần `lessonMinutes(group)`:
- `M` là số phần bắt buộc (`requiredParts`).
- Mỗi từ vựng tính 1 phút; mỗi mục ngữ pháp, mỗi câu bài khoá, mỗi câu kiểm tra tính 0,5 phút. Phần luyện nói (không bắt buộc) **không** tính.
- Ví dụ: 15 từ + 2 mục + 6 câu + 10 câu là 15 + 1 + 3 + 5 = 24, làm tròn thành 25 phút.
- Tổng làm tròn **lên** tới bội số của 5 phút, tối thiểu 5 phút.
- *(Mình tự quyết. Các hệ số là hằng số, chỉnh được.)*

**Số lượng bên phải mỗi phần** (hàm thuần `partCount(part, publishedGrammarIds)`). Phần ôn tập và luyện nói chứa cả bài, không phải danh sách câu riêng, nên các con số này ước tính sát với cách bài học tự tạo bước:
- **vocab:** `words.length`, ghi "x từ".
- **grammar:** số slug ngữ pháp **có ghi chú đã xuất bản** (`useGrammarNotes`), ghi "x mục".
- **text:** tổng `dialogue.paragraphs[].sentences`, ghi "x câu".
- **review:** `min(TEST_OUT_QUESTIONS, words.length + questions.length + sentences.length)`, ghi "x câu".
- **speak:** `min(MAX_SPEAK_STEPS, số câu có chữ Hán)`, ghi "x câu".
- Phần không có hậu tố (bài cũ chưa chia) thì không hiện số.
- *(Mình tự quyết, sau bước đọc thử. Dùng đúng hằng số `TEST_OUT_QUESTIONS` và `MAX_SPEAK_STEPS` sẵn có.)*

**Danh sách phần:**
- Dùng `LessonRow`: trạng thái ✓, ▶ (phần đầu tiên chưa xong, `firstUndone`), ○ hoặc 🔒 (bài chưa mở).
- Giữ điểm phần trăm và dòng phụ của từ vựng (danh sách chữ) và ngữ pháp (tên mục).
- **Dòng phụ bài khoá** đổi thành "Hội thoại", vì số câu đã ở bên phải. **Dòng phụ luyện nói** đổi thành "không bắt buộc", thay cho "Không tính vào tiến độ".
- Phần luyện nói vẫn chỉ hiện khi máy ghi âm được.
- Bài chưa mở giữ câu sẵn có `lessonOverview.locked`.

**Nút luyện viết** chuyển xuống dưới danh sách. Các nút khác giữ như hiện nay.

## Chữ mới

Tiếng Việt, kèm tiếng Anh tương ứng:
- `courses.continueLesson`: "Bài {n} · {title}"
- `courses.start`: "Bắt đầu: {title}"
- `courses.reviewCourse`: "Ôn lại khoá"
- `courses.upNext`: "Bài tiếp theo"
- `courses.hereNow`: "Bạn đang ở đây"
- `courses.showChapter`: "Xem các bài đã học"
- `lessonOverview.estimate`: "Khoảng {minutes} phút · {parts} phần"
- `lessonOverview.inThisLesson`: "Trong bài này"
- `lessonOverview.count.vocab`: "{n} từ"
- `lessonOverview.count.grammar`: "{n} mục"
- `lessonOverview.count.sentences`: "{n} câu"
- `lessonOverview.optional`: "không bắt buộc"
- `lessonOverview.status.current`: "đang học"
- Các trạng thái khác dùng lại chữ sẵn có: `courses.done`, `courses.locked`, `lessonOverview.partTodo`.

## Kiểm tra

- **Test thuần:**
  - `lessonMinutes`: làm tròn lên bội số của 5, tối thiểu 5;
  - `partCount` cho từng loại phần;
  - `useActiveCourse`: cùng kết quả như logic cũ của ContinueCard. Test của ContinueCard giữ nguyên và vẫn phải qua.
- **Test component cho ba trang:**
  - **thẻ lớn** hiện tên bài, tiến độ, nút chính đúng đường dẫn (học tiếp, bắt đầu, đã xong);
  - **"Bài tiếp theo"** có ổ khoá và vẫn là liên kết;
  - **mô tả trùng tên** thì không hiện;
  - **lộ trình:** có nhãn "Bạn đang ở đây"; chương đã xong được thu gọn và mở ra được; nút "Học tiếp" ở đầu trang;
  - **trang bài:** dòng thời gian, số lượng mỗi phần, trạng thái có chữ cho trình đọc màn hình, phần luyện nói ghi không bắt buộc, nút luyện viết ở cuối.
- **Mọi test hiện có của ba trang** vẫn qua. Test chỉ được sửa khi nó kiểm tra đúng bố cục cũ đã bị thay.
- **Xem trên trình duyệt** ở 375px và trên máy tính, cả chế độ sáng và tối.

## Để người làm tự quyết

- Chia component cụ thể.
- Biểu tượng trạng thái: SVG hay ký tự. Biểu tượng nào cũng phải có chữ ẩn cho trình đọc màn hình.
- Khoảng cách và cỡ chữ, miễn theo các trang hiện có.
