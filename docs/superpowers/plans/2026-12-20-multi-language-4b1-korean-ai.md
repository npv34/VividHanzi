# Nhiều ngôn ngữ, bước 4b-1: công cụ AI cho khóa tiếng Hàn — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Giáo viên dùng được các công cụ AI trên khóa tiếng Hàn:
- dịch và điền nghĩa còn trống;
- viết câu hỏi đọc hiểu;
- soạn bài giảng;
- AI duyệt nội dung.

Học viên hỏi được trợ giảng về bài giảng tiếng Hàn, và nhận xét hằng tuần nói đúng ngôn ngữ đang học.

**Architecture:**
- Các yêu cầu gửi tới `ai-fill` và `lecture-ask` có thêm trường tùy chọn `language: 'zh' | 'ko'`. Không gửi thì hiểu là `'zh'`, nên app cũ vẫn chạy như cũ.
- Mỗi prompt có một bản tiếng Hàn riêng: không nhắc tới pinyin hay chữ Hán, và nói đúng ngôn ngữ đang học. Prompt tiếng Trung giữ nguyên từng chữ.
- Admin gửi `language` theo `courseLanguage(course)`, và bỏ chặn các nút AI tương ứng cho khóa tiếng Hàn.

**Spec:** `docs/superpowers/specs/2026-12-20-multi-language-design.md`, phần "Hàm server (Supabase functions)".

**Ngoài phạm vi (bước 4b-2):** import PDF, dựng lại bài từ PDF, AI hoàn thiện khóa (`AiCompleteDialog`), sửa theo ghi chú (`revise`), AI pinyin. Các nút này vẫn bị ẩn với khóa tiếng Hàn.

**Triển khai:**
- Deploy các function `ai-fill`, `lecture-ask` và `learner-insight` **trước** khi merge, vì app mới gửi `language`.
- Function mới chạy đúng với app cũ (thiếu `language` thì hiểu là `zh`).
- App mới gửi tới function cũ thì function cũ bỏ qua `language` và dùng prompt tiếng Trung. Không lỗi, nhưng kết quả sai ngôn ngữ cho tới khi deploy function.

## Global Constraints
- Prompt và kết quả của tiếng Trung không đổi: test hiện có của `ai-fill`, `lecture-ask` và `learner-insight` phải xanh mà không sửa.
- `npm run check`, `npm run build` và `npm run build:admin` đều xanh.
- Không thêm dependency, không thêm migration.

## Review Focus
1. **Yêu cầu không có `language`** (app cũ) phải ra đúng prompt tiếng Trung như trước. Mỗi task có test so prompt.
2. **`language` lạ** (`'ja'`) thì bị từ chối (400), không lặng lẽ coi là tiếng Trung.
3. **AI duyệt nhiều khóa cùng lúc, có cả tiếng Trung lẫn tiếng Hàn:** mỗi lượt gọi chỉ chứa một ngôn ngữ, và mỗi ngôn ngữ dùng prompt của nó.
4. **Dịch cho khóa tiếng Hàn:** chỉ điền vào từ vựng hoặc câu còn trống, không ghi đè nghĩa giáo viên đã nhập.
5. **Bài giảng tiếng Hàn do AI soạn:** ví dụ không có pinyin vẫn hợp lệ, và qua được kiểm tra nội dung tiếng Hàn của bước 2.

---

### Task 1: `language` trong yêu cầu, dịch và điền nghĩa cho khóa tiếng Hàn
- **Function:**
  - `supabase/functions/ai-fill/request.ts`: `parseAiFillRequest` đọc thêm `language`, chỉ nhận `'zh'` hoặc `'ko'`;
  - `provider.ts`: có thêm `KO_SYSTEM_PROMPT` ("dịch tiếng Hàn sang tiếng Việt"; mục có `word: true` là từ, còn lại là câu), và `buildChatRequest(kind, items, model, opts, language)`;
  - `index.ts`: truyền `language` vào.
- **Admin (`admin/src/ai/aiFill.ts`):**
  - với khóa tiếng Hàn, `courseBlanks` lấy thêm nghĩa còn trống của từ trong `vocab` (id `L<lesson>:v:<text>`);
  - `applyCourseFill` điền các id `v:`;
  - `AiFillButton` gửi `language`.
- **Bỏ chặn:** `CourseEditorPage.tsx` hiện `AiFillButton` cho khóa tiếng Hàn.
- **Tests:**
  - prompt tiếng Trung không đổi;
  - `language: 'ko'` cho ra system prompt có chữ "tiếng Hàn" và không có "pinyin";
  - `language: 'ja'` bị từ chối với 400;
  - `courseBlanks` của khóa tiếng Hàn gồm `v:사과` và câu `사과를 먹어요.`;
  - `applyCourseFill` điền nghĩa vào `vocab` và không ghi đè nghĩa đã có;
  - trang soạn khóa tiếng Hàn có nút "AI hoàn thiện nội dung".

### Task 2: câu hỏi đọc hiểu và bài giảng tiếng Hàn
- **`reviewFixes.ts`:** `parseQuestionsRequest` đọc `language`; có `KO_QUESTIONS_PROMPT` ("hội thoại tiếng Hàn").
- **`lecture.ts`:** `parseLectureRequest` đọc `language`, và có `KO_LECTURE_PROMPT`:
  - ví dụ là câu tiếng Hàn trong trường `zh`, `pinyin` để rỗng, không có `strokes`;
  - `listen` là chữ Hàn.
  - `parseLectureReply` với `ko` nhận `pinyin` rỗng và bỏ `strokes`.
- **Admin:**
  - `questionsRequest` và `LectureDraftDialog` gửi `language`;
  - danh sách từ của bài giảng là `vocab`;
  - bỏ chặn `allowAi` trong `LessonQuestions` và nút soạn bài giảng bằng AI trong `LessonEditor`.
- **Tests:**
  - prompt tiếng Hàn của từng loại;
  - bài giảng tiếng Hàn trả về (có ví dụ `{ zh: '사과', pinyin: '' }`) qua được `lectureErrors(…, koPack)`;
  - trình soạn bài tiếng Hàn có nút "AI viết câu hỏi" và "AI soạn bài giảng".

### Task 3: AI duyệt khóa tiếng Hàn
- **`contentReview.ts` (function):** đơn vị có thêm `language` (tùy chọn). Đơn vị `ko` được duyệt bằng `KO_REVIEW_PROMPT` (nghĩa, bản dịch, chính tả tiếng Hàn, câu hỏi, bài giảng; không nhắc pinyin).
- **Admin `admin/src/ai/contentReview.ts`:**
  - `planRow` bỏ chặn tiếng Hàn và gắn `language` cho từng đơn vị;
  - `packCalls` không gộp hai ngôn ngữ vào một lượt gọi.
- **Tests:**
  - `packCalls` với đơn vị `zh` và `ko` cho ra các lượt gọi riêng;
  - yêu cầu có đơn vị `ko` dùng prompt tiếng Hàn;
  - `planRow` của khóa tiếng Hàn có đơn vị.

### Task 4: trợ giảng và nhận xét hằng tuần
- **`lecture-ask/ask.ts`:**
  - yêu cầu có thêm `language`;
  - có `PROMPT_KO` cho cả `vi` và `en`: "giảng viên tiếng Hàn", chữ Hàn kèm nghĩa, không pinyin.
  - App học viên (`src/features/lectureAsk/lectureAsk.ts`) gửi `language` của bài đang học.
- **`learner-insight/insight.ts`:**
  - prompt nói "giáo viên ngoại ngữ" và cho biết `weakWords` có thể gồm cả từ tiếng Hàn;
  - bản tóm tắt (`src/features/insights/summary.ts`) có thêm `languages` (các ngôn ngữ của khóa đang học);
  - prompt bảo nhận xét từng ngôn ngữ khi có cả hai.
  - Prompt tiếng Trung đổi đúng câu mở đầu này, nên test hiện có của insight được sửa cho khớp. Đây là ngoại lệ duy nhất của ràng buộc "test cũ không sửa".
- **Tests:**
  - trợ giảng tiếng Hàn dùng `PROMPT_KO`;
  - trợ giảng không có `language` vẫn dùng prompt tiếng Trung;
  - bản tóm tắt của học viên học cả hai có `languages: ['zh', 'ko']`.
