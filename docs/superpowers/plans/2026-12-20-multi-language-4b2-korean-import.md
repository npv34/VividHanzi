# Nhiều ngôn ngữ, bước 4b-2: import PDF, AI hoàn thiện và sửa theo ghi chú cho khóa tiếng Hàn — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Giáo viên dựng được khóa tiếng Hàn từ PDF giáo trình: dàn ý, rồi từng bài gồm từ vựng kèm nghĩa, câu mẫu, hội thoại và câu hỏi. Họ cũng dựng lại được một bài từ PDF, bấm "AI hoàn thiện khóa", và nhờ AI sửa bài theo ghi chú của người duyệt.

**Architecture:**
- Hai yêu cầu `course_outline` và `course_lesson` có thêm `language` (giống bước 4b-1), kèm prompt tiếng Hàn.
- Bài tiếng Hàn: AI trả về đúng dạng `ImportLesson` như tiếng Trung. Phía admin, hàm mới `assembleKoreanLesson` dựng bài bằng `vocab` và `draftKoreanSentence`/`draftKoreanReading` của bước 2, không cần từ điển hay pinyin.
- AI hoàn thiện khóa: truyền `language` cho các bước dịch và câu hỏi. Bước pinyin và ngữ pháp tự trống với tiếng Hàn, vì không có mục nào cần sửa.
- Sửa theo ghi chú:
  - trường của bài tiếng Hàn gồm nghĩa từ vựng, câu tiếng Hàn, bản dịch và đáp án; không có trường tách từ kèm pinyin;
  - câu sửa xong được dựng lại bằng `draftKoreanSentence`;
  - prompt có bản tiếng Hàn.

**Spec:** `docs/superpowers/specs/2026-12-20-multi-language-design.md`, phần Admin ("Import PDF") và phần Hàm server.

**Triển khai:** deploy `ai-fill` trước khi merge (như bước 4b-1).

## Global Constraints
- Tiếng Trung không đổi: prompt, kết quả và test hiện có giữ nguyên. Yêu cầu không có `language` vẫn là tiếng Trung.
- `npm run check`, `npm run build` và `npm run build:admin` đều xanh. Không thêm dependency, không thêm migration.
- Câu tiếng Hàn giữ dấu cách (như bước 4b-1): mọi bài dựng từ PDF đều đi qua `draftKoreanSentence`.

## Review Focus
1. **PDF tiếng Hàn có lẫn chữ Hán** (Hán-Hàn trong ngoặc): AI có thể trả về câu có chữ Hán. Bài dựng ra phải được báo lỗi để giáo viên sửa (luật `koPack.wordProblem`), không bị bỏ lặng lẽ.
2. **Dựng lại một bài tiếng Hàn từ PDF:** không đòi bộ sinh pinyin, vốn chỉ có ở tiếng Trung.
3. **AI hoàn thiện một khóa tiếng Hàn:** chạy hết mà không kẹt ở bước pinyin hay ngữ pháp, và gửi `language` ở bước dịch và câu hỏi.
4. **Sửa theo ghi chú ở bài tiếng Hàn:** câu đã sửa giữ dấu cách và từ gốc, không bị gắn pinyin.
5. **Từ vựng trùng chữ trong bảng từ của sách** (ví dụ 배 hai nghĩa) không làm hỏng bài: giữ từ đầu tiên, và báo cho giáo viên.

---

### Task 1: dàn ý và bài tiếng Hàn từ PDF (phía function)
- **`courseImport.ts`:**
  - `parseCourseOutlineRequest` và `parseCourseLessonRequest` đọc `language` qua `parseLanguage`;
  - prompt tiếng Hàn của dàn ý: thay "tiếng Trung" bằng "tiếng Hàn", bỏ phần nhập môn phát âm;
  - `KO_LESSON_PROMPT`: "zh" là tiếng Hàn viết bằng Hangul, giữ dấu cách như sách, không lấy chữ Hán; `dialogueTitle` là tiếng Hàn; không có pinyin; `grammar` luôn để `[]`;
  - `parseLessonReply(body, slugs, language)`: với `ko`, giữ những dòng có Hangul thay cho những dòng có chữ Hán.
- **`index.ts`:** truyền `language` vào.
- **Tests:**
  - prompt tiếng Hàn của dàn ý và của bài;
  - không có `language` thì prompt giữ nguyên như cũ;
  - `parseLessonReply` với `ko` giữ được `사과` và hội thoại tiếng Hàn.

### Task 2: dựng bài tiếng Hàn trong admin và bỏ chặn import PDF
- **`buildLesson.ts`:** thêm `assembleKoreanLesson(reply: ImportLesson, id: string): { lesson: LessonContent; review: ReviewItem[] }`:
  - `vocab` lấy từ `vocabulary`, bỏ từ trùng chữ và ghi `ai_problem` "Từ … lặp lại trong sách";
  - câu mẫu và hội thoại dựng bằng `draftKoreanSentence(zh, vocab)` cộng bản dịch;
  - người nói dựng bằng `draftKoreanSentence`;
  - câu hỏi dựng như tiếng Trung;
  - `grammar: []`.
- **`useLessonBuilder.ts` và `buildOneLesson`:** nhận `language`. Với tiếng Hàn: không đòi `annotate`, gọi `callCourseLesson(…, language)` với danh sách ngữ pháp rỗng, rồi dựng bằng `assembleKoreanLesson`.
- **`PdfImportDialog.tsx`:** `callCourseOutline` gửi `language`.
- **`RebuildLessonDialog.tsx`:** nhận `language`, và không đòi `annotate` khi là tiếng Hàn.
- **`CourseEditorPage.tsx`:** truyền `language` cho cả ba nơi trên, và bỏ chặn nút "Nhập từ PDF", "Dựng lại từ PDF" và dòng gợi ý PDF.
- **Tests:**
  - `assembleKoreanLesson` giữ dấu cách và gắn từ gốc;
  - từ trùng chữ được báo;
  - câu có chữ Hán thì `validateCourse` báo lỗi;
  - trang soạn khóa tiếng Hàn có nút "Nhập từ PDF".

### Task 3: AI hoàn thiện khóa tiếng Hàn
- **`completionSteps.ts`:** `StepDeps` có thêm `language`; bước dịch gọi `callAiFill(…, language)`; bước câu hỏi gửi `language` khi là tiếng Hàn.
- **`CourseEditorPage.tsx`:** truyền `language` vào, và bỏ chặn nút "AI hoàn thiện khoá".
- **Tests:**
  - các bước dịch và câu hỏi của khóa tiếng Hàn gửi `language: 'ko'`;
  - bước pinyin và ngữ pháp báo 0 việc;
  - trang soạn khóa tiếng Hàn có nút "AI hoàn thiện khoá".

### Task 4: sửa theo ghi chú cho bài tiếng Hàn
- **`revise.ts` (function):** yêu cầu có thêm `language`; `KO_REVISE_PROMPT` không nhắc pinyin hay tách từ; với `ko`, các trường loại `words` bị từ chối.
- **`reviseFields.ts` (admin):**
  - `lessonFields` cho bài tiếng Hàn tạo trường `vi` cho nghĩa từ vựng (id `v:<text>`), cho bản dịch câu và hội thoại, trường `zh` cho câu và lượt thoại tiếng Hàn, cùng trường `answer`; không có trường `words`;
  - `applyChanges` với tiếng Hàn dựng lại câu bằng `draftKoreanSentence(text, vocab)`;
  - `planRevise` gửi `language`.
- **Bỏ chặn:** nút "AI đề xuất sửa theo ghi chú" cho khóa tiếng Hàn.
- **Tests:**
  - trường của bài tiếng Hàn không có `words` và có nghĩa từ vựng;
  - sửa một câu tiếng Hàn thì giữ dấu cách và từ gốc;
  - prompt tiếng Hàn của sửa theo ghi chú.
