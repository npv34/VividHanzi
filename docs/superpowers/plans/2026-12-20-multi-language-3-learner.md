# Nhiều ngôn ngữ, bước 3: app học viên học tiếng Hàn — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Học viên học được khóa tiếng Hàn: học bài, ôn tập, ôn lỗi sai, nghe phát âm. Học viên đổi qua lại giữa tiếng Trung và tiếng Hàn, mỗi ngôn ngữ chỉ hiện khóa, từ và thống kê của nó. Giáo viên gửi duyệt được khóa tiếng Hàn.

**Architecture:**
- **Từ vựng tiếng Hàn làm từ trong từ điển.** Khi tải các khóa đã xuất bản, mỗi từ trong `vocab` thành một `Word` của từ điển: `id = hanzi = text`, `pinyin = ''`, nghĩa lấy từ bài. Bài tiếng Hàn được bổ sung `words: ['word:사과', …]` và `meanings`. Nhờ vậy bài học, các phần của bài, ôn tập, SRS, tiến độ và các dạng bài chọn nghĩa, chọn từ, ghép nghĩa, thẻ ghi nhớ chạy nguyên như với tiếng Trung.
- **Chọn ngôn ngữ.** `studyLanguage` nằm trong cài đặt. Một provider đưa gói ngôn ngữ đang học vào `LanguagePackContext` (bước 1 đã có context này, giá trị mặc định là `zh`).
- **Lọc theo ngôn ngữ.** Danh sách khóa lọc theo ngôn ngữ đang học. Từ thuộc ngôn ngữ nào thì xem theo chữ: có Hangul là tiếng Hàn.
- **Nhận diện chữ đang học.** Chỗ nào đang kiểm tra "có chữ Hán" để nhận ra chữ của bài học thì đổi sang "có chữ Hán hoặc Hangul". Một bài tiếng Trung không bao giờ có Hangul, và kiểm tra nội dung đã cấm chữ Hán trong bài tiếng Hàn.

**Tech Stack:** React 19, TypeScript, Vitest + Testing Library, Web Speech API.

**Spec:** `docs/superpowers/specs/2026-12-20-multi-language-design.md`

**Khác bản thiết kế, cần chủ dự án biết:**
- **Mã tiến độ của từ tiếng Hàn là `word:사과`, không phải `ko:사과`.**
  - Lý do: nhờ dùng mã kiểu từ điển, bước này không phải sửa khoảng 50 file đang đọc `item.kind` và `entry.hanzi`.
  - Mã này cũng không thay đổi về sau, giống `ko:` trong bản thiết kế. Từ vẫn tách theo ngôn ngữ được nhờ chữ Hangul.
- **Giọng đọc tiếng Hàn ở bước này là giọng của thiết bị (ko-KR).** Giọng cloud cùng trang Giọng đọc trong admin thuộc bước 4.
  - Task 6 mở chặn gửi duyệt. Nếu chủ dự án muốn chờ có giọng cloud mới cho học viên học thì bỏ Task 6, chuyển nó sang cuối bước 4.

**Ngoài phạm vi:**
- Giọng cloud tiếng Hàn, import PDF và các tính năng AI cho tiếng Hàn: bước 4.
- Từ điển tiếng Hàn, luyện viết, chấm phát âm và phần luyện nói tiếng Hàn.

## Global Constraints
- Tiếng Trung không đổi hành vi. Test cũ chỉ được sửa ở những chỗ task nêu rõ.
- `npm run check` xanh sau mỗi task.
- Không chạy `prettier --write`, không thêm dependency, không thêm migration.
- Chữ trên giao diện học viên đặt trong i18n (`src/i18n`), có cả tiếng Việt lẫn tiếng Anh như các key hiện có.
- Chuỗi ngày học và hoạt động hằng ngày dùng chung cho cả hai ngôn ngữ (theo bản thiết kế).
- Nút đổi ngôn ngữ **chỉ hiện khi có khóa xuất bản của từ hai ngôn ngữ trở lên** (chủ dự án chốt ngày 20/12).

## Review Focus
1. **Học viên có tiến độ tiếng Trung chuyển sang tiếng Hàn:** ôn tập hôm nay, số từ đến hạn và ôn lỗi sai chỉ tính từ tiếng Hàn, và ngược lại khi chuyển về. Chuỗi ngày học không đổi. Test ở Task 5.
2. **Mở đường dẫn trực tiếp tới một bài tiếng Hàn trong lúc đang học tiếng Trung:** bài vẫn mở được, và ngôn ngữ đang học tự chuyển sang tiếng Hàn để trang chủ đi theo. Test ở Task 4.
3. **Cùng một từ tiếng Hàn nằm ở hai khóa với hai nghĩa khác nhau:** chỉ có một mục tiến độ, nhưng mỗi bài hiện nghĩa của chính bài đó. Test ở Task 1.
4. **Máy không có giọng tiếng Hàn:** nút nghe không gây lỗi. Câu tiếng Hàn không bao giờ bị đọc bằng giọng Trung hay bằng file audio tiếng Trung. Test ở Task 2.
5. **Cài đặt lưu từ bản app cũ, chưa có `studyLanguage`:** ngôn ngữ đang học lấy theo lớp (tất cả khóa trong lớp là tiếng Hàn thì chọn tiếng Hàn, còn lại là tiếng Trung). Test ở Task 3.

---

### Task 1: Từ vựng tiếng Hàn thành từ trong từ điển

**Files:**
- Create: `src/languages/koreanWords.ts`
- Modify: `src/features/dictionary/dictionaryStore.ts`: thêm `addWords` vào `DictionaryStore`.
- Modify: `src/features/courses/usePublishedCourses.ts`: áp `asStudyCourse` lên mỗi khóa, và gọi `store.addWords(koreanStudyWords(course))` cho mỗi khóa tiếng Hàn.
- Modify: `src/features/content/course.ts`: từ trong `vocab` của khóa tiếng Hàn phải có chữ Hangul.
- Test: `src/languages/koreanWords.test.ts`, `src/features/dictionary/dictionaryStore.test.ts`, `src/features/content/course.test.ts`

**Interfaces:**
- Produces:
  - `koreanStudyWords(course: CourseContent): Word[]`. Lấy mỗi `text` một lần, theo thứ tự gặp. `{ id: text, hanzi: text, pinyin: '', meanings: { en: [meaning.en ?? meaning.vi], vi: [meaning.vi] } }`. Trả `[]` với khóa tiếng Trung.
  - `asStudyCourse(course: CourseContent): CourseContent`. Khóa tiếng Trung trả nguyên. Với mỗi bài tiếng Hàn:
    - `words` lấy từ `vocab`, dạng `word:${text}`, bỏ trùng;
    - `meanings` có thêm `{ [`word:${text}`]: meaning }` của chính bài đó.
  - `itemLanguage(id: StudyItemId): LanguageCode` trả `'ko'` khi mã có chữ Hangul, ngược lại trả `'zh'`.
  - `DictionaryStore.addWords(words: readonly Word[]): void`. Thêm vào `words`, chỉ mục `wordIndex` và `getItems()`. Bỏ qua `id` đã có, để không ghi đè từ tiếng Trung. Báo listener một lần.

- [ ] **Step 1: Write the failing tests.**
  - Khóa tiếng Hàn: bài 1 có `vocab` 사과 ("quả táo"), bài 2 có `vocab` 사과 ("xin lỗi") và 배.
    - `koreanStudyWords` cho đúng 2 từ, `id` lần lượt là `['사과', '배']`.
    - `asStudyCourse`:
      - bài 1 có `words` toEqual `['word:사과']` và `meanings['word:사과']` toEqual `{ vi: 'quả táo' }`;
      - bài 2 có `meanings['word:사과']` toEqual `{ vi: 'xin lỗi' }`.
  - Khóa tiếng Trung: `asStudyCourse(zh)` là chính đối tượng đó; `koreanStudyWords(zh)` toEqual `[]`.
  - `itemLanguage('word:사과')` là `'ko'`; `itemLanguage('word:你好')` là `'zh'`; `itemLanguage('char:好')` là `'zh'`.
  - Store:
    - sau `addWords([사과])` thì `getStudyItem(store.getSnapshot(), 'word:사과')?.entry.hanzi` là `'사과'`, `getItems()` chứa nó, và listener được gọi đúng 1 lần;
    - `addWords` với một `id` trùng từ có sẵn thì không ghi đè.
  - `validateCourse`: khóa tiếng Hàn có từ `KTX` trong `vocab` thì có lỗi `Chương 1 bài 1: từ "KTX" không có chữ Hàn`.
- [ ] **Step 2: Run** `npx vitest run src/languages src/features/dictionary/dictionaryStore.test.ts src/features/content/course.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** theo phần Interfaces. Trong `usePublishedCourses`, gọi `addWords` trong một effect theo danh sách khóa. Không gọi trong lúc render.
- [ ] **Step 4: Run** `npm run check`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(learner): Korean lesson vocabulary as study items`

### Task 2: Chữ của bài học là Hán hoặc Hangul; giọng đọc tiếng Hàn

**Files:**
- Create: `src/languages/script.ts`
- Modify (thay `HAN` bằng `STUDY_TEXT` ở chỗ nó dùng để nhận ra chữ của bài học):
  - `src/features/lessons/exercises.ts:15,65,87-88` (ô xếp câu, đáp án và phương án nhiễu của bài điền chỗ trống);
  - `src/features/lessons/dialogueLayout.ts:50`;
  - `src/features/lessons/lectureSegments.ts`: đoạn chữ Hangul trong lời giảng và ví dụ tiếng Hàn thành đoạn đọc bằng tiếng Hàn.
- Modify: `src/features/speech/speech.ts`:
  - dòng đọc có thêm `lang: 'ko'`;
  - `speak(text)` khi `text` có Hangul thì dùng giọng ko-KR của thiết bị, không bao giờ dùng clip;
  - `speakMixed` đọc các dòng `'ko'` bằng giọng thiết bị;
  - `canSpeak()` đúng khi có clip, có giọng Trung, hoặc có giọng Hàn.
- Không đổi: các chỗ kiểm tra chữ Hán chỉ dành cho tiếng Trung (luyện viết, luyện nói, cách viết, `lessonStats` đếm câu luyện nói). Tiếng Hàn không có những tính năng này.
- Test: `src/languages/script.test.ts`, `src/features/lessons/exercises.test.ts`, `src/features/lessons/dialogueLayout.test.ts`, `src/features/lessons/lectureSegments.test.ts`, `src/features/speech/speech.test.ts`

**Interfaces:**
- Produces:
  - `STUDY_TEXT = /[\p{Script=Han}\p{Script=Hangul}]/u`
  - `STUDY_WORD = /^[\p{Script=Han}\p{Script=Hangul}]+$/u`
  - `HANGUL = /\p{Script=Hangul}/u`
  - `pickKoreanVoice(voices: readonly SpeechSynthesisVoice[]): SpeechSynthesisVoice | undefined` (giọng có `lang` bắt đầu bằng `ko`)

- [ ] **Step 1: Write the failing tests.**
  - Bài điền chỗ trống dựng từ câu tiếng Hàn có `blank` trỏ vào 사과를:
    - đáp án là `'사과를'`;
    - các phương án nhiễu lấy từ những cụm Hangul khác của bài.
  - Ô xếp câu của câu `사과를 먹어요 .` gồm `사과를` và `먹어요`, không có `.`.
  - `dialogueLayout` tô sáng được cụm Hangul.
  - `lectureSegments` của ví dụ `{ zh: '사과', pinyin: '' }` cho ra một đoạn đọc tiếng Hàn.
  - Speech, dùng `speechSynthesis` giả như `speech.test.ts` đang làm:
    - có cả giọng `zh-CN` lẫn `ko-KR`: `speak('사과')` đọc bằng giọng `ko-KR`;
    - bật clip: `speak('사과')` vẫn đọc bằng giọng thiết bị, không phát clip;
    - chỉ có giọng `zh-CN`: `speak('사과')` không đọc gì (không có utterance nào), và không gây lỗi;
    - `speak('你好')` vẫn như cũ.
- [ ] **Step 2: Run** `npx vitest run src/languages src/features/lessons src/features/speech`. Expected: FAIL.
- [ ] **Step 3: Implement** theo phần Files.
- [ ] **Step 4: Run** `npm run check`. Expected: PASS, test tiếng Trung không phải sửa.
- [ ] **Step 5: Commit** `feat(learner): Korean text in lessons, read with a Korean voice`

### Task 3: Ngôn ngữ đang học, provider và nút đổi

**Files:**
- Modify: `src/features/settings/settings.ts`. Thêm `studyLanguage?: LanguageCode`. `loadSettings` chỉ giữ trường này khi `isLanguageCode` đúng.
- Create: `src/languages/StudyLanguageProvider.tsx`. Provider lấy `settings.studyLanguage`, nếu chưa có thì dùng `defaultStudyLanguage` theo lớp (`useClassCourses`). Nó đưa `getLanguagePack(code)` vào `LanguagePackContext`.
- Modify: `src/app/AppProviders.tsx`: đặt provider bên trong các provider cài đặt, nội dung và lớp.
- Create: `src/languages/StudyLanguageSwitch.tsx`. Nhóm nút chọn ngôn ngữ, gọi `updateSettings({ studyLanguage })`. Chỉ render khi các khóa đã xuất bản, chưa gỡ, có từ hai ngôn ngữ trở lên.
- Modify: `src/pages/DashboardPage.tsx`: đặt nút đổi ngôn ngữ ở đầu trang chủ.
- Modify: `src/i18n` (en và vi): thêm `studyLanguage.label` = "Ngôn ngữ đang học" / "Studying".
- Test: `src/features/settings/settings.test.ts`, `src/languages/StudyLanguageProvider.test.tsx`, `src/pages/DashboardPage.test.tsx`

**Interfaces:**
- Consumes: `getLanguagePack`, `isLanguageCode`, `LanguagePackContext`, `courseLanguage`
- Produces:
  - `defaultStudyLanguage(classCourses: readonly CourseContent[]): LanguageCode` trả `'ko'` khi danh sách không rỗng và mọi khóa đều là tiếng Hàn, ngược lại trả `'zh'`.
  - `useStudyLanguage(): { code: LanguageCode; set: (code: LanguageCode) => void }`

- [ ] **Step 1: Write the failing tests.**
  - `loadSettings`:
    - đã lưu `studyLanguage: 'ko'` thì giữ `'ko'`;
    - đã lưu `'ja'` thì không có trường này;
    - bản lưu cũ không có trường này thì cũng không có.
  - `defaultStudyLanguage([])` là `'zh'`; hai khóa tiếng Hàn là `'ko'`; một khóa tiếng Hàn với một khóa tiếng Trung là `'zh'`.
  - Provider:
    - chưa có cài đặt và lớp chỉ có khóa tiếng Hàn: `useLanguagePack().code` là `'ko'`;
    - `set('zh')` thì `code` thành `'zh'`, và cài đặt đã lưu có `studyLanguage: 'zh'`.
  - Trang chủ:
    - các khóa đã xuất bản gồm cả tiếng Trung lẫn tiếng Hàn: thấy nhóm "Ngôn ngữ đang học" với hai nút;
    - chỉ có khóa tiếng Trung: không thấy nhóm này.
- [ ] **Step 2: Run** `npx vitest run src/features/settings src/languages src/pages/DashboardPage.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement** theo phần Files.
- [ ] **Step 4: Run** `npm run check`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(learner): choose the language being studied`

### Task 4: Khóa học đi theo ngôn ngữ đang học

**Files:**
- Modify: `src/features/courses/usePublishedCourses.ts`:
  - mặc định chỉ trả khóa của ngôn ngữ đang học;
  - `usePublishedCourses({ anyLanguage: true })` trả mọi khóa.
- Modify: `src/pages/courses/LessonPage.tsx`, `src/pages/courses/CourseGate.tsx`, `src/features/classes/useClassCourses.ts`: dùng `{ anyLanguage: true }`. Thẻ lớp vẫn hiện khóa của mọi ngôn ngữ.
- Modify: `src/pages/courses/CourseGate.tsx`: mở một khóa khác ngôn ngữ đang học thì gọi `useStudyLanguage().set(courseLanguage(course))`.
- Modify: `src/i18n/vi.ts`, `src/i18n/en.ts` (`courses.level`, `courses.summary`): đổi `HSK {level}` thành `{exam} {level}`. Truyền vào đó `getLanguagePack(courseLanguage(course)).levelName` ở `CoursesPage.tsx:62` và `CoursePage.tsx:57-59`. Nhờ vậy khóa tiếng Hàn ghi "TOPIK 1".
- Khóa nhập môn (`intro`) tính theo từng ngôn ngữ: `pickCourseAfterIntro` và gợi ý khóa nhập môn trên trang chủ chỉ xét khóa của ngôn ngữ đang học. Danh sách khóa đã lọc sẵn, nên chỉ cần kiểm tra lại bằng test.
- Test: `src/features/courses/usePublishedCourses.test.ts` (tạo mới nếu chưa có), `src/pages/courses/CoursesPage.test.tsx`, `src/pages/courses/CourseGate.test.tsx` (hoặc file test hiện có của trang khóa)

**Interfaces:**
- Consumes: `useLanguagePack`, `useStudyLanguage`, `courseLanguage`
- Produces: `usePublishedCourses(options?: { anyLanguage?: boolean })` (kiểu trả về như cũ)

- [ ] **Step 1: Write the failing tests.**
  - Đã xuất bản một khóa tiếng Trung "HSK 1" và một khóa tiếng Hàn "Hàn 1":
    - trang Khóa học khi đang học tiếng Hàn chỉ có "Hàn 1";
    - khi đang học tiếng Trung chỉ có "HSK 1".
  - Trang Khóa học khi đang học tiếng Hàn ghi "TOPIK 1" cho khóa có `level: 1`; khóa tiếng Trung vẫn ghi "HSK 1".
  - Có khóa nhập môn tiếng Trung và khóa nhập môn tiếng Hàn: học viên mới đang học tiếng Hàn chỉ được gợi ý khóa nhập môn tiếng Hàn.
  - Đang học tiếng Trung, mở `/courses/han1` thì trang khóa "Hàn 1" hiện ra, và cài đặt đã lưu có `studyLanguage: 'ko'`.
  - Học bài 1 của "Hàn 1": phần Từ vựng 1 giới thiệu 사과 với nghĩa "quả táo". Trả lời đúng một câu thì tiến độ có mục `word:사과`.
- [ ] **Step 2: Run** `npx vitest run src/features/courses src/pages/courses`. Expected: FAIL.
- [ ] **Step 3: Implement** theo phần Files.
- [ ] **Step 4: Run** `npm run check`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(learner): courses follow the language being studied`

### Task 5: Luyện tập, ôn tập, thống kê và các tính năng chỉ có ở tiếng Trung

**Files:**
- Modify: `src/pages/PracticePage.tsx`:
  - tiếng Hàn: tập từ để luyện là từ tiếng Hàn của các khóa đang học, thay cho từ HSK;
  - dạng bài là `settings.exerciseTypes` lọc theo `pack.exerciseTypes`; lọc xong mà rỗng thì dùng `pack.exerciseTypes`.
- Modify: `src/features/settings/components/ExerciseTypesChoice.tsx`: liệt kê `pack.exerciseTypes`.
- Modify: `src/features/practice/exerciseLabels.ts`: với tiếng Hàn, `hanzi-choice` có tên "Chọn từ" / "Pick the word".
- Modify: các nơi đếm từ đến hạn, đã học, khó và lỗi sai trên trang chủ, trang Tiến độ và ôn lỗi sai: chỉ tính các mục có `itemLanguage(id) === pack.code`. Gồm `src/features/progress/stats.ts` (thêm tham số), `src/features/progress/mistakes.ts` và các trang gọi chúng.
- Modify: `src/pages/study/*` và `src/app/AppRoutes.tsx`:
  - Bài đọc, Bộ chủ đề và Ngữ pháp chỉ hiện khi gói có tính năng tương ứng;
  - `/dictionary`, `/readings` và luyện viết chuyển về `/` khi gói không có tính năng đó.
- Modify: `src/app/layout/MainNavigation.tsx`: thêm `3: 'grid-cols-3'` vào `COLUMNS`, và dùng `grid-cols-5` khi không có số khớp (lỗi nhỏ để lại từ bước 1).
- Test: `src/pages/PracticePage.test.tsx`, `src/features/progress/stats.test.ts`, `src/features/progress/mistakes.test.ts`, `src/pages/ProgressPage.test.tsx`, `src/app/AppRoutes.test.tsx`

**Interfaces:**
- Consumes: `itemLanguage`, `useLanguagePack`
- Produces: các hàm đếm trong `stats.ts` và `mistakes.ts` nhận thêm tham số tùy chọn `language?: LanguageCode`. Không truyền thì tính mọi mục như cũ.

- [ ] **Step 1: Write the failing tests.**
  - Tiến độ có `word:你好` và `word:사과`, cả hai đến hạn hôm nay:
    - khi đang học tiếng Hàn, ôn tập hôm nay và số từ đến hạn là 1 (사과);
    - khi đang học tiếng Trung là 1 (你好);
    - chuỗi ngày học giống nhau ở cả hai.
  - Lỗi sai gồm 你好 và 사과: ôn lỗi sai khi đang học tiếng Hàn chỉ có 사과.
  - Luyện tập khi đang học tiếng Hàn:
    - phiên chỉ có từ tiếng Hàn;
    - không có dạng bài pinyin, thanh điệu hay luyện viết;
    - nhãn dạng bài là "Chọn từ".
  - Đang học tiếng Hàn và mở `/dictionary`: chuyển về trang chủ.
  - Đang học tiếng Hàn: trang Học không có mục Bài đọc.
- [ ] **Step 2: Run** `npx vitest run src/pages src/features/progress src/app`. Expected: FAIL.
- [ ] **Step 3: Implement** theo phần Files.
- [ ] **Step 4: Run** `npm run check`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(learner): practice, review and stats per language`

### Task 6: Mở chặn gửi duyệt khóa tiếng Hàn

**Files:**
- Modify: `src/features/content/course.ts`: bỏ lỗi `Khoá tiếng Hàn chưa gửi duyệt được…` cùng comment `shortcut:` đi kèm.
- Test: `src/features/content/course.test.ts`. Hai test của bước 2 trở lại kỳ vọng `errors: []`: "accepts a complete Korean lesson…" và "accepts a Korean dialogue".

- [ ] **Step 1: Sửa hai assertion đó** về `[]`.
- [ ] **Step 2: Run** `npx vitest run src/features/content/course.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement**, tức là bỏ dòng chặn.
- [ ] **Step 4: Run** `npm run check && npm run build && npm run build:admin`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(content): Korean courses can be sent for review`
