# Nhiều ngôn ngữ, bước 2: dữ liệu tiếng Hàn và trình soạn bài trong admin — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Giáo viên tạo được khóa tiếng Hàn trong admin, nhập tay từ vựng, câu mẫu, hội thoại, câu hỏi và bài giảng, rồi đưa khóa qua quy trình duyệt và xuất bản. Các công cụ chỉ dành cho tiếng Trung không chạy trên khóa tiếng Hàn.

**Architecture:**
- Thêm gói `ko` cạnh gói `zh`.
- Bài tiếng Hàn chứa từ vựng ngay trong bài (`vocab: LessonWord[]`). Mỗi từ trong câu có thể trỏ tới một từ gốc trong `vocab` qua trường `base`.
- Admin dựa vào `courseLanguage(course)` để chọn trình soạn: nhánh tiếng Hàn dùng bảng từ vựng và cách tách câu theo dấu cách; nhánh tiếng Trung giữ nguyên.

**Tech Stack:** React 19, TypeScript, Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-20-multi-language-design.md`

**Nền:** nhánh `feat/language-pack` (PR #57, bước 1). Làm trên nhánh `feat/korean-admin` tách từ đó. Nếu #57 merge trước thì rebase lên `main`.

**Ngoài phạm vi (để bước sau):**
- App học viên học khóa tiếng Hàn, mã tiến độ `ko:`, nút đổi ngôn ngữ, TTS ko-KR: bước 3.
- Import PDF, các tính năng AI và tạo audio cho khóa tiếng Hàn: bước 4. Ở bước này các công cụ đó **bị ẩn hoặc bỏ qua** với khóa tiếng Hàn.

## Global Constraints
- Không đổi hành vi của tiếng Trung. Test cũ chỉ được sửa ở hai chỗ, đều nêu rõ trong task: `LANGUAGE_CODES` giờ có `'ko'`, và test "ngôn ngữ lạ" đổi từ `'ko'` sang `'ja'`.
- `npm run check` xanh sau mỗi task.
- Không chạy `prettier --write`. Giữ style hiện có: 2 dấu cách, nháy đơn, không dấu chấm phẩy.
- Chữ trong admin viết tiếng Việt và đặt trong `admin/src/text.ts`, theo cách các mục khác đang làm.
- Không thêm migration và không thêm dependency.
- Ngôn ngữ chọn khi tạo khóa và không đổi được sau đó: trình soạn không có ô đổi ngôn ngữ.

## Review Focus
1. **Khóa tiếng Hàn lọt vào phần tạo audio tiếng Trung** (trang Giọng đọc, `ttsAudio.ts`): như vậy sẽ đọc chữ Hàn bằng giọng Trung và tốn phí. Phải trả về danh sách clip rỗng. Test ở Task 6.
2. **Từ có tiểu từ** (사과를) khi trong `vocab` có cả 사 lẫn 사과: phải gắn với từ dài nhất là 사과. Test ở Task 3.
3. **Giáo viên sửa chữ của một từ trong `vocab`** sau khi câu đã trỏ tới từ đó: `base` bị treo, nên kiểm tra nội dung phải báo lỗi, không im lặng. Test ở Task 2.
4. **Câu tiếng Hàn có chữ Latin hoặc số** (KTX를, 3시): không được báo lỗi. Chỉ báo lỗi khi có chữ Hán. Test ở Task 1.
5. **Bản nháp tiếng Hàn mở trong trình soạn:** không có nút import PDF, AI pinyin, AI hoàn thiện, AI bài giảng hay AI duyệt. Bấm nhầm sẽ gửi nội dung tiếng Hàn qua prompt viết cho tiếng Trung. Test ở Task 6.

---

### Task 1: Gói `ko`

**Files:**
- Create: `src/languages/ko.ts`
- Modify: `src/languages/types.ts` (`LanguageCode = 'zh' | 'ko'`), `src/languages/index.ts` (thêm `ko: koPack`)
- Test: `src/languages/index.test.ts` (sửa assertion `LANGUAGE_CODES` và `isLanguageCode('ko')`), `src/features/content/course.test.ts` (test "skips a course in a language this app does not know" đổi `'ko'` → `'ja'`)

**Interfaces:**
- Produces:
  - `koPack: LanguagePack` với `name: { vi: 'Tiếng Hàn', en: 'Korean' }`, `exerciseTypes: ['flashcard', 'meaning-choice', 'hanzi-choice', 'match-meaning']`, `features: new Set()`.
  - `LANGUAGE_CODES` là `['zh', 'ko']`.

- [ ] **Step 1: Write the failing tests** trong `index.test.ts`:
  - `LANGUAGE_CODES` toEqual `['zh', 'ko']`; `isLanguageCode('ko')` là true; `isLanguageCode('ja')` là false.
  - `getLanguagePack('ko').features.size` là 0.
  - `getLanguagePack('ko').exerciseTypes` toEqual `['flashcard', 'meaning-choice', 'hanzi-choice', 'match-meaning']`.
  - `wordProblem({ text: '사과를' })` là null; `wordProblem({ text: 'KTX를' })` là null; `wordProblem({ text: '3시' })` là null.
  - `wordProblem({ text: '學校' })` là `'"學校" có chữ Hán; khoá tiếng Hàn viết bằng Hangul'`.
- [ ] **Step 2: Run** `npx vitest run src/languages src/features/content/course.test.ts`. Expected: FAIL (no `ko` pack).
- [ ] **Step 3: Implement** `ko.ts`. `wordProblem` chỉ báo lỗi khi từ có ký tự `\p{Script=Han}`.
- [ ] **Step 4: Run** `npm run check`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(languages): Korean pack`

### Task 2: Từ vựng trong bài, từ gốc của từ trong câu, kiểm tra theo ngôn ngữ

**Files:**
- Modify: `src/features/content/course.ts`
  - thêm `LessonWord` và `LessonContent.vocab?`
  - trong `parseLesson`, đọc `vocab`
  - `emptyCourse(language?)`
  - các luật kiểm tra tiếng Hàn trong `validateCourseLocated`
- Modify: `src/features/content/reading.ts` (`ReadingContentWord.base?: string`, đọc trường này trong `parseWord`)
- Modify: `src/features/content/lecture.ts` (`lectureErrors(blocks, pack)`: kiểm tra từ đi qua `pack.wordProblem` thay vì gọi thẳng `wordPinyinProblem`; cập nhật chỗ gọi trong `course.ts`)
- Modify: `admin/src/content/course/courseDiff.ts` (thêm dòng `'Đổi ngôn ngữ khoá học'`, đây là ruling chuyển từ bước 1)
- Test: `src/features/content/course.test.ts`, `src/features/content/reading.test.ts`, `src/features/content/lecture.test.ts`, `admin/src/content/course/courseDiff.test.ts`

**Interfaces:**
- Consumes: `koPack`, `courseLanguage`, `getLanguagePack`
- Produces:
  - `interface LessonWord { text: string; meaning: LocalizedText; example?: string; hanja?: string }`
  - `LessonContent.vocab?: LessonWord[]`, chỉ có ở bài tiếng Hàn
  - `ReadingContentWord.base?: string`, là `text` của một `LessonWord`
  - `emptyCourse(language?: LanguageCode): CourseContent`, thêm `language` khi được truyền vào
  - `lectureErrors(blocks: readonly LectureBlock[], pack: LanguagePack): string[]`

- [ ] **Step 1: Write the failing tests.** Dùng helper `koCourse(lesson)`: khóa có `language: 'ko'`, một bài với `words: []`, `vocab: [{ text: '사과', meaning: { vi: 'quả táo' } }]`, và một câu `[{ text: '사과를', base: '사과' }, { text: '먹어요' }, { text: '.' }]` dịch `{ vi: 'Ăn táo.' }`.
  - `parseCourseContent(JSON.parse(JSON.stringify(koCourse())))` toEqual chính nó, nghĩa là giữ được `vocab` và `base`.
  - `validateCourse(koCourse()).errors` toEqual `[]`.
  - Bài có `vocab: []` và không có bài giảng: có lỗi chứa `chưa có từ mới nào`.
  - Một từ trong `vocab` thiếu nghĩa tiếng Việt: có lỗi `Chương 1 bài 1: từ "사과" thiếu nghĩa tiếng Việt`.
  - Hai từ trùng `text`: có lỗi `Chương 1 bài 1: từ "사과" bị lặp`.
  - Câu có `base: '배'` không nằm trong `vocab`: có lỗi `Chương 1 bài 1 câu mẫu 1: "사과를" trỏ tới từ gốc "배" không có trong từ vựng`.
  - Câu có `{ text: '學校' }`: có lỗi chứa `có chữ Hán`.
  - Khóa tiếng Trung có từ không có `pinyin`: vẫn báo `thiếu pinyin` như cũ.
  - `emptyCourse('ko').language` là `'ko'`; `'language' in emptyCourse()` là false.
  - Trong `lecture.test.ts`: `lectureErrors(blocksWithKoreanExample, koPack)` không có lỗi pinyin; `lectureErrors(sameBlocks, zhPack)` vẫn ra lỗi như cũ.
  - Trong `courseDiff.test.ts`: `diffCourse(base, { ...base, language: 'ko' })` chứa `'Đổi ngôn ngữ khoá học'`; `diffCourse(base, { ...base, language: 'zh' })` toEqual `[]`.
- [ ] **Step 2: Run** `npx vitest run src/features/content admin/src/content/course/courseDiff.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - `parseLessonWord`: bỏ từ có `text` rỗng sau `trim()`. Thiếu `meaning` thì hiểu là `{ vi: '' }`, để giáo viên thấy lỗi thay vì từ biến mất.
  - Với khóa tiếng Hàn, `validateCourseLocated` dùng `lesson.vocab ?? []` thay cho `lesson.words` trong luật "chưa có từ mới nào". Đếm nghĩa thiếu từ `vocab`, và báo lỗi ở từng từ chứ không gộp vào cảnh báo `noMeaning` như tiếng Trung.
  - Kiểm tra `base` áp dụng cho cả câu mẫu lẫn hội thoại.
- [ ] **Step 4: Run** `npm run check`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(content): Korean lesson vocabulary and checks`

### Task 3: Tách câu tiếng Hàn

**Files:**
- Create: `admin/src/content/course/koreanDraft.ts`
- Test: `admin/src/content/course/koreanDraft.test.ts`

**Interfaces:**
- Consumes: `LessonWord`, `ReadingContentSentence`, `ReadingContent`, `emptyReading`
- Produces:
  - `draftKoreanSentence(line: string, vocab: readonly LessonWord[]): ReadingContentSentence`
  - `draftKoreanReading(input: { title: string; body: string }, vocab: readonly LessonWord[]): ReadingContent`
  - `linkBases(sentence: ReadingContentSentence, vocab: readonly LessonWord[]): ReadingContentSentence` (gắn lại `base` sau khi `vocab` đổi, chỉ cho từ chưa có `base`)

- [ ] **Step 1: Write the failing tests.** `vocab` gồm 사, 사과, 먹다.
  - `draftKoreanSentence('사과를 먹어요.', vocab).words` toEqual `[{ text: '사과를', base: '사과' }, { text: '먹어요' }, { text: '.' }]`.
    - 먹어요 không gắn với 먹다, vì chỉ so khớp theo tiền tố của chính chữ đó.
  - `translation` toEqual `{ vi: '' }`.
  - Dấu câu ở cuối cụm (`.,!?…` và dấu ngoặc kép) tách thành từ riêng. Cụm `'"네!"'` cho ra `'"'`, `'네'`, `'!"'`; chấp nhận cách tách thô này.
  - `draftKoreanReading({ title: '인사', body: '민수: 안녕하세요. 만나서 반가워요!\n지수: 네.' }, [])`:
    - có 2 đoạn;
    - đoạn 1 có `speaker.words[0].text` là `'민수'` và 2 câu;
    - câu thứ hai của đoạn 1 kết thúc bằng từ `'!'`.
  - Dòng không có người nói thì là một đoạn không có `speaker`.
  - `linkBases` không ghi đè một `base` giáo viên đã đặt.
- [ ] **Step 2: Run** `npx vitest run admin/src/content/course/koreanDraft.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - Tách câu bằng `/(?<=[.!?…])\s+/u`.
  - Nhận dạng người nói bằng `/^([^\s:：]{1,10})[:：]\s*(.+)$/u`.
  - Tách cụm theo khoảng trắng.
  - Từ gốc là từ dài nhất trong `vocab` mà cụm bắt đầu bằng nó.
- [ ] **Step 4: Run** lại lệnh ở Step 2. Expected: PASS.
- [ ] **Step 5: Commit** `feat(admin): draft Korean sentences and dialogues`

### Task 4: Chọn ngôn ngữ khi tạo khóa, nhãn và bộ lọc ở danh sách

**Files:**
- Modify: `admin/src/content/course/NewCoursePage.tsx`: thêm nhóm radio "Ngôn ngữ" (Tiếng Trung chọn sẵn, Tiếng Hàn), rồi gọi `createContent(client, 'course', slug, emptyCourse(language), '')`.
- Modify: `admin/src/content/ContentListPage.tsx`:
  - cột Loại của khóa học ghi thêm tên ngôn ngữ, ví dụ "Khoá học · Tiếng Hàn";
  - trên danh sách khóa học có ô chọn "Ngôn ngữ: Tất cả / Tiếng Trung / Tiếng Hàn", lọc ở phía client theo `courseLanguage` của `row.draft`.
- Modify: `admin/src/text.ts`
- Test: `admin/src/content/course/NewCoursePage.test.tsx` (tạo mới nếu chưa có, theo cách các test trang admin đang làm), `admin/src/content/ContentListPage.test.tsx`

**Interfaces:**
- Consumes: `emptyCourse(language)`, `courseLanguage`, `getLanguagePack(code).name.vi`, `LANGUAGE_CODES`

- [ ] **Step 1: Write the failing tests.**
  - Chọn "Tiếng Hàn" rồi bấm Tạo: `createContent` được gọi với nháp có `language: 'ko'`.
  - Không đổi lựa chọn: nháp có `language: 'zh'`.
  - Danh sách có một khóa tiếng Hàn và một khóa không có `language`:
    - dòng của khóa tiếng Hàn có chữ "Tiếng Hàn";
    - chọn lọc "Tiếng Trung" thì chỉ còn dòng của khóa không có `language`.
- [ ] **Step 2: Run** `npx vitest run admin/src/content/course/NewCoursePage.test.tsx admin/src/content/ContentListPage.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement** theo phần Files.
- [ ] **Step 4: Run** `npm run check`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(admin): choose a course's language, see and filter it in the list`

### Task 5: Trình soạn bài tiếng Hàn

**Files:**
- Create: `admin/src/content/course/LessonVocab.tsx`. Bảng từ vựng, mỗi dòng có các ô: Từ, Nghĩa tiếng Việt, Nghĩa tiếng Anh, Ví dụ, Hán-Hàn, cùng nút Xoá. Cuối bảng có nút "Thêm từ".
- Modify: `admin/src/content/course/LessonEditor.tsx`:
  - nhận thêm prop `language: LanguageCode`;
  - tab Từ mới của khóa tiếng Hàn hiện `LessonVocab` thay cho `TopicSetItems`;
  - từ của bài giảng lấy từ `vocab.map((w) => w.text)`;
  - truyền `draftLine` và `bases` cho phần câu mẫu và hội thoại.
- Modify: `admin/src/content/course/LessonSentences.tsx`: thêm prop tùy chọn `draftLine?: (line: string) => ReadingContentSentence`. Khi có prop này thì dùng nó thay cho `draftSentence`, và nút Thêm không còn phụ thuộc vào `annotate`.
- Modify: `admin/src/content/reading/SentenceEditor.tsx`: thêm prop tùy chọn `bases?: readonly string[]`. Khi có prop này:
  - ẩn ô Pinyin và nút chọn pinyin;
  - hiện ô chọn "Từ gốc", với lựa chọn đầu là "(không)" rồi đến các từ trong `bases`.
- Modify: hội thoại của khóa tiếng Hàn dùng `draftKoreanReading` thay cho `ReadingTextInput`/`loadAnnotate`. Làm bằng cách thêm prop tùy chọn `draft?: (input) => ReadingContent` vào `ReadingTextInput`, giữ nguyên ô nhập.
- Modify: `admin/src/content/course/LessonLecture.tsx`: ẩn ô "strokes" khi `language !== 'zh'`.
- Modify: `admin/src/content/course/CourseEditorPage.tsx:609`: truyền `language={courseLanguage(course)}`.
- Modify: `admin/src/text.ts`
- Test: `admin/src/content/course/LessonVocab.test.tsx`, `admin/src/content/course/LessonEditor.test.tsx`

**Interfaces:**
- Consumes: `LessonWord`, `draftKoreanSentence`, `draftKoreanReading`, `linkBases`
- Produces: `LessonVocab({ vocab, onChange }: { vocab: readonly LessonWord[]; onChange: (next: LessonWord[]) => void })`

- [ ] **Step 1: Write the failing tests.**
  - `LessonVocab`:
    - "Thêm từ" thêm một dòng trống;
    - gõ "사과" vào ô Từ và "quả táo" vào ô Nghĩa tiếng Việt thì `onChange` nhận `[{ text: '사과', meaning: { vi: 'quả táo' } }]`;
    - nút Xoá bỏ dòng đó;
    - ô Ví dụ và Hán-Hàn để trống thì không có trường tương ứng.
  - `LessonEditor` với bài tiếng Hàn:
    - không có ô tìm từ trong từ điển;
    - dán `사과를 먹어요.` vào câu mẫu rồi bấm Thêm thì `onChange` nhận một câu mà từ đầu có `base: '사과'`;
    - chọn một từ trong câu thì thấy ô "Từ gốc", không thấy ô "Pinyin".
  - `LessonEditor` với bài tiếng Trung: các test hiện có vẫn xanh mà không sửa.
- [ ] **Step 2: Run** `npx vitest run admin/src/content/course/LessonVocab.test.tsx admin/src/content/course/LessonEditor.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement** theo phần Files.
- [ ] **Step 4: Run** `npm run check`. Expected: PASS.
- [ ] **Step 5: Check by hand.** Chạy `npm run dev:admin`:
  - tạo một khóa tiếng Hàn, thêm 2 từ, 1 câu và 1 đoạn hội thoại;
  - thanh kiểm tra không báo lỗi;
  - gửi duyệt được.
- [ ] **Step 6: Commit** `feat(admin): Korean lesson editor`

### Task 6: Chặn các công cụ chỉ dành cho tiếng Trung trên khóa tiếng Hàn

**Files:**
- Modify: `admin/src/content/course/CourseEditorPage.tsx`. Khi `courseLanguage(course) !== 'zh'`:
  - không render `PdfImportDialog` và không có nút mở nó;
  - không có nút "dựng lại từ PDF" (`onRebuild` là `undefined`);
  - không có `AiCompleteDialog` và `ReviseDialog`, cùng các nút mở chúng;
  - `LessonPreview` thay bằng dòng chữ `text.course.previewLater` ("Xem trước khoá tiếng Hàn sẽ có ở bước sau").
- Modify: `admin/src/content/course/CourseChecks.tsx:127`: chỉ hiện `AiPinyinButton` khi là tiếng Trung.
- Modify: `admin/src/content/course/LessonEditor.tsx`: chỉ hiện nút soạn bài giảng bằng AI (`LectureDraftDialog`) khi là tiếng Trung.
- Modify: `admin/src/ai/ttsAudio.ts:31-34`: khóa không phải tiếng Trung thì `clipsOf` trả về `[]`.
- Modify: `admin/src/ai/contentReview.ts:145`: khóa không phải tiếng Trung thì không đưa vào lượt AI duyệt.
- Test: `admin/src/ai/ttsAudio.test.ts`, `admin/src/ai/contentReview.test.ts`, `admin/src/content/course/CourseEditorPage.test.tsx`

**Interfaces:**
- Consumes: `courseLanguage`

- [ ] **Step 1: Write the failing tests.**
  - Clip của một khóa tiếng Hàn có câu mẫu (qua hàm đang được export, dùng hàm mà các test hiện có của `ttsAudio.test.ts` đang gọi): toEqual `[]`.
  - Lượt AI duyệt bỏ qua khóa tiếng Hàn.
  - `CourseEditorPage` mở nháp tiếng Hàn:
    - không có nút import PDF, AI hoàn thiện và sửa theo ghi chú;
    - phần xem trước hiện `previewLater`.
  - Mở nháp tiếng Trung: các nút đó vẫn còn, và test hiện có không phải sửa.
- [ ] **Step 2: Run** `npx vitest run admin/src/ai admin/src/content/course/CourseEditorPage.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement** theo phần Files.
- [ ] **Step 4: Run** `npm run check && npm run build:admin`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(admin): keep Chinese-only tools off Korean courses`
