# Complete missing lesson parts — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** "AI hoàn thiện khoá" fills each lesson's empty vocabulary, sentences, dialogue and lecture — from the book when the teacher picks the imported PDF, composed by AI otherwise.

**Architecture:** Two new steps, `parts` and `lecture`, run before the existing six in `runCompletion`. The plan is recomputed after them, so later steps (meanings, pinyin, grammar, questions) also cover what they added. Book lessons reuse `buildOneLesson`. Other lessons call `course_lesson` with a new `compose` flag and get the same `ImportLesson` reply. A pure `mergeMissing` copies only the parts that are empty and ticked.

**Tech Stack:** React 19 + TS, Vitest, Supabase edge function `ai-fill` (Deno).

**Spec:** docs/superpowers/specs/2026-12-20-complete-missing-parts-design.md

## Global Constraints

- Never overwrite a part that is not empty; "missing" means empty (`words`/`vocab` length 0, `sentences` length 0, `dialogue === null`, `lecture` absent or empty).
- Lessons that only have a lecture (have `lecture` and `words.length === 0`) get no vocab/sentences/dialogue.
- Each supplemented lesson gets review item `ai_problem`, with detail `Bổ sung bởi AI (theo sách): <parts>` or `Bổ sung bởi AI (AI tự soạn, không theo sách): <parts>`; parts are named `từ mới`, `câu mẫu`, `hội thoại`, joined by `, `.
- One AI call per supplemented lesson, plus one per lecture. OCR is not counted.
- Stopping errors (daily limit, no provider…) stop the run as today. Any other AI error skips the lesson.
- `ai-fill` must be deployed before merge.

## Review Focus

- A lesson edited by the teacher while the run is going: the merge reads the lesson at save time (`saveNow(course => …)`) and fills only parts still empty.
- A chosen PDF with no import record on this browser: every lesson is AI-composed, and the dialog says so.
- A scanned PDF whose saved OCR lacks some lesson pages: those pages get recognised before the lesson is built.
- Korean courses: `vocab` (not `words`) decides "vocab missing"; a merged Korean lesson keeps `words: []`.
- The run stops after `parts`: the report still lists the lessons left without a dialogue.

---

### Task 1: Server — compose mode for `course_lesson`

**Files:** Modify `supabase/functions/ai-fill/courseImport.ts`, `supabase/functions/ai-fill/index.ts` (no change needed if the parsed request carries `compose`), `admin/src/ai/aiApi.ts`; Test `supabase/functions/ai-fill/courseImport.test.ts`.

**Interfaces — Produces:** `CourseLessonRequest` ok-branch gains `compose?: true`. `buildLessonRequest(req & { compose?: true }, …)` uses `COMPOSE_PROMPT` / `KO_COMPOSE_PROMPT` when `compose`, and its user message calls the text "Những gì bài đã có" instead of "Chữ của các trang". In the client, `callCourseLesson(client, text, title, grammar, language, opts?: { compose?: true })`.

Ruling vs spec: `compose` is a flag, not an object. The client writes what the lesson already has (level, words, sentences, dialogue, what to write) into `text`. The existing length checks and reply parsing stay as they are.

- [ ] Test `parseCourseLessonRequest` keeps `compose: true` and drops any other value. Test `buildLessonRequest` with `compose` (zh and ko) uses a system prompt containing `tự soạn`, and its user message contains `Những gì bài đã có`. Run `npx vitest run supabase/functions/ai-fill/courseImport.test.ts`. They should FAIL.
- [ ] Implement it. Prompt rules: write only the parts listed under "Cần soạn" and leave the others `[]`. Fit the course level and reuse the words and grammar the lesson already has. Short, natural sentences; vocabulary 6–10 words; sentences 4–6; dialogue 6–10 turns with two speakers. If a dialogue is written, add 3–4 questions about it. Korean: Hangul only, keep the spaces. Chinese: simplified characters, no pinyin. Leave `problems` empty unless something could not be written. Same JSON shape as the lesson prompts.
- [ ] The tests should PASS. Commit.

### Task 2: Pure helpers — what is missing, merge, brief

**Files:** Create `admin/src/content/course/missingParts.ts`, Test `admin/src/content/course/missingParts.test.ts`.

**Interfaces — Produces:**
- `type PartId = 'vocab' | 'sentences' | 'dialogue'`
- `missingParts(lesson: LessonContent, korean: boolean): PartId[]`
- `needsLecture(lesson: LessonContent): boolean`
- `mergeMissing(now: LessonContent, made: LessonContent, need: PartId[]): { lesson: LessonContent; added: PartId[] }`. Only parts in `need` that are still empty in `now` and not empty in `made` are copied. Vocab: `words` and `meanings` for zh, `vocab` for ko. Sentences. Dialogue. If the dialogue was added and `now.questions.length < 4`, `made.questions` are appended with `appendQuestions`-style dedup on the prompt (reuse `questionsRequest.ts`' dedup by building `LessonQuestion`s directly: keep `made.questions` whose `prompt.vi` is new).
- `composeBrief(lesson: LessonContent, opts: { level: number | null; need: PartId[]; words: string[] }): string`. This is the text for compose mode. It gives the level, the existing words, the sentences (first 6, `zh — vi`), the dialogue turns (first 20) and a line `Cần soạn: từ mới, câu mẫu, hội thoại` (only the parts needed). Cut to 6000 characters.
- `addedNote(added: PartId[], fromBook: boolean): string`, using the copy from Global Constraints.

- [ ] Write the tests:
  - `missingParts` gives the empty parts for a zh lesson; a ko lesson with `vocab: []` gives `vocab`; a lecture-only lesson gives `[]`.
  - `mergeMissing` keeps a non-empty part even when it is in `need`, copies the empty ones, and appends questions only when the dialogue was added.
  - `composeBrief` contains `Cần soạn: câu mẫu` and the existing words.
  - `addedNote(['vocab','dialogue'], false)` is `Bổ sung bởi AI (AI tự soạn, không theo sách): từ mới, hội thoại`.
- [ ] Run `npx vitest run admin/src/content/course/missingParts.test.ts`: FAIL. Implement it, then PASS. Commit.

### Task 3: Book source — lesson pages from the chosen PDF

**Files:** Create `admin/src/content/course/bookSource.ts`, Test `admin/src/content/course/bookSource.test.ts`.

**Interfaces — Produces:**
```ts
export interface BookSource {
  /** Lessons built from this file: lesson id → page range (from the import record's outline). */
  ranges: Map<string, { from: number; to: number }>
  scanned: boolean
  pageCount: number
  /** Cleaned pages ready for buildOneLesson, every page of `from..to` read (OCR'd first if scanned and not saved). */
  pagesFor(from: number, to: number): Promise<ReturnType<typeof cleanPages>>
  /** Korean scans only: second reading, as useLessonBuilder does. */
  koreanOnly?: (from: number, to: number) => Promise<string>
  close(): Promise<void>
}
export async function openBookSource(file: File, contentId: string, language: 'zh' | 'ko', deps?: { readPdf?: typeof readPdf; openOcr?: typeof openOcr }): Promise<BookSource>
export function rangesOf(record: ImportRecord | null): Map<string, { from: number; to: number }>
```
- `rangesOf`: for every outline lesson whose key is in `record.built`, map `built[key]` → `{from, to}`.
- Scanned when `textlessShare(book.pages) >= 0.9`. Its pages come from `loadOcrPages(\`${fingerprint}:${OCR_LANGUAGES[language].both}\`, n)`. On demand, missing pages are read with one lazily opened `openOcr(file, both, ocrConcurrency())`, then saved with `saveOcrPages`.
- The record is `loadRecord(contentId, fingerprintOf(file, pageCount))`.

- [ ] Tests (pure, with injected `readPdf`/`openOcr`):
  - `rangesOf` maps built lesson ids to their outline ranges.
  - A text PDF: `pagesFor` returns the book's cleaned pages.
  - A scanned PDF with page 2 unsaved: `pagesFor(1,2)` OCRs only page 2 and saves it.
- [ ] FAIL, then implement, then PASS. Commit.

### Task 4: Steps — `parts`, `lecture`, replanning

**Files:** Modify `admin/src/content/course/aiComplete.ts`, `runCompletion.ts`, `completionSteps.ts`, `useCourseAi.ts`, `CourseEditorPage.tsx` (pass `refreshReviews`, `contentId`), `admin/src/text.ts`; tests `aiComplete.test.ts`, `runCompletion.test.ts`, `completionSteps.test.ts`.

**Interfaces:**
- `CompletionPlan` gains `partLessons: { lessonId: string; need: PartId[] }[]` and `lectureLessons: string[]`.
- `planCompletion(course, reviews, seen, hanziOf, choice: PartsChoice = ALL_PARTS)`, where `PartsChoice = { parts: PartId[]; lecture: boolean }` and `ALL_PARTS = { parts: ['vocab','sentences','dialogue'], lecture: true }`. `missingDialogue` leaves out lessons queued for a dialogue.
- `estimateCalls` adds `partLessons.length + lectureLessons.length`.
- `StepId` gains `'parts' | 'lecture'`. `ORDER = ['parts','lecture','fill','pinyin','grammar','questions','review','submit']`.
- `runCompletion(steps, plan, { signal, onStep, replan: () => CompletionPlan })`. After `parts` and `lecture` it sets `plan = replan()`; `nothingToDo` reads the current plan. `report.missingDialogue` is `replan().missingDialogue` at the end, with lessons still in `partLessons` that need a dialogue added. The `missingDialogue` option is removed.
- `StepDeps.plan` becomes `() => CompletionPlan`. New deps:
  - `book: BookSource | null`
  - `composeLesson(lesson, need): Promise<Built>` — useCourseAi calls `callCourseLesson(…, { compose: true })` with `composeBrief`, then assembles it like `buildOneLesson`.
  - `buildFromBook(lesson, range): Promise<Built>` — `buildOneLesson` with `book.pagesFor` and `book.koreanOnly`.
  - `addReviews(items: ReviewItem[]): void` — saves to the record with fingerprint `ai-complete` (an empty outline: `{chapters:[],skipped:[],pageCount:0}`), creating it if needed.
  - `lectureFor(lesson): LectureDraftRequest` — words via `hanziOf`/`vocab`, grammar titles, brief `Giảng từ mới và ngữ pháp của bài "<title>"`.
- `parts` step: per `partLessons` entry, use the book when `book?.ranges.has(id)`, else compose. Then `saveNow(course => mergeMissing(...))` on the lesson as it is now. Then `addReviews([...made.review with lessonId, addedNote])`. Lessons with nothing added are not counted.
- `lecture` step: `callLecture`, then `toLectureBlocks`, then save if the lesson still has no lecture.
- Text: `steps.parts 'Bổ sung phần thiếu'`, `steps.lecture 'Bài giảng'`, `counts.parts n => \`${n} bài thiếu phần\``, `counts.lecture n => \`bài giảng cho ${n} bài\``.

- [ ] Tests:
  - `planCompletion` lists `partLessons`/`lectureLessons` and respects `choice`.
  - `runCompletion` replans after `parts`, so `fill` runs even though the first plan had no blanks.
  - The `parts` step composes when there is no book, builds from the book when the range exists, never overwrites a filled part, and adds the review note.
  - The `lecture` step skips a lesson that got a lecture meanwhile.
  - A stopping AI error in `parts` stops the run.
- [ ] FAIL, then implement, then PASS (`npx vitest run admin/src/content/course`). Commit.

### Task 5: Dialog — parts to fill and the PDF

**Files:** Modify `AiCompleteDialog.tsx`, `useCourseAi.ts`, `CourseEditorPage.tsx`, `text.ts`; test `AiCompleteDialog.test.tsx`.

**Interfaces:**
- `AiCompleteDialog` props gain `onChoice(choice: PartsChoice)`, which re-plans in useCourseAi so the counts and the estimate update. It also gains `onFile(file: File | null): Promise<{ fromBook: number; composed: number; scannedPages: number } | { error: string }>`.
- `onStart` is unchanged. useCourseAi keeps the chosen `BookSource` and closes it at the end of the run.
- Checkboxes `Từ mới`, `Câu mẫu`, `Hội thoại`, `Bài giảng`, each with the number of lessons missing it, all ticked by default.
- File input labelled `File PDF của khoá (để lấy nội dung từ sách)`, showing:
  - `N bài lấy từ sách, M bài AI tự soạn`;
  - when no record matches: `File này chưa được nhập vào khoá trên máy này: mọi bài sẽ do AI tự soạn.`;
  - when scanned: `Bản scan: cần nhận dạng thêm P trang (không tính lượt AI).`
- [ ] Tests:
  - Unticking `Bài giảng` calls `onChoice` with `lecture: false`.
  - Choosing a file shows the from-book/composed line.
  - The running list shows the two new steps.
- [ ] FAIL, then implement, then PASS. Run `npm run check` and `npm run build:admin`. Commit.
