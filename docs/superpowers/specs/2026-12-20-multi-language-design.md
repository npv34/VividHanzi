# Học nhiều ngôn ngữ: tiếng Trung và tiếng Hàn trong một app

Ngày: 2026-12-20 · Trạng thái: chờ chủ dự án duyệt

**Vì sao:** trung tâm muốn dạy cả tiếng Hàn trên cùng hệ thống: cùng tài khoản, lớp học, trang admin và quy trình soạn, duyệt, xuất bản. Một học viên có thể học cả hai thứ tiếng và chuyển qua lại giữa chúng.

## Chủ dự án chốt
- Một app, một codebase, hỗ trợ nhiều ngôn ngữ. Không tách thành bản riêng.
- Từ vựng tiếng Hàn có hai nguồn: **giáo viên tự nhập trong bài**, hoặc **lấy từ PDF giáo trình** như tiếng Trung đang làm.
- Học viên **chuyển qua lại** giữa hai ngôn ngữ (phương án B). Tiến độ và thống kê tách riêng cho từng ngôn ngữ.
- Giọng đọc tiếng Hàn dùng **dịch vụ cloud** như tiếng Trung, có giọng nam và nữ riêng cho hội thoại.
- Code tổ chức theo cách **mỗi ngôn ngữ là một gói riêng** (`src/languages/zh`, `src/languages/ko`).

## Mục tiêu
- Giáo viên tạo được khóa tiếng Hàn: chương, bài, từ vựng, câu, hội thoại, câu hỏi, bài giảng. Nội dung đi qua quy trình nháp → duyệt → xuất bản như hiện nay.
- Học viên học được khóa tiếng Hàn: học bài, ôn tập SRS, ôn lỗi sai, nghe phát âm bằng giọng ko-KR.
- Học viên đổi ngôn ngữ đang học bằng một nút. Mỗi ngôn ngữ chỉ hiện những tính năng nó có.
- Lớp học chứa được khóa của cả hai ngôn ngữ.

## Không làm (ở đợt này)
- Từ điển tiếng Hàn, "Từ của ngày" tiếng Hàn, thống kê kiểu "đã học X/1196".
- Luyện viết Hangul, chấm phát âm tiếng Hàn.
- Bài đọc (`reading`), bộ chủ đề (`topic_set`) và ngữ pháp (`grammar`) tiếng Hàn. Ba loại nội dung này vẫn chỉ có tiếng Trung.
- Dịch giao diện sang tiếng Hàn. Giao diện vẫn là tiếng Việt và tiếng Anh.

## Coi là thất bại nếu
- Học viên tiếng Trung thấy có gì thay đổi hoặc bị lỗi.
- Phải chuyển đổi dữ liệu tiến độ hoặc nội dung đã xuất bản.

## Ràng buộc
- `npm run check` phải xanh sau mỗi bước. Test hiện có của tiếng Trung là lưới an toàn.
- Không đổi bảng `user_data` và không đổi cơ chế đồng bộ. Migration duy nhất là thêm cột giọng đọc tiếng Hàn vào `tts_settings`.
- Nội dung đã xuất bản không có trường ngôn ngữ thì mặc định là tiếng Trung.

## Các phương án đã cân nhắc
1. **Mỗi ngôn ngữ một gói (đã chọn).** Mỗi gói khai báo những gì riêng của ngôn ngữ đó, và màn hình hỏi gói của ngôn ngữ đang chọn. Refactor ban đầu dài hơn, nhưng logic ngôn ngữ nằm tập trung một chỗ và thêm ngôn ngữ thứ ba thì chỉ cần thêm một gói.
2. **Rải `if (lang === 'ko')` vào từng màn hình.** Nhanh lúc đầu, nhưng khi phần lớn màn hình đều phải biết ngôn ngữ (vì học viên chuyển qua lại) thì dễ sót và khó bảo trì.
3. **Nhánh trang riêng `/ko/...`.** Ít rủi ro cho tiếng Trung, nhưng nhân đôi các trang và sửa một tính năng phải sửa hai nơi.

## Thiết kế

### Gói ngôn ngữ
`src/languages/types.ts` định nghĩa `LanguagePack`. `src/languages/index.ts` giữ danh sách gói theo mã (`'zh' | 'ko'`). Mỗi gói khai báo:
- `code`, `name` (tên hiển thị dạng `LocalizedText`), `speechLang` (`zh-CN` / `ko-KR`).
- `features`: những tính năng ngôn ngữ đó có (`dictionary`, `todaysWord`, `writing`, `readings`, `topicSets`, `grammar`, `pronunciation`, `hskStats`). Điều hướng và trang chủ chỉ hiện mục mà gói có.
- `exercises`: các dạng bài tập được phép dùng, lấy từ registry `ExerciseDefinition` hiện có.
- Cách hiển thị một từ: chữ chính và cách đọc, nếu có. Với tiếng Trung là hanzi + pinyin, dùng lại `HanziText`. Với tiếng Hàn là Hangul, không có cách đọc.
- Quy tắc kiểm tra nội dung khóa học: với tiếng Trung là kiểm tra chữ Hán và pinyin như hiện nay, với tiếng Hàn là kiểm tra chữ Hangul.

Gói `zh` **gom lại code đang có, không viết lại**. Bước đầu chỉ chuyển các chỗ đang cố định `zh-CN`, pinyin và HSK sang đọc từ gói.

### Nội dung khóa học
- `CourseContent.language?: 'zh' | 'ko'`. Trường này không có thì hiểu là `'zh'`, nên nội dung cũ không phải sửa. Ngôn ngữ được chọn khi tạo khóa và không đổi được sau đó.
- Bài tiếng Trung giữ nguyên `words: StudyItemId[]`, trỏ vào từ điển HSK.
- Bài tiếng Hàn có thêm `vocab: LessonWord[]`. Mỗi `LessonWord` gồm `{ text, meaning: LocalizedText, example?, hanja? }`. Từ vựng nằm ngay trong bài, không cần từ điển.
- Câu, hội thoại và câu hỏi dùng lại cấu trúc hiện có. Riêng phần kiểm tra pinyin và chữ Hán thì đi qua gói ngôn ngữ.
- **Tách từ trong câu tiếng Hàn:** tách theo dấu cách. Mỗi cụm (ví dụ 사과를) có thể gắn với một từ gốc trong `vocab` (사과). AI gắn sẵn khi import, giáo viên sửa được. Chạm vào cụm thì hiện nghĩa của từ gốc. Bài điền chỗ trống hoạt động trên cả cụm. *(Quyết định của người viết.)*

### Mã từ và tiến độ
- **Mã tiến độ của từ tiếng Hàn là `word:사과`** (chủ dự án chốt ngày 20/12, thay cho `ko:사과`). Từ vựng tiếng Hàn được đưa vào từ điển như một từ, nên bài học, ôn tập và tiến độ dùng lại được nguyên. Ngôn ngữ của một từ xác định theo chữ: có Hangul là tiếng Hàn.
- Tiến độ tiếng Hàn nằm chung trong `ProgressData.items`. Thống kê và danh sách đến hạn ôn thì lọc theo ngôn ngữ dựa vào tiền tố của mã.
- Chuỗi ngày học (streak) và hoạt động hằng ngày dùng chung cho cả hai ngôn ngữ.
- Muốn hiển thị một từ tiếng Hàn, app tra mã đó trong `vocab` của các khóa đã xuất bản, kể cả khóa đã gỡ (`retired`, vốn vẫn mở được). *(Quyết định của người viết.)*
- **Từ đồng âm** (ví dụ 배 là quả lê, cái thuyền, cái bụng): dùng chung một mã theo chữ, giống `word:行` bên tiếng Trung. Nghĩa theo từng bài thì lưu riêng: trong bài, hiện nghĩa của bài đó. Khi ôn tập, hiện nghĩa của bài trong khóa đang học, nếu không có thì lấy bài đầu tiên. Chọn cách này vì mã tiến độ không đổi được về sau, và nó giữ một cách làm chung với tiếng Trung. *(Quyết định của người viết.)*
- Từ không còn nằm trong khóa nào: vẫn giữ tiến độ, nhưng không đưa vào hàng ôn tập vì không còn nghĩa để hỏi. *(Quyết định của người viết.)*

### Ngôn ngữ đang học
*(Thay bằng `2026-12-21-study-language-flow-design.md`.)*
- Thêm một cài đặt mới, `studyLanguage`. Cài đặt này được lưu và đồng bộ cùng các cài đặt khác.
- Rủi ro đã biết: một máy còn chạy bản app cũ, chưa biết `studyLanguage`, sẽ bỏ mất cài đặt này khi đồng bộ, và lần đồng bộ sau học viên bị đưa về ngôn ngữ mặc định. Rủi ro này nhỏ vì service worker sẽ cập nhật app. Khi chuẩn bị plan cần kiểm tra lại cách gộp cài đặt trong `sync/merge.ts`. *(Quyết định của người viết.)*
- Mặc định là `zh`. Riêng khi tất cả khóa trong lớp của học viên đều là tiếng Hàn thì mặc định là `ko`.
- Nút đổi ngôn ngữ đặt ở thanh trên cùng hoặc trang Hồ sơ. **Chỉ hiện khi có khóa xuất bản của từ hai ngôn ngữ trở lên** (chủ dự án chốt 20/12), để học viên chỉ học tiếng Trung không thấy gì khác.
- Các trang Khóa học, Ôn tập, Luyện tập và Trang chủ chỉ hiện khóa và từ của ngôn ngữ đang học.

### Dạng bài tập tiếng Hàn
- Gồm: thẻ ghi nhớ, chọn nghĩa, xem nghĩa chọn từ, ghép nghĩa, nghe chọn từ.
- Bỏ các dạng chỉ dành cho tiếng Trung: `pinyin-choice`, `tone-choice`, `match-pinyin`, luyện viết.

### Admin
- **Tạo khóa:** chọn ngôn ngữ ngay khi tạo. Danh sách nội dung có nhãn ngôn ngữ và bộ lọc theo ngôn ngữ.
- **Trình soạn bài tiếng Hàn:** có bảng từ vựng để nhập tay, mỗi dòng gồm từ, nghĩa tiếng Việt, nghĩa tiếng Anh, ví dụ và Hán-Hàn. Ẩn nút AI pinyin và phần nét viết.
- **Import PDF:** dùng lại luồng hiện có. Với tiếng Hàn, AI trả về luôn `vocab` (từ, nghĩa, ví dụ) thay vì đối chiếu với từ điển HSK. Vì vậy loại cảnh báo `missing_word` không dùng cho tiếng Hàn.
- **Lớp học:** không đổi gì. `class_courses` chứa được khóa của cả hai ngôn ngữ.

### Hàm server (Supabase functions)
- `ai-fill` (gồm courseImport, lecture, revise, contentReview, reviewFixes), `lecture-ask` và `learner-insight`: các prompt hiện đang viết cho tiếng Trung. Prompt sẽ nhận ngôn ngữ của khóa và chọn đoạn hướng dẫn phù hợp.
- `learner-insight` viết một nhận xét chung cho mỗi học viên. Nếu học viên học cả hai thứ tiếng thì nhận xét tách thành hai đoạn, mỗi ngôn ngữ một đoạn. *(Quyết định của người viết.)*
- `tts` (**chủ dự án chốt: giọng cloud như tiếng Trung**, chấp nhận chi phí TTS tăng theo lượng nội dung tiếng Hàn):
  - Thêm vai giọng tiếng Hàn: `voice_ko`, `voice_ko_dialogue_female`, `voice_ko_dialogue_male`. Cần một migration cho `tts_settings`, và trang Giọng đọc trong admin có thêm ô chọn các giọng này.
  - `ClipRole` và `Clip.lang` có thêm tiếng Hàn. Locale `ko-KR` được thêm vào danh sách giọng của provider.
  - Khóa tên file hiện có không đổi, nên audio tiếng Trung đã tạo vẫn dùng được.

## Thứ tự làm
1. **Khung gói ngôn ngữ và gói `zh`.** Không đổi hành vi, test hiện có vẫn xanh.
2. **Mô hình dữ liệu tiếng Hàn và admin.** Gồm `language`, `vocab`, mã `ko:`, trình soạn và quy tắc kiểm tra.
3. **App học viên.** Bước này mở chặn gửi duyệt khóa tiếng Hàn, và học viên nghe bằng giọng của máy cho đến bước 4 (chủ dự án chốt ngày 20/12). Gồm `studyLanguage`, nút đổi ngôn ngữ, lọc khóa và ôn tập theo ngôn ngữ, các dạng bài tiếng Hàn và TTS ko-KR.
4. **AI và import PDF cho tiếng Hàn.**

## Để người làm tự quyết
- Đường dẫn file cụ thể và cách chia nhỏ component.
- Vị trí chính xác của nút đổi ngôn ngữ, miễn là dễ thấy trên cả điện thoại lẫn máy tính.
- Cách tra từ `ko:` sang nội dung (dựng chỉ mục từ các khóa đã xuất bản lúc tải).
