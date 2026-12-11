# Bài học chia phần theo loại — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Mỗi bài có các phần theo loại (Từ vựng 1…, Ngữ pháp, Bài khoá, Kiểm tra, Luyện nói). Người học chọn phần trên một trang bài mới. Bài xong khi mọi phần bắt buộc xong, và tiến độ cũ được giữ.

**Architecture:**
- Giữ cơ chế "bài con" có mã `<id>~<hậu tố>` do `splitLesson` tạo khi tải khoá. Loại của một phần suy ra từ hậu tố.
- Lộ trình, trạng thái và Học tiếp chuyển sang làm việc theo **bài** (nhóm phần), qua các hàm thuần trong `path.ts`. Các hàm này nhận trạng thái đã ghép tiến độ cũ (`withLegacyParts`).
- `buildLessonSteps` dựng bước theo loại phần. Thêm trang bài `LessonOverviewPage`.

**Tech Stack:** React 19, react-router, TypeScript, Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-11-lesson-parts-by-type-design.md`. Đọc cả mục "Các điểm đã chốt sau khi đọc thử".

## Global Constraints

- Không thêm thư viện. Không đổi `CourseContent`, không đổi admin.
- Chuỗi mới có trong `src/i18n/vi.ts` và `en.ts`.
- Nút bấm cao tối thiểu 44 px. Giao diện sáng và tối đều đúng.
- **Phần bắt buộc** chỉ tính từ nội dung bài, không tính theo máy: Từ vựng, Ngữ pháp, Bài khoá, và Kiểm tra (khi `canTestOut`). Luyện nói **không** bắt buộc.
- **Chỉ phần Từ vựng** gọi `introduceItem`. Màn tổng kết chỉ đếm từ mới ở phần Từ vựng.
- Không xoá mã tiến độ cũ khỏi dữ liệu lưu.
- `npm run check` phải qua trước mỗi commit.

## Review Focus

- **Học viên đã xong bài theo mã cũ** (`~1..~n`, hoặc mã không hậu tố với bài ngắn): lộ trình vẫn hiện xong, bài sau mở. Test ở Task 1.
- **Bài không có hội thoại** (như bài 13): không có phần `~d`, và bài vẫn xong được khi xong các phần còn lại. Test ở Task 1.
- **Máy không ghi âm được:** trang bài không hiện Luyện nói, nhưng bài vẫn xong được. Mở `~s` bằng URL thì không treo. Test ở Task 2 và Task 3.
- **Học xong phần cuối của bài:** nút Tiếp mở trang bài của bài sau, không mở một phần của bài cũ. Test ở Task 3.
- **Link kiểm tra vượt cũ có mã phần** (`/lessons/l1~2/test`): vẫn chạy với cả bài. Test ở Task 3.

---

### Task 1: Chia phần theo loại, trạng thái theo bài, giữ tiến độ cũ (hàm thuần)

**Files:**
- Modify: `src/features/courses/lessonParts.ts` (+ `lessonParts.test.ts`)
- Modify: `src/features/courses/coursePath.ts` (+ test)
- Modify: `src/features/courses/path.ts` (+ `path.test.ts`)

**Interfaces (Produces):**
```ts
// lessonParts.ts
export type PartKind = 'vocab' | 'grammar' | 'text' | 'review' | 'speak'
export const PART_SIZE = 8                         // giữ
export function partKind(id: string): PartKind | null   // '~v<n>'→vocab, '~g'→grammar, '~d'→text, '~t'→review, '~s'→speak; không hậu tố → null
export const lessonIdOf = (id: string) => string        // bỏ '~...'
export const isRequiredPart = (id: string) => boolean   // partKind !== 'speak'
export function splitLesson(lesson: LessonContent): LessonContent[]   // mọi bài, thứ tự v1..vn, g, d, t, s
export function splitCourse(course: CourseContent): CourseContent     // luôn chia
// coursePath.ts
export interface LessonGroup { id: string; title: LocalizedText; parts: LessonContent[] }   // giữ
export function groupParts(chapter: CourseChapter): LessonGroup[]     // tên nhóm = tên phần bỏ đoạn ' · …' cuối cùng
export function requiredParts(group: LessonGroup): LessonContent[]
export function isGroupDone(group: LessonGroup, state: CourseState | undefined): boolean
export function courseProgress(course, state): { done: number; total: number }   // đếm nhóm xong
// path.ts
export type LessonStatus = 'done' | 'open' | 'locked'                   // giữ
export function withLegacyParts(course: CourseContent, state: CourseState | undefined): CourseState | undefined
export function groupStatus(course: CourseContent, state: CourseState | undefined, groupId: string): LessonStatus
export function continueLesson(course, state): LessonContent | undefined  // trả về một phần
export function nextPart(course, state, partId: string): { part: LessonContent } | { group: LessonGroup } | undefined
export function findGroup(course: CourseContent, groupId: string): LessonGroup | undefined
```
- **Nội dung từng phần.** Lấy đúng bảng trong spec:
  - `~v<k>`: `words` của phần đó; `sentences` là câu mẫu (không phải `blank`) có phần cuối cùng chứa chữ trong câu là `k`. Câu không chứa từ nào của bài đi về `~v1`. `grammar: []`, `dialogue: null`, `questions: []`.
  - `~g`: `grammar` của bài; `sentences` chỉ gồm câu `blank`; `words` = **mọi từ của bài** (dùng làm phương án nhiễu).
  - `~d`: `dialogue` và `questions`; `words` = mọi từ của bài; `sentences: []`.
  - `~t` và `~s`: mang **nguyên nội dung bài**, chỉ đổi `id` và `title`.
- **Điều kiện có phần:**
  - `~g` khi `grammar.length > 0`;
  - `~d` khi `dialogue` khác null;
  - `~t` khi `canTestOut(lesson)` (import từ `../lessons/steps.ts`);
  - `~s` khi có câu mẫu không `blank` có chữ Hán.
- **Tên phần:** `<tên bài> · <tên phần>`. vi: `Từ vựng {k}`, `Ngữ pháp`, `Bài khoá`, `Kiểm tra`, `Luyện nói`. en: `Vocabulary {k}`, `Grammar`, `Text`, `Review`, `Speaking`. Đây là chuỗi cố định trong `lessonParts.ts`, như hậu tố "Phần" hiện nay.
- **`groupStatus`:** quy tắc của `lessonStatus` hiện nay, áp dụng trên danh sách nhóm của cả khoá, với "xong" = `isGroupDone`.
- **`continueLesson`:**
  - Nếu `state.current.lessonId` là một phần **bắt buộc** chưa xong, thuộc nhóm không khoá, trả về phần đó.
  - Nếu không, lấy nhóm đầu tiên có trạng thái `open` và trả về phần bắt buộc đầu tiên chưa xong của nhóm đó.
- **`nextPart`:** trả về phần bắt buộc chưa xong kế tiếp trong cùng nhóm, xét theo thứ tự, vòng về đầu nhóm. Nếu nhóm đã xong thì trả `{ group }` là nhóm sau trong khoá. Hết khoá thì `undefined`.
- **`withLegacyParts`:** với mỗi nhóm, mã cũ là `<id>~1..~n` khi tổng số từ của các phần `~v` lớn hơn `PART_SIZE`, với `n = ceil(tổng/8)`; còn lại là `<id>`. Nếu mọi mã cũ đều có trong `state.lessons`, thêm một mục cho mỗi phần bắt buộc chưa có: `score` = điểm thấp nhất của các mã cũ, `at` = thời điểm muộn nhất. Trả về một **đối tượng mới**, không sửa `state` gốc. `state` undefined thì trả undefined.
- **Xoá `lessonStatus` và `lessonAfter`.** Task 3 cập nhật nơi gọi. Task này giữ cho `npm run check` qua bằng cách sửa tối thiểu những nơi gọi đó, ví dụ thay `lessonStatus(course, state, p.id)` bằng `groupStatus(course, state, lessonIdOf(p.id))`.

- [ ] **Step 1: Viết test hỏng.**
  - **`lessonParts.test.ts`**, dựng bài giả:
    - Bài 20 từ có 2 ghi chú ngữ pháp, 1 câu `blank`, 3 câu mẫu (một câu chỉ dùng từ thứ 15, một câu không có từ nào của bài), hội thoại và 5 câu hỏi. `splitLesson` ra các mã `['l~v1','l~v2','l~v3','l~g','l~d','l~t','l~s']`, với số từ 7/7/6. Câu dùng từ thứ 15 nằm ở `~v3`; câu không có từ của bài nằm ở `~v1`; câu `blank` nằm ở `~g`.
    - Bài 4 từ, không có ngữ pháp và hội thoại, 1 câu mẫu ra `['s~v1','s~s']`. Phần `~t` không có, vì `canTestOut` cần 5.
    - Bài không có hội thoại thì không có `~d`.
    - `partKind('x~v2') === 'vocab'`, `partKind('x~s') === 'speak'`, `partKind('x') === null`; `isRequiredPart('x~s') === false`.
    - Tên phần: `'Chào · Từ vựng 1'`; nhóm lại bằng `groupParts` thì ra tên `'Chào'`.
  - **`path.test.ts`:**
    - Nhóm 1 xong mọi phần bắt buộc, trừ `~s`: `groupStatus` của nhóm 2 là `open`, của nhóm 1 là `done`.
    - Nhóm 1 thiếu `~d`: nhóm 2 `locked`.
    - Phần đã xong ở nhóm 3 (do xếp lớp): nhóm 2 `open`.
    - `continueLesson` khi `current` là `l2~g` chưa xong thì ra `l2~g`. Khi `current` là `l1~s` thì bỏ qua và ra phần bắt buộc đầu tiên chưa xong.
    - `nextPart(course, state, 'l1~v1')` ra `l1~g` khi `~v2` đã xong. Phần cuối của nhóm đã xong thì ra `{ group: nhóm 2 }`.
    - **Tiến độ cũ:** state chỉ có `l1~1`, `l1~2`, `l1~3` (bài 20 từ) với điểm 0.9, 0.8, 1. Sau `withLegacyParts`, nhóm 1 xong, mọi phần bắt buộc có `score` 0.8, và state gốc không đổi. Chỉ có `l1~1` thì nhóm 1 chưa xong. Bài 4 từ có mã cũ `s` thì xong.
  - **`coursePath.test.ts`:** `courseProgress` đếm nhóm xong và bỏ qua `~s`.
- [ ] **Step 2: Chạy và thấy hỏng.** Chạy `npx vitest run src/features/courses`. Expected: FAIL.
- [ ] **Step 3: Viết code** theo phần Interfaces. Sửa tối thiểu những nơi gọi hàm đã xoá.
- [ ] **Step 4: Chạy lại** `npx vitest run src/features/courses`. Expected: PASS. Rồi chạy `npm run check`. Test UI cũ đang dựa vào mã `~1` hay `lessonAfter` thì sửa cho hợp, và ghi lại thành Ruling.
- [ ] **Step 5: Commit** `Courses: lesson parts by type, status by lesson, old progress kept`

### Task 2: Dựng bước theo loại phần

**Files:**
- Modify: `src/features/lessons/steps.ts` (+ `steps.test.ts`)
- Modify: `src/features/lessons/LessonPlayer.tsx`, gồm `introduceItem` và `newWords`
- Modify: i18n nếu cần thêm nhãn khối `speak`

**Interfaces:**
- Consumes: `partKind` (Task 1).
- Produces: `buildLessonSteps(lesson, deps, maxSteps?)` giữ chữ ký nhưng dựng theo `partKind(lesson.id)`:
  - `vocab`: thẻ giới thiệu, bài luyện từ, ghép nghĩa, bài xếp câu cho câu của phần, bài viết chữ. **Không có** ngữ pháp, hội thoại, khối `check`, nói.
  - `grammar`: ghi chú và câu điền chỗ trống (phương án nhiễu lấy từ `lesson.words`). Không có thẻ giới thiệu.
  - `text`: hội thoại và câu hỏi. Không có thẻ giới thiệu.
  - `review`: `TEST_OUT_QUESTIONS` câu có chấm điểm, rút từ cả bài như `quizSteps`, đánh `section: 'check'`.
  - `speak`: mỗi câu mẫu có chữ Hán (tối đa 5) là một bước `speak`, nhưng chỉ khi `deps.canRecord`; nếu không thì `[]`.
  - `null` (không hậu tố, dùng cho kiểm tra vượt và xếp lớp qua `quizSteps`): dựng đủ mọi loại như hiện nay, bỏ khối `check`.
  - `quizSteps` luôn dựng theo chế độ đủ mọi loại, bất kể hậu tố.
- **`LessonPlayer`:**
  - `lesson.words.forEach(introduceItem)` chỉ chạy khi `partKind(lesson.id) === 'vocab'`. `newWords` bằng 0 với các phần khác.
  - Không có bước nào thì hiện `t('lesson.noSteps')` ("Phần này chưa có bài tập trên máy này.") cùng nút Thoát gọi `onExit`, không đánh dấu xong.

- [ ] **Step 1: Viết test hỏng** (`steps.test.ts`, dùng deps giả sẵn có trong file):
  - Phần `~v1` có `intro`, không có bước `grammar`, `dialogue`, `speak`, và không có `section === 'check'`.
  - Phần `~g` không có `intro`, có `grammar`.
  - Phần `~d` có `dialogue` và các câu hỏi, không có `intro`.
  - Phần `~t` có đúng `min(TEST_OUT_QUESTIONS, số câu)` bước, đều có chấm điểm và đều `section === 'check'`.
  - Phần `~s`: `canRecord: true` ra 1 đến 5 bước `speak`; `canRecord: false` ra `[]`.
  - Test của `LessonPlayer` (sẵn có) hoặc test mới:
    - học xong `~d` thì không gọi `introduceItem`;
    - học xong `~v1` thì gọi cho mỗi từ;
    - `~s` với `canRecord` false hiện "Phần này chưa có bài tập trên máy này."
- [ ] **Step 2: Chạy và thấy hỏng.** Chạy `npx vitest run src/features/lessons`. Expected: FAIL.
- [ ] **Step 3: Viết code.**
- [ ] **Step 4: Chạy lại** `npx vitest run src/features/lessons`. Expected: PASS. Rồi chạy `npm run check`.
- [ ] **Step 5: Commit** `Lessons: steps built per part type; only vocabulary parts introduce words`

### Task 3: Trang bài, điều hướng, kiểm tra vượt và xếp lớp

**Files:**
- Create: `src/pages/courses/LessonOverviewPage.tsx` (+ test)
- Modify:
  - `src/pages/courses/LessonPage.tsx`: `lessonId` không có `~` thì render `LessonOverviewPage`. `onNext` dùng `nextPart`; `onExit` về trang bài.
  - `src/pages/courses/CoursePage.tsx`: nút tròn link tới trang bài `/courses/:slug/lessons/:groupId`; trạng thái lấy từ `groupStatus` và `withLegacyParts`. Thẻ Học tiếp vẫn mở thẳng phần, và các vạch đếm phần bắt buộc.
  - `src/pages/courses/TestOutPage.tsx`: nhận mã bài; mã có `~` thì dùng `lessonIdOf`. Quiz dùng phần `~t`, nếu không có thì dùng nhóm. Qua thì `markLessonsDone(slug, requiredParts(group).map(p => p.id), value)`.
  - `src/pages/courses/PlacementPage.tsx`: `markLessonsDone` với mọi phần bắt buộc của các chương đã qua.
  - `ContinueCard.tsx`, `CourseToday.tsx`, `CoursesPage.tsx` (đếm bài xong bằng `courseProgress`): đọc state qua `withLegacyParts`.
  - `src/i18n/vi.ts`, `en.ts`.

**Interfaces:**
- Consumes: Task 1 (`findGroup`, `groupStatus`, `requiredParts`, `isGroupDone`, `continueLesson`, `nextPart`, `withLegacyParts`, `partKind`, `lessonIdOf`) và Task 2.
- **Trang bài** (theo bản phác trong spec):
  - Link "← {tên khoá}" về trang khoá. Tiêu đề `Bài {số thứ tự trong khoá} · {tên}`. Thanh tiến độ phần bắt buộc `{done}/{total}`.
  - Một danh sách `<ul>`, mỗi phần một `<li>` chứa link (hoặc chữ thường khi bài khoá). Link có tên phần, dòng phụ và điểm `{percent}%` hoặc `—`, kèm ✓ khi xong.
  - Tên đọc được của link: `t('lessonOverview.partLabel', { name, status })`, với `status` là "đã xong, 88%" hoặc "chưa học".
  - Phần `~s` chỉ hiện khi `canRecord()`.
  - Nút `t('lessonOverview.continue', { part })` mở `continueLesson` giới hạn trong nhóm, tức phần bắt buộc đầu tiên chưa xong.
  - Link Kiểm tra vượt khi `canTestOut`. Bài khoá thì hiện `t('lessonOverview.locked')`.
- **Chuỗi:**

  | Khoá | vi | en |
  |---|---|---|
  | `lessonOverview.back` | `← {course}` | `← {course}` |
  | `lessonOverview.title` | `Bài {n} · {title}` | `Lesson {n} · {title}` |
  | `lessonOverview.progress` | `{done}/{total} phần` | `{done}/{total} parts` |
  | `lessonOverview.continue` | `Học tiếp: {part}` | `Continue: {part}` |
  | `lessonOverview.locked` | `Học xong bài trước để mở bài này.` | `Finish the previous lesson to open this one.` |
  | `lessonOverview.partLabel` | `{name}, {status}` | `{name}, {status}` |
  | `lessonOverview.partDone` | `đã xong, {percent}%` | `done, {percent}%` |
  | `lessonOverview.partTodo` | `chưa học` | `not started` |
  | `lessonOverview.vocabWords` | chữ Hán nối bằng ", " | như vi |
  | `lessonOverview.grammarSub` | tên ghi chú đầu | như vi |
  | `lessonOverview.textSub` | `Hội thoại · {count} câu` | `Dialogue · {count} lines` |
  | `lessonOverview.reviewSub` | `Ôn lại cả bài` | `Review the whole lesson` |
  | `lessonOverview.speakSub` | `Không tính vào tiến độ` | `Doesn't count towards progress` |

  Tên phần (Từ vựng {k}, …) dùng chung với tên trong Task 1. Số câu của hội thoại là tổng số câu trong các đoạn (`paragraphs[].sentences`).

- [ ] **Step 1: Viết test hỏng** (`LessonOverviewPage.test.tsx` và `CoursePages.test.tsx`, dùng `renderWithProviders(<AppRoutes />, { path, storage, contentConfig, fetchFn })` như test sẵn có; khoá giả có 2 bài, bài 1 gồm 10 từ, ngữ pháp, hội thoại và đủ câu cho `~t`):
  - `/courses/k/lessons/l1` hiện link "Từ vựng 1", "Từ vựng 2", "Ngữ pháp", "Bài khoá", "Kiểm tra", cùng "0/5 phần".
  - Tiến độ có `l1~v1` với điểm 0.88: dòng Từ vựng 1 có tên "Từ vựng 1, đã xong, 88%". Nút là "Học tiếp: Từ vựng 2".
  - `/courses/k/lessons/l2` khi bài 1 chưa xong: có "Học xong bài trước để mở bài này." và không có link phần.
  - Trang khoá: nút tròn của bài 1 trỏ tới `/courses/k/lessons/l1`.
  - Tiến độ cũ `l1~1`, `l1~2` (bài 10 từ) đã xong: trang khoá hiện bài 1 xong và bài 2 mở.
  - Học xong `l1~d` khi mọi phần bắt buộc khác đã xong: nút Tiếp ở màn tổng kết trỏ tới `/courses/k/lessons/l2`.
  - Kiểm tra vượt: `/courses/k/lessons/l1~1/test` mở quiz của bài 1. Qua thì mọi phần bắt buộc của `l1` xong.
  - Xếp lớp, cập nhật test sẵn có: qua chương đầu thì các phần bắt buộc của bài trong chương đó xong.
- [ ] **Step 2: Chạy và thấy hỏng.** Chạy `npx vitest run src/pages/courses src/features/courses`. Expected: FAIL.
- [ ] **Step 3: Viết code.**
- [ ] **Step 4: Chạy lại lệnh trên.** Expected: PASS. Rồi chạy `npm run check`.
- [ ] **Step 5: Commit** `Courses: lesson page lists its parts; path, next, test-out and placement work by lesson`
