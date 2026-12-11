# AI hoàn thiện khoá học — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Trang khoá học có nút "AI hoàn thiện khoá". Nút này chạy lần lượt 6 bước AI sẵn có trên các chỗ còn trống, rồi gửi duyệt khoá cùng các ghi chú ngữ pháp nháp gắn vào khoá, và cuối lượt có báo cáo.

**Architecture:**
- **Lập kế hoạch:** đếm chỗ trống, ước tính lượt AI, chọn ghi chú sẽ gửi duyệt. Phần này là hàm thuần trong `admin/src/content/course/aiComplete.ts`.
- **Chạy các bước:** hàm `runCompletion`, nhận các hàm chạy từng bước từ ngoài vào để test được bằng hàm giả.
- **Giao diện:** `AiCompleteDialog.tsx`, gồm hộp xác nhận và bảng tiến độ.
- **Nối vào trang:** `CourseEditorPage` cung cấp các hàm chạy từng bước, dùng lại `saveNow`, `fixPinyin`, `writeNote` và các hàm có sẵn.

**Tech Stack:** React 19, TypeScript, Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-11-ai-complete-course-design.md`. Đọc cả mục "Ghi chú được gửi duyệt" và "Các điểm đã chốt".

## Global Constraints

- Không thêm thư viện. Không đổi máy chủ, migration hay `ai-fill`.
- Chuỗi admin trong `admin/src/text.ts`, khối `course.complete`.
- **Ô xác nhận quyền đăng do người tick.** Chưa tick, hoặc nguồn của khoá để trống, thì không bắt đầu được.
- Chỉ lấp chỗ trống, không ghi đè. Không xuất bản. Không tự sáng tác hội thoại.
- Chỉ một việc AI chạy mỗi lúc (`aiBusy`). Rời trang lúc đang chạy thì trình duyệt hỏi lại.
- Không chạy `prettier --write`. Giữ kiểu code của dự án.
- `npm run check` phải qua trước mỗi commit.

## Review Focus

- **Hết lượt AI giữa bước 3:** dừng gọn, báo cáo ghi "chạy lại vào ngày mai", và phần đã lưu không mất. Bấm lại thì bước 1 và 2 ghi "không cần". Test ở Task 2.
- **Bấm Dừng:** làm xong việc đang dở rồi dừng, không gọi thêm AI. Test ở Task 2.
- **Một ghi chú gửi duyệt lỗi** (`missing_vi`): khoá và các ghi chú khác vẫn được gửi; báo cáo nêu tên ghi chú và lý do. Test ở Task 2.
- **Khoá đã đủ, không còn chỗ trống:** hộp xác nhận ghi "0 lượt AI", và chỉ còn bước gửi duyệt. Test ở Task 1.
- **Ghi chú nháp do người viết, gắn vào khoá:** có trong danh sách gửi duyệt hiện trong hộp thoại. Ghi chú nháp không gắn vào khoá thì không có. Test ở Task 1.

---

### Task 1: Lập kế hoạch và ước tính (hàm thuần)

**Files:**
- Create: `admin/src/content/course/aiComplete.ts` (+ `aiComplete.test.ts`)
- Create: `admin/src/content/course/questionsRequest.ts`. Chuyển `turnsOf` và phần dựng yêu cầu câu hỏi từ `LessonQuestions.tsx` sang đây. `LessonQuestions` dùng lại, hành vi không đổi.

**Interfaces (Produces):**
```ts
// questionsRequest.ts
export const QUESTIONS_TARGET = 4
export function questionsRequest(lesson: LessonContent): QuestionsRequest | null   // null khi không có hội thoại hoặc đã đủ 4 câu
// aiComplete.ts
export interface CompletionPlan {
  blanks: AiFillItem[]                                   // courseBlanks(course, hanziOf)
  pinyinItems: ReviewItem[]                              // review chưa xem, kind 'uncertain_pinyin'
  pinyinBatches: number                                  // ceil(pinyinTargets(course, pinyinItems).asks.length / PINYIN_MAX_ITEMS)
  grammarPoints: { detail: string; items: ReviewItem[] }[]   // pendingGrammar(course, reviews, seen)
  questionLessons: string[]                              // id bài mà questionsRequest(lesson) !== null
  missingDialogue: { lessonId: string; title: string }[] // bài có dialogue null
}
export function planCompletion(course: CourseContent, reviews: ReviewItem[], seen: ReadonlySet<string>, hanziOf: (id: StudyItemId) => string | undefined): CompletionPlan
export function notesToSubmit(course: CourseContent, grammarRows: ContentRow[]): ContentRow[]   // kind grammar, status draft|changes_requested, slug có trong lesson.grammar của khoá
export function estimateCalls(plan: CompletionPlan, notesToReview: number): number
// = chunkItems(plan.blanks).length + plan.pinyinBatches + plan.grammarPoints.length + plan.questionLessons.length + ceil((notesToReview + plan.grammarPoints.length) / GRAMMAR_REVIEW_MAX_NOTES)
```

- [ ] **Step 1: Viết test hỏng** (`aiComplete.test.ts`, dựng khoá giả):
  - Một bài thiếu nghĩa, một mục pinyin chưa xem (cùng một mục đã xem), một điểm ngữ pháp chưa có ghi chú, một bài có hội thoại với 2 câu hỏi, một bài không có hội thoại. Kế hoạch đếm đúng từng loại; `missingDialogue` có bài không hội thoại.
  - `estimateCalls` của kế hoạch đó, với `notesToReview = 9`, ra đúng tổng theo công thức trên.
  - Khoá đã đủ, không còn chỗ trống: mọi danh sách rỗng, và `estimateCalls` bằng `ceil(notes / 10)`.
  - `notesToSubmit`: giữ ghi chú `draft` hoặc `changes_requested` có slug gắn vào bài; bỏ ghi chú `in_review` hoặc `published`; bỏ ghi chú nháp không gắn vào khoá.
  - `questionsRequest`: bài có 4 câu thì null; bài không có hội thoại thì null; bài có 1 câu thì `count = 3`.
- [ ] **Step 2:** Chạy `npx vitest run admin/src/content/course/aiComplete.test.ts`. Expected: FAIL.
- [ ] **Step 3: Viết code.** Chuyển `turnsOf` sang `questionsRequest.ts`; `LessonQuestions` gọi `questionsRequest(lesson)`. Test sẵn có của `LessonQuestions` vẫn phải qua.
- [ ] **Step 4:** Chạy `npx vitest run admin/src/content/course`, rồi `npm run check`. Expected: PASS.
- [ ] **Step 5: Commit** `Admin course: plan what AI can fill and estimate its calls`

### Task 2: Chạy các bước và lập báo cáo

**Files:** Create `admin/src/content/course/runCompletion.ts` (+ test)

**Interfaces:**
```ts
export type StepId = 'fill' | 'pinyin' | 'grammar' | 'questions' | 'review' | 'submit'
export interface StepResult { done: number; failed: { name: string; reason: string }[] }
export interface CompletionSteps {            // mỗi hàm tự lưu phần đã làm; ném lỗi để dừng cả lượt
  fill(): Promise<StepResult>
  pinyin(): Promise<StepResult>
  grammar(): Promise<StepResult>
  questions(): Promise<StepResult>
  review(): Promise<StepResult>
  submit(): Promise<StepResult>
}
export interface CompletionReport {
  steps: { id: StepId; state: 'done' | 'skipped' | 'stopped' | 'not_run'; result?: StepResult }[]
  stoppedBy: 'daily_limit' | 'stop' | 'error' | null
  error?: string
  missingDialogue: { lessonId: string; title: string }[]
}
export async function runCompletion(
  steps: CompletionSteps,
  plan: CompletionPlan,
  opts: { signal: AbortSignal; onStep: (id: StepId) => void; missingDialogue: CompletionPlan['missingDialogue'] },
): Promise<CompletionReport>
```
- Chạy các bước theo thứ tự trong `StepId`.
- **Bỏ qua** (`skipped`, không gọi hàm) bước mà kế hoạch không có gì để làm: `fill` khi `blanks` rỗng, `pinyin` khi `pinyinBatches === 0`, `grammar` khi `grammarPoints` rỗng, `questions` khi `questionLessons` rỗng. `review` và `submit` luôn chạy.
- Kiểm tra `signal.aborted` **trước mỗi bước**. Đã dừng thì bước đó và các bước sau là `not_run`, và `stoppedBy = 'stop'`.
- Hàm của một bước ném `AiFillError('daily_limit')` thì bước đó là `stopped`, và `stoppedBy = 'daily_limit'`. Ném lỗi khác thì `stoppedBy = 'error'`, kèm `error` là thông báo lỗi.
- Các bước sau một bước bị dừng là `not_run`.

- [ ] **Step 1: Viết test hỏng**, dùng `CompletionSteps` giả bằng `vi.fn`:
  - Chạy đủ 6 bước theo thứ tự, và bỏ qua bước không có gì để làm.
  - `grammar` ném `daily_limit` thì `fill` và `pinyin` là `done`, `grammar` là `stopped`, các bước sau là `not_run`, và `submit` **không** được gọi.
  - Đã abort trước bước `questions` thì `questions`, `review` và `submit` là `not_run`.
  - `submit` trả về `failed: [{ name: 'ba-ju', reason: 'missing_vi' }]` thì báo cáo giữ nguyên danh sách này, và `stoppedBy = null`.
  - Báo cáo chứa `missingDialogue`.
- [ ] **Step 2:** Chạy `npx vitest run admin/src/content/course/runCompletion.test.ts`. Expected: FAIL.
- [ ] **Step 3: Viết code.**
- [ ] **Step 4:** Chạy lại lệnh trên, rồi `npm run check`. Expected: PASS.
- [ ] **Step 5: Commit** `Admin course: run the completion steps in order and report`

### Task 3: Hộp xác nhận, tiến độ và nối vào trang khoá

**Files:**
- Create: `admin/src/content/course/AiCompleteDialog.tsx` (+ test)
- Modify: `admin/src/content/course/CourseEditorPage.tsx` (+ test), `admin/src/text.ts`

**Interfaces:**
- Consumes: Task 1 và Task 2. Dùng thêm `callAiFill`, `chunkItems`, `applyCourseFill` (bước 1); `fixPinyin` (bước 2); `writeNote` (bước 3); `callQuestions` + `questionsRequest` + `saveNow` (bước 4); `callGrammarReview` + `toReviewNote` + `loadReviews` / `saveReviews` + `labelFor` (bước 5); `listContent` + `notesToSubmit` + `saveContent` + `submitContent` (bước 6).
- **Sửa `writeNotes` / `writeNote`:** ném `AiFillError('daily_limit')` ra ngoài thay vì chỉ báo toast, để bước 3 dừng đúng. Nút "AI viết cả n ghi chú" hiện có vẫn báo toast như cũ, bằng cách bắt lỗi ở nút đó.
- **Hàm chạy từng bước, trong `CourseEditorPage`:**
  - **`fill`:** mỗi lô của `chunkItems(planCompletion(...).blanks)` gọi `callAiFill('course', batch)` rồi `applyAiFill`.
  - **`pinyin`:** `fixPinyin(plan.pinyinItems, …)`.
  - **`grammar`:** lần lượt `writeNote(point.items)`. Lỗi AI khác `daily_limit` thì ghi vào `failed` rồi đi tiếp.
  - **`questions`:** mỗi bài trong `questionLessons` gọi `callQuestions(questionsRequest(lesson))`, bỏ câu trùng như `LessonQuestions`, rồi `saveNow` thêm vào cuối `questions` của bài.
  - **`review`:** lấy `notesToSubmit(latest course, listContent grammar)`, chỉ giữ ghi chú có `labelFor` là `pending`, rồi soát theo lô 10 và `saveReviews`.
  - **`submit`:**
    - Với khoá: `saveContent(row, content, sourceKhoá, true)` rồi `submitContent`.
    - Với từng ghi chú trong `notesToSubmit`: `saveContent(note, note.draft, note.source || sourceGhiChú, true)` rồi `submitContent`.
    - Mỗi lỗi ghi vào `failed` bằng `{ name: slug, reason: thông báo lỗi tiếng Việt }`, rồi đi tiếp.
- **Hộp xác nhận** (theo bản phác trong spec):
  - Số chỗ trống của từng bước và ước tính `estimateCalls`, kèm dòng giới hạn `text.course.complete.limitNote` ("Giới hạn: {limit} lượt/người/ngày, đổi ở trang AI"). Đọc `daily_limit` từ `ai_settings` nếu admin đọc được; nếu không thì bỏ phần số.
  - Danh sách ghi chú sẽ gửi duyệt, thu gọn trong `<details>`.
  - Ô "Nguồn của khoá" (điền sẵn `source`) và ô "Nguồn của các ghi chú chưa có nguồn" (mặc định "Tự soạn (AI hỗ trợ)").
  - Ô xác nhận. Nút "Bắt đầu" bị vô hiệu khi chưa tick hoặc nguồn của khoá trống.
- **Khi chạy:** danh sách 6 bước với trạng thái ✓ / ▶ / · / "không cần", nút Dừng (`AbortController`), `aiBusy`, và cảnh báo `beforeunload`.
- **Báo cáo:** từng bước kèm số đã làm, các mục lỗi, lý do dừng, và danh sách bài thiếu hội thoại kèm gợi ý "Dựng lại từ PDF".
- Nút **"AI hoàn thiện khoá"** đặt cạnh các nút Lưu / Gửi duyệt; bị vô hiệu khi `aiBusy`.

- [ ] **Step 1: Viết test hỏng** (`AiCompleteDialog.test.tsx` cho hộp thoại; `CourseEditorPage.test.tsx` mock `aiApi` và `contentApi` cho cả luồng):
  - Hộp thoại: chưa tick thì nút Bắt đầu bị vô hiệu; nguồn khoá trống thì cũng bị vô hiệu; hiện đúng ước tính và danh sách ghi chú.
  - Cả luồng: khoá có một chỗ thiếu nghĩa và một ghi chú nháp gắn vào bài. Bấm Bắt đầu thì `callAiFill` được gọi, ghi chú được `saveContent` với `source_confirmed = true`, và `submitContent` được gọi cho cả khoá lẫn ghi chú. Báo cáo hiện ra.
  - `callGrammarNote` ném `daily_limit` thì báo cáo có "Hết lượt AI hôm nay", và `submitContent` không được gọi.
- [ ] **Step 2:** Chạy `npx vitest run admin/src/content/course`. Expected: FAIL.
- [ ] **Step 3: Viết code.**
- [ ] **Step 4:** Chạy lại lệnh trên, rồi `npm run check`. Expected: PASS.
- [ ] **Step 5: Commit** `Admin course: "AI completes the course" — confirm, run, report`
