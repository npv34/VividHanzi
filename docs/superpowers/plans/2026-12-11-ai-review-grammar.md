# AI soát ghi chú ngữ pháp — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ở danh sách Chờ duyệt, admin bấm "AI soát ghi chú ngữ pháp". AI gắn ✓ hoặc ⚠ kèm lý do cho từng ghi chú. "Chọn các mục AI thấy ổn" tick sẵn các mục ✓ để duyệt hàng loạt như hiện nay.

**Architecture:**
- `ai-fill` có thêm loại `grammar_review`, theo khuôn `reviewFixes.ts` (parse/build/parse reply, mỗi gọi 1 lượt AI).
- Phía admin có module thuần `admin/src/ai/grammarReview.ts`: chia lô 10, lưu kết quả vào `localStorage` theo `id` và `updatedAt`.
- `ContentListPage` khi đang ở trang Chờ duyệt (`publish === true`) có thêm nút, nhãn từng dòng và nút "Chọn các mục AI thấy ổn".

**Tech Stack:** Supabase Edge Function (Deno, test bằng Vitest như các file `ai-fill` khác), React 19, TypeScript, Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-11-ai-review-grammar-design.md`. Đọc cả mục "Các điểm đã chốt".

## Global Constraints

- Không thêm thư viện. Không đổi bảng hay migration.
- Mỗi lần gọi `grammar_review` gồm 1 đến 10 ghi chú, tốn 1 lượt AI.
- Một mục chỉ được coi là ✓ khi AI trả `ok: true` cho đúng `id` đó **và** đúng `updatedAt` hiện tại. Thiếu kết quả nghĩa là "Chưa soát". `ok: false` mà không có issues thì vẫn là ⚠, với lý do "AI không nêu lý do".
- AI không sửa nội dung, không duyệt. Người bấm "Duyệt và xuất bản" như hiện nay.
- Chuỗi admin trong `admin/src/text.ts`.
- `npm run check` phải qua trước mỗi commit.

## Review Focus

- **Ghi chú bị sửa sau khi soát:** nhãn về "Chưa soát" và không bị "Chọn các mục AI thấy ổn" chọn. Test ở Task 2.
- **AI trả thiếu một mục trong lô:** mục đó "Chưa soát", không phải ✓. Test ở Task 1 (parse) và Task 2 (lưu).
- **Hết lượt AI giữa chừng** (`daily_limit` ở lô 3): giữ kết quả lô 1–2, báo lỗi, nút soát hiện đúng số mục còn lại. Test ở Task 2.
- **Bấm Dừng:** không gửi lô tiếp theo, giữ các kết quả đã có. Test ở Task 2.
- **Trang danh sách không phải Chờ duyệt, hoặc người xem không phải admin:** không có nút soát, không có nhãn. Test ở Task 2.

---

### Task 1: `ai-fill` loại `grammar_review` và hàm gọi phía admin

**Files:**
- Create: `supabase/functions/ai-fill/grammarReview.ts` (+ `grammarReview.test.ts`)
- Modify: `supabase/functions/ai-fill/index.ts`: thêm nhánh parse (`bodyKind === 'grammar_review'`) và nhánh xử lý, theo khuôn `grammar_note`. Kết quả trả về là `respond(200, { results })`.
- Modify: `admin/src/ai/aiApi.ts` (+ `aiApi.test.ts`)

**Interfaces (Produces):**
```ts
// supabase/functions/ai-fill/grammarReview.ts
export const GRAMMAR_REVIEW_MAX_NOTES = 10
export interface ReviewNote { id: string; word: string; pinyin: string; title: string; pattern: string; explanation: string; examples: { zh: string; translation: string }[] }
export interface ReviewResult { id: string; ok: boolean; issues: string[] }
export function parseGrammarReviewRequest(body: unknown): ({ ok: true; kind: 'grammar_review'; notes: ReviewNote[] }) | { ok: false; status: 400; error: 'bad_request' }
export function buildGrammarReviewRequest(notes: ReviewNote[], model: string, opts?: { jsonMode?: boolean }): ChatRequest
export function parseGrammarReviewReply(body: unknown, askedIds: Set<string>): ReviewResult[] | null
// admin/src/ai/aiApi.ts
export async function callGrammarReview(client: SupabaseClient, notes: ReviewNote[]): Promise<ReviewResult[]>
```
- **Giới hạn trong `parse…Request`:**
  - `notes` có 1 đến 10 phần tử;
  - `id` là chuỗi khác rỗng, không trùng nhau;
  - giới hạn độ dài riêng, export `REVIEW_LIMITS = { word: 100, pinyin: 200, title: 200, pattern: 300, explanation: 4000, zh: 300, translation: 500 }`. Không dùng `LIMITS` của `request.ts`: `context` = 300 quá ngắn cho phần giải thích;
  - `examples` tối đa 8 câu;
  - trường thiếu hoặc sai kiểu thì `bad_request`.
- **Câu lệnh** (system prompt, tiếng Việt như `GRAMMAR_PROMPT`):
  - Vai trò: người soát giáo trình tiếng Trung cho người Việt mới học.
  - 5 điều cần kiểm tra:
    1. giải thích và mẫu câu có đúng không;
    2. câu ví dụ có tự nhiên, đúng ngữ pháp và dùng đúng điểm ngữ pháp không;
    3. bản dịch có khớp không;
    4. pinyin của từ và của mẫu câu có đúng không;
    5. có gì gây hiểu nhầm không.
  - Lỗi chính tả nhỏ hoặc cách diễn đạt khác mà vẫn đúng thì **không** tính là vấn đề.
  - Trả JSON `{"results":[{"id","ok","issues"}]}`, mỗi mục tối đa 3 câu ngắn bằng tiếng Việt.
  - `max_tokens` dùng `IMPORT_MAX_TOKENS`.
- **`parseGrammarReviewReply`:**
  - Đọc `choices[0].message.content` như `parseGrammarNoteReply`.
  - Bỏ `id` không có trong `askedIds`, và bỏ mục trùng `id`.
  - `ok` phải là boolean. `ok: true` thì `issues = []`. Với `ok: false`: lọc issues về chuỗi khác rỗng, cắt mỗi chuỗi tối đa 300 ký tự, lấy tối đa 3.
  - Không đọc được JSON, hoặc không còn mục hợp lệ nào, thì trả `null`.
- **`callGrammarReview`:** `invokeAiFill(client, { kind: 'grammar_review', notes })`, đọc `data.results`. Không phải mảng thì `AiFillError('provider_error')`. Lọc phần tử có `id: string`, `ok: boolean` và `issues: string[]`.

- [ ] **Step 1: Viết test hỏng.**
  - **`grammarReview.test.ts`**, theo `reviewFixes.test.ts`, dùng `reply(...)`:
    - 0 hoặc 11 ghi chú thì `{ ok: false }`; `id` trùng thì `{ ok: false }`; 1 ghi chú hợp lệ thì `{ ok: true, kind: 'grammar_review' }`;
    - `buildGrammarReviewRequest` có system prompt chứa "không tính", user message chứa `id` của ghi chú, và có `response_format` khi `jsonMode`;
    - reply `{ results: [{id:'a',ok:true,issues:['x']}, {id:'zz',ok:true,issues:[]}, {id:'b',ok:false,issues:['','Sai 1','Sai 2','Sai 3','Sai 4']}] }` với `askedIds {a,b,c}` ra `[{id:'a',ok:true,issues:[]},{id:'b',ok:false,issues:['Sai 1','Sai 2','Sai 3']}]`. Mục `c` thiếu nên không có trong kết quả;
    - nội dung không phải JSON thì `null`.
  - **`aiApi.test.ts`:** `callGrammarReview` gửi `{ kind: 'grammar_review', notes }` và trả `results`; `results` không phải mảng thì lỗi `provider_error`.
- [ ] **Step 2: Chạy và thấy hỏng.** Chạy `npx vitest run supabase/functions/ai-fill admin/src/ai/aiApi.test.ts`. Expected: FAIL.
- [ ] **Step 3: Viết code.**
- [ ] **Step 4: Chạy lại lệnh trên.** Expected: PASS. Rồi chạy `npm run check`.
- [ ] **Step 5: Commit** `AI fill: grammar_review checks grammar notes and flags what to look at`

### Task 2: AI soát ở danh sách Chờ duyệt

**Files:**
- Create: `admin/src/ai/grammarReview.ts` (+ `grammarReview.test.ts`)
- Modify: `admin/src/content/ContentListPage.tsx` (+ test của trang này; tạo mới nếu chưa có)
- Modify: `admin/src/text.ts`

**Interfaces:**
- Consumes: `callGrammarReview`, `ReviewNote`, `ReviewResult` (Task 1); `parseGrammarContent` (`src/features/content/grammar.ts`); `aiErrorMessage` (`admin/src/ai/aiApi.ts`).
- Produces (module thuần):
```ts
export const REVIEW_STORAGE_KEY = 'vividhanzi.admin.grammarReview'
export interface StoredReview { updatedAt: string; ok: boolean; issues: string[] }
export type ReviewLabel = { state: 'ok' } | { state: 'flagged'; issues: string[] } | { state: 'pending' }
export function loadReviews(storage?: Storage): Record<string, StoredReview>
export function saveReviews(reviews: Record<string, StoredReview>, storage?: Storage): void
export function labelFor(row: Pick<ContentRow, 'id' | 'updatedAt'>, reviews: Record<string, StoredReview>): ReviewLabel
export function toReviewNote(row: ContentRow): ReviewNote          // từ row.draft; trường thiếu là ''
export async function runReview(
  rows: ContentRow[],
  call: (notes: ReviewNote[]) => Promise<ReviewResult[]>,
  opts: { onBatch: (reviews: Record<string, StoredReview>, done: number) => void; signal?: AbortSignal },
): Promise<{ error?: unknown }>
```
- **`labelFor`:**
  - `pending` khi không có kết quả, hoặc `updatedAt` khác.
  - `ok` khi `ok: true`.
  - `flagged` khi `ok: false`. Nếu không có issues thì `issues = [text.aiReview.noReason]`.
- **`runReview`:**
  - Chia `rows` thành lô 10, gọi lần lượt.
  - Sau mỗi lô thành công, gọi `onBatch` với các kết quả mới, mỗi kết quả gắn `updatedAt` của chính dòng đó.
  - Dừng khi `signal.aborted` (kiểm tra trước mỗi lô), hoặc ở lỗi đầu tiên (trả `{ error }`).
  - Mục AI không trả lời thì không ghi gì.
- **Trang (`ContentListPage`):** chỉ khi `publish` (trang Chờ duyệt), `auth.role === 'admin'` và có ít nhất một dòng `kind === 'grammar'`.
  - Nút `text.aiReview.run(n)` "AI soát ghi chú ngữ pháp ({n})", với n là số dòng grammar đang `pending`. Khi n = 0 thì nút bị vô hiệu.
  - Khi đang chạy: `text.aiReview.progress(done, total)` "Đang soát {done}/{total}", nút `text.aiReview.stop` "Dừng". Có lỗi thì `toast.error(aiErrorMessage(error))`.
  - Dòng tóm tắt `text.aiReview.summary(reviewed, total, flagged)` "Đã soát {reviewed}/{total} · ⚠ {flagged}".
  - Mỗi dòng grammar có nhãn:
    - ✓ `text.aiReview.ok` "AI thấy ổn";
    - ⚠ `text.aiReview.flagged` "Nên xem lại", với các issues hiện thành danh sách nhỏ dưới tên;
    - · `text.aiReview.pending` "Chưa soát".
  - Nút `text.aiReview.selectOk(k)` "Chọn các mục AI thấy ổn ({k})" đặt `selected` bằng đúng tập các dòng ✓.
  - Kết quả đọc từ `loadReviews()` lúc mở trang, ghi bằng `saveReviews` sau mỗi lô.
  - `text.aiReview.noReason` "AI không nêu lý do".

- [ ] **Step 1: Viết test hỏng.**
  - **`grammarReview.test.ts`:**
    - `labelFor` khi `updatedAt` khác thì `pending`;
    - `ok:false` với `issues:[]` thì `flagged` kèm `[noReason]`;
    - `runReview` với 23 dòng gọi `call` 3 lần (10/10/3);
    - `call` lần 2 ném `AiFillError('daily_limit')` thì `onBatch` chỉ được gọi 1 lần và kết quả trả `{ error }`;
    - abort sau lô 1 thì chỉ gọi `call` 1 lần;
    - mục thiếu trong reply không có trong `onBatch`;
    - `save` rồi `load` với `memoryStorage` hoặc `localStorage` của jsdom ra lại đúng dữ liệu.
  - **Test trang**, mock `callGrammarReview`, dựng trang Chờ duyệt như test sẵn có của `ContentListPage`, admin, 3 ghi chú grammar đang chờ duyệt:
    - bấm "AI soát ghi chú ngữ pháp (3)" thì có 1 dòng ✓, 1 dòng ⚠ "Sai ví dụ", 1 dòng "Chưa soát" (AI bỏ sót);
    - "Chọn các mục AI thấy ổn (1)" thì chỉ dòng ✓ được tick, và nút "Duyệt và xuất bản 1 mục" hiện ra;
    - kết quả đã lưu với `updatedAt` cũ thì dòng hiện "Chưa soát";
    - giáo viên (không phải admin), hoặc trang danh sách thường, không có nút soát.
- [ ] **Step 2: Chạy và thấy hỏng.** Chạy `npx vitest run admin/src/ai/grammarReview.test.ts admin/src/content`. Expected: FAIL.
- [ ] **Step 3: Viết code.**
- [ ] **Step 4: Chạy lại lệnh trên.** Expected: PASS. Rồi chạy `npm run check`.
- [ ] **Step 5: Commit** `Admin: AI review of grammar notes in the review queue; select the ones AI found fine`

---

**Sau các task (controller làm, hỏi chủ dự án trước):** chạy `supabase functions deploy ai-fill` **trước khi** merge, vì merge vào `main` sẽ tự deploy admin.
