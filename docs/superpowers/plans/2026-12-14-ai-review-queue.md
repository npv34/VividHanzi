# AI review for every kind in the review queue — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The "AI soát" button in the admin review queue reviews every content kind and labels each row. A flagged row
can be sent back to its teacher with AI's reasons pre-filled in the note.

**Architecture:**
- **Server:** the `ai-fill` edge function gets one new request kind, `content_review`. It takes typed *units*, each one a
  size-capped JSON string the client serialised, and replaces `grammar_review`.
- **Client:** the admin splits each row into units (a course into one unit per lesson, a long reading into several),
  packs the units into calls, and joins the replies back into one verdict per row. Verdicts go to the existing
  `localStorage` store.
- **UI:** the list page and the review page gain the "Trả lại" pre-fill.

**Tech Stack:** React 19, TypeScript, Vitest + Testing Library, Deno edge function (pure modules tested by Vitest).

**Spec:** `docs/superpowers/specs/2026-12-14-ai-review-queue-design.md`

## Global Constraints

- **AI only flags.** Nothing publishes, sends back or edits without an admin click.
- **Never "ok" on content AI did not fully read:**
  - no silent truncation;
  - a unit over `UNIT_MAX_CHARS` is never sent; it makes its row "flagged" with the too-long issue;
  - a row is "ok" only when every one of its units came back ok.
- **Labels:** keyed by `id` + `updatedAt`. Storage key `vividhanzi.admin.grammarReview` and the `StoredReview` shape stay
  unchanged.
- **Values:**

  | Constant | Value |
  |---|---|
  | `UNIT_MAX_CHARS` | 6000 |
  | `CALL_MAX_CHARS` | 12000 (sum of unit `content` lengths in one call) |
  | `CALL_MAX_UNITS` | 10 |
  | issues per unit (server) | 3, each ≤ 300 chars, as in grammar today |
  | `ROW_MAX_ISSUES` | 10 |
  | `CONFIRM_CALLS` | 30 |

- **Copy, exact:**

  | Text key | Value |
  |---|---|
  | `aiReview.run(n, calls)` | `AI soát ${n} mục (~${calls} lượt AI)` |
  | `aiReview.confirmTitle` | `Chạy AI soát?` |
  | `aiReview.confirmBody(calls)` | `Lần soát này sẽ dùng khoảng ${calls} lượt AI.` |
  | `aiReview.confirmRun` | `Chạy` |
  | `aiReview.tooLong(where)` | `${where} quá dài, AI không đọc hết.` |
  | `aiReview.sendBack` | `Trả lại` |
  | `aiReview.sendBackTitle(title)` | `Trả lại: ${title}` |
  | `aiReview.notePrefix` | `AI soát thấy:` |
  | `aiReview.sentBack` | `Đã trả lại cho giáo viên.` |

  - The pre-filled note is `AI soát thấy:` then one `- <issue>` line per issue, joined with `\n`.
  - Course issues start with the lesson title (`<lesson vi title> · <issue>`). When a lesson has no title, use
    `Bài <n>` (1-based across the course).
  - A where-label is the grammar note's title, a lesson title or `Đoạn <n>`.
- **Ops:**
  - `ai-fill` must be deployed before the admin build that uses `content_review` goes live. Pages deploys on push.
  - Each call counts against the admin's AI daily limit, set on the AI page (default 50).
- **Tooling:**
  - Tests: `npm run check` (typecheck, lint with 0 warnings, Vitest).
  - No `prettier --write`.
  - Commits end with a blank line, then `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **Stop or an error in the middle of a row whose units span two calls:** the row stays "Chưa soát". It never becomes
   "ok" from half its units. *(Task 2 test)*
2. **The AI reply leaves out one unit of a row:** the row stays "Chưa soát" unless another unit of it was flagged. In
   that case it is flagged, because a flag is never wrong to show. *(Task 2 test)*
3. **A lesson, a paragraph or a grammar note over 6000 chars:** no call is made for it, and the row shows flagged with
   the too-long issue at once. This also overrides an "ok" saved earlier for the same `updatedAt`. *(Tasks 2 and 3
   tests)*
4. **The daily limit (429) is hit mid-run:** the "Đã hết lượt AI hôm nay." toast shows and the rows already finished
   keep their labels. *(Task 3 test)*
5. **"Trả lại" on a row another admin already handled** (`invalid_status`): an error toast shows, the dialog stays open
   with the note intact, and the list reloads. *(Task 3 test)*

---

### Task 1: Server — `content_review` request kind

**Files:**
- Create: `supabase/functions/ai-fill/contentReview.ts`
- Test: `supabase/functions/ai-fill/contentReview.test.ts`
- Modify: `supabase/functions/ai-fill/index.ts`. Add a `bodyKind === 'content_review'` branch and a handler like the
  `grammar_review` one, responding `{ results }`.

**Interfaces:**
- Produces:
  - `export type ReviewUnitKind = 'grammar' | 'topic_set' | 'reading' | 'lesson'`
  - `export interface ReviewUnit { id: string; kind: ReviewUnitKind; content: string }`
  - `export const UNIT_MAX_CHARS = 6000, CALL_MAX_CHARS = 12000, CALL_MAX_UNITS = 10`
  - `export function parseContentReviewRequest(body: unknown): { ok: true; kind: 'content_review'; units: ReviewUnit[] } | { ok: false; status: 400; error: 'bad_request' }`
  - `export function buildContentReviewRequest(units: ReviewUnit[], model: string, opts?: { jsonMode?: boolean }): ChatRequest`
  - The reply parser is the existing `parseGrammarReviewReply(body, askedIds)`, moved here as
    `parseReviewReply`. It is id-generic.
  - `ReviewResult` (`{ id, ok, issues }`) moves here as well.

- [ ] **Step 1: Write failing tests** in `contentReview.test.ts`:
  - `parseContentReviewRequest` accepts 1–10 units with a valid kind;
  - it rejects each of these with `bad_request`:
    - 0 units or 11 units;
    - an unknown kind;
    - an empty id or an id over 100 chars;
    - duplicate ids;
    - a `content` over 6000 chars;
    - a non-string `content`;
    - a total `content` over 12000 chars;
  - `buildContentReviewRequest`:
    - its system prompt names all four kinds;
    - its user message is `JSON.stringify({ units })`;
    - `max_tokens` is `IMPORT_MAX_TOKENS`;
  - `parseReviewReply` behaves as the existing grammar reply tests do (move those tests here):
    - it drops unknown ids;
    - it caps issues at 3;
    - it returns `null` on no results.
- [ ] **Step 2: Run** `npx vitest run supabase/functions/ai-fill/contentReview.test.ts`. Expected: FAIL (module
  missing).
- [ ] **Step 3: Implement `contentReview.ts`.**
  - The prompt is in Vietnamese and keeps the grammar prompt's five checks, the "small typos are not issues" rule and
    the reply shape `{"results":[{"id":"…","ok":true,"issues":[]}]}`.
  - Add what to check for the other kinds:
    - **topic_set:** each word's Vietnamese meaning matches the Chinese; the name and description fit the words.
    - **reading:** pinyin and tones; sentence translations; natural Chinese; questions answerable from the text.
    - **lesson:** word meanings; example sentences and their translations; dialogue pinyin and translations; each
      question's marked `answer` option is actually correct.
- [ ] **Step 4: Wire `index.ts`.** Run `npx vitest run supabase/functions/ai-fill`. Expected: PASS.
- [ ] **Step 5: Commit.** Message: "AI review: content_review request kind for every content kind".

### Task 2: Client — units, batching, verdicts

**Files:**
- Create: `admin/src/ai/contentReview.ts`
- Test: `admin/src/ai/contentReview.test.ts`
- Modify:
  - `admin/src/ai/aiApi.ts`: replace `callGrammarReview` with `callContentReview`;
  - `admin/src/ai/grammarReview.ts`: keep the store and `labelFor`; remove `toReviewNote` and `runReview`;
  - `supabase/functions/ai-fill/grammarReview.ts`: delete it, together with the `grammar_review` branch in `index.ts`;
  - their tests.

**Interfaces:**
- Consumes: Task 1's `ReviewUnit`, `ReviewResult` and the constants.
- Produces:
  - `export interface RowPlan { rowId: string; units: (ReviewUnit & { where: string })[]; tooLong: string[] }`. A
    `where` is a lesson title, `Đoạn <n>` or `''` for a one-unit row. `tooLong` holds the issues for the parts that
    were not sent. Unit ids are `${rowId}#${i}`.
  - `export function planRow(row: ContentRow): RowPlan`, covering all four kinds:
    - **grammar:** the old `toReviewNote` fields, without cutting.
    - **topic_set:** `{ name, description, words: [{ zh, meaning }] }`, where `zh` is the id without `word:`/`char:`.
      Split the words into chunks when the content is over the cap, each chunk carrying the name and description.
    - **reading:** title, questions and vocabulary in the first unit, then runs of whole paragraphs, each paragraph's
      sentences given as `{ zh, pinyin, vi }`.
    - **course:** one unit per lesson.
  - `export function packCalls(plans: RowPlan[]): ReviewUnit[][]`. Pack in order. Start a new call when the next unit
    would pass 10 units or 12000 chars.
  - `export async function runContentReview(rows: ContentRow[], call: (units: ReviewUnit[]) => Promise<ReviewResult[]>, opts: { onBatch: (reviews: Record<string, StoredReview>, done: number) => void; signal?: AbortSignal }): Promise<{ error?: unknown }>`
    - `done` counts calls.
    - A row is emitted once all its units have results. A row with `tooLong` and no units is emitted at once, flagged,
      with no call.
  - `export function verdict(plan: RowPlan, results: Map<string, ReviewResult>): { ok: boolean; issues: string[] } | null`
    - Returns `null` when any unit is missing and none is flagged.
    - Otherwise `ok` holds only if every unit is ok and `tooLong` is empty.
    - Issues come from `tooLong` first, then from the units in order, prefixed `${where} · ` when `where` is set, and
      are capped at 10.
  - `export function sendBackNote(issues: string[]): string`
  - `export async function callContentReview(client, units): Promise<ReviewResult[]>`, in `aiApi.ts`, posting
    `{ kind: 'content_review', units }`.

- [ ] **Step 1: Write failing tests.**
  - **`planRow`:**
    - a 3-lesson course gives 3 units whose `where` values are the lesson titles, and an untitled lesson gives
      `Bài 2`;
    - a lesson over 6000 chars produces no unit and gives `tooLong` = `[aiReview.tooLong('<title>')]`;
    - a reading with 40 long paragraphs gives several units, none over 6000;
    - a grammar note with an explanation of 5000 chars plus 8 long examples is `tooLong`;
    - topic set words keep the teacher's meaning.
  - **`packCalls`:** 25 small units give 3 calls (10/10/5); two 5000-char units give 2 calls.
  - **`verdict`:**
    - all ok gives ok;
    - one flagged gives flagged, with prefixed issues;
    - one missing with the rest ok gives `null` *(Review Focus 2)*;
    - 15 issues are capped to 10;
    - `tooLong` makes the row not ok.
  - **`runContentReview`:**
    - a row spanning two calls is stored only after the second call;
    - an abort, or an error from the second call, leaves that row out of the store *(Review Focus 1)*;
    - a tooLong-only row is stored flagged without calling `call`.
  - **`sendBackNote(['a','b'])`** equals `'AI soát thấy:\n- a\n- b'`.
- [ ] **Step 2: Run** `npx vitest run admin/src/ai`. Expected: FAIL.
- [ ] **Step 3: Implement**, then run `npm run check`. Expected: PASS, after updating the tests that used
  `callGrammarReview`, `runReview` or `toReviewNote`.
- [ ] **Step 4: Commit.** Message: "AI review: split every kind into units, batch calls, one verdict per row".

### Task 3: Review queue UI — all kinds, cost guard, "Trả lại"

**Files:**
- Modify: `admin/src/content/ContentListPage.tsx`, `admin/src/text.ts`
- Create: `admin/src/content/SendBackDialog.tsx`
- Test: `admin/src/content/ContentListPage.test.tsx`, `admin/src/content/SendBackDialog.test.tsx`

**Interfaces:**
- Consumes: `planRow`, `packCalls`, `runContentReview`, `sendBackNote` and `callContentReview` (Task 2); `labelFor`
  (existing); `requestChanges` (`contentApi.ts`); `Dialog` (`components/Dialog.tsx`).
- Produces: `SendBackDialog({ client, row, issues, onClose, onDone }: { client: SupabaseClient; row: ContentRow; issues: string[]; onClose: () => void; onDone: () => void })`

- [ ] **Step 1: Write failing tests.**
  - **Coverage:** the review queue with one row of each kind shows four labels, and the button reads
    `AI soát 4 mục (~N lượt AI)`, where N is `packCalls(...).length`.
  - **Cost guard:**
    - a run of 31 or more calls opens the confirm dialog with `confirmBody(31)`, and nothing is called until "Chạy";
    - a run of 30 calls starts without asking.
  - **Too long:** a row whose plan is tooLong shows "Nên xem lại" with the too-long issue, even with a stored ok for
    its `updatedAt` *(Review Focus 3)*.
  - **Daily limit:** `callContentReview` rejects `daily_limit` on the second call; the toast "Đã hết lượt AI hôm nay."
    shows and the rows of the first call keep their labels *(Review Focus 4)*.
  - **"Trả lại":**
    - a flagged row shows a "Trả lại" button; it opens `SendBackDialog`, whose textarea holds `sendBackNote(issues)`;
    - sending calls `requestChanges(client, row.id, editedNote.trim())`, toasts `sentBack` and reloads;
    - an empty note disables sending;
    - `invalid_status` shows the error, keeps the dialog open with the note, and reloads the list *(Review Focus 5)*.
- [ ] **Step 2: Run** `npx vitest run admin/src/content`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - `reviewable` becomes every row of every kind on the queue, for admins.
  - The label for a row: tooLong takes priority; otherwise use `labelFor`.
  - Run with `runContentReview` and `callContentReview`. Over `CONFIRM_CALLS` (30), open a confirm built on `Dialog` inside `ContentListPage`
    calls.
  - `ReviewBadge` gets an optional `onSendBack`.
- [ ] **Step 4: Run** `npm run check`. Expected: PASS.
- [ ] **Step 5: Commit.** Message: "Review queue: AI reviews every kind, asks before a large run, Trả lại with AI's
  reasons".

### Task 4: Review page pre-fill and docs

**Files:**
- Modify: `admin/src/content/ReviewPage.tsx` (the `note` state in `ContentReview`), `docs/ADMIN.md` (the review
  section, after "Writing content")
- Test: `admin/src/content/ReviewPage.test.tsx`

**Interfaces:**
- Consumes: `loadReviews`, `labelFor` and `planRow`/`verdict`-based flagged issues. Use the same priority as the list:
  tooLong first, then the stored label. Also `sendBackNote`.

- [ ] **Step 1: Write failing tests.**
  - With a stored flagged review for the row's `updatedAt`, the note textarea starts as `sendBackNote(issues)`.
  - With an ok label, a stale one (a different `updatedAt`) or none, it starts empty.
- [ ] **Step 2: Run** `npx vitest run admin/src/content/ReviewPage.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement.** Use the lazy `useState` initial value. Add the ADMIN.md note:
  - AI reviews every kind;
  - a long course costs one call per lesson;
  - runs over 30 calls ask first;
  - flagged items can be sent back with the reasons pre-filled;
  - labels live in this browser only.
- [ ] **Step 4: Run** `npm run check`. Expected: PASS, with 0 lint warnings.
- [ ] **Step 5: Commit.** Message: "Review page: pre-fill the send-back note from AI's reasons; ADMIN.md".
