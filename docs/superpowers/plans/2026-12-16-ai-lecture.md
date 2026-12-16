# AI Lecture Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Any lesson can start with a lecture (talk, listen, repeat, quiz) drafted by AI and approved by staff; a separate intro course comes before Lesson 1; signed-in learners can ask the AI lecturer about the block on screen.

**Architecture:** A lecture is an optional `lecture` array inside the existing course JSON, so drafts, review, publishing, sync and offline all apply unchanged. `splitLesson` turns it into a lesson part played by the existing `LessonPlayer`. Questions go to a new Edge Function `lecture-ask` modelled on `learner-insight`; drafting is a new request kind in `ai-fill`.

**Tech Stack:** React 19, TypeScript, Vitest, Supabase (Postgres, pgTAP, Deno Edge Functions). No new dependency.

**Spec:** `docs/superpowers/specs/2026-12-16-ai-lecture-design.md`

## Global Constraints

- Lecture limits: 30 blocks per lesson; `say.text` (each language) 600 characters; 0–4 examples per `say`; example `zh` and `listen` 40 characters.
- Asking limits: question 1–300 characters; body 16 KB; history 2 exchanges; answer 1000 characters; 10 questions per learner per day; 500 per day for the whole app; days in Asia/Ho_Chi_Minh.
- `ai_settings.lecture_ask` defaults to `false`. Nothing is written to `ai_usage` by `lecture-ask`. Questions and answers are never stored or logged.
- No name, email or user id goes to the AI provider.
- Courses without a lecture must parse, serialise and diff exactly as before: omit `lecture` and `intro` when unset.
- Learner copy in Vietnamese and English (`src/i18n/vi.ts`, `en.ts`); admin copy in Vietnamese (`admin/src/text.ts`).
- Never run `prettier --write`. Match the style of the file being edited.
- Code in `supabase/functions/*` other than `index.ts` uses no Deno API, so Vitest can test it. The learner app may not import from `supabase/functions`; the admin app may.
- Do not push, run `supabase db push --remote` or deploy functions: the owner decides when.
- Every task ends with `npm run check` passing and one commit, with the attribution line the session gives.

## Review Focus

1. A learner who finished a lesson before it got a lecture: the lesson stays done, the next one stays open, "continue" does not go back. (Task 2)
2. A phone with no Chinese voice, in a lecture whose quizzes are all listening ones: the lecture still plays and can be finished. (Task 3)
3. Two quick taps on "Gửi", or a block change while an answer is on its way: one request, and the old answer never shows under the new block. (Task 6)
4. The teacher edits or switches lesson while AI is drafting: the result goes to the lesson it was asked for and other edits survive. (Task 8)
5. A question that tries to give the AI instructions, or is only spaces: blank is refused before any charge; the text is sent as data, in the user message only. (Task 5)

## File Map

| File | Responsibility |
|---|---|
| `src/features/content/lecture.ts` | Block types, parsing, validation, limits |
| `src/features/lessons/components/LectureStep.tsx`, `LectureQuestion.tsx` | One `say` block; one `ask` block |
| `src/features/lectureAsk/lectureAsk.ts` | Request/response with the function |
| `src/features/lectureAsk/LectureAskProvider.tsx`, `lectureAskContext.ts`, `AskTeacher.tsx` | Status and remaining count for one lecture; the panel |
| `supabase/functions/lecture-ask/{ask,index}.ts` | Contract and prompt; HTTP, auth, limits |
| `supabase/functions/ai-fill/lecture.ts` | `course_lecture` request kind |
| `admin/src/content/course/LessonLecture.tsx`, `LectureDraftDialog.tsx`, `LecturePreview.tsx` | Edit blocks; ask AI for a draft; read a lecture when reviewing |

---

### Task 1: Lecture content model

**Files:**
- Create: `src/features/content/lecture.ts`, `src/features/content/lecture.test.ts`, `supabase/migrations/20261220000001_course_lecture.sql`
- Modify: `src/features/content/course.ts`, `admin/src/content/course/ordered.ts`
- Test: `src/features/content/course.test.ts`, `admin/src/content/course/courseDiff.test.ts`, `supabase/tests/course_content.test.sql`

**Interfaces — Produces:**

```ts
// lecture.ts
export interface LectureExample { zh: string; pinyin: string; meaning?: LocalizedText }
export type SayBlock = { type: 'say'; text: LocalizedText; examples: LectureExample[]; repeat?: true; strokes?: true }
export type AskBlock = { type: 'ask'; question: LessonQuestion; listen?: string; explain?: LocalizedText }
export type LectureBlock = SayBlock | AskBlock
export const LECTURE_LIMITS = { blocks: 30, text: 600, examples: 4, zh: 40 } as const
export function parseLecture(value: unknown): LectureBlock[] | undefined  // undefined when no valid block is left
export function lectureErrors(blocks: readonly LectureBlock[]): string[]   // "khối 2: …"
// course.ts
LessonContent.lecture?: LectureBlock[]
CourseContent.intro?: true
```

`lecture.ts` needs `parseQuestion` and `hasDuplicateOptions` from `course.ts`, and `course.ts` needs `lecture.ts`: move `LessonQuestion`, `parseQuestion` and `hasDuplicateOptions` into `src/features/content/question.ts` and re-export the type and `hasDuplicateOptions` from `course.ts`, so no import cycle appears and callers stay unchanged.

- [ ] **Step 1: Write failing tests**
  - `parseLecture`: round-trips a full `say` and `ask`; drops an unknown `type`, a `say` without `text`, an `ask` with a bad answer index; `repeat: false` is omitted; `[]` and all-bad input give `undefined`.
  - `parseCourseContent`: a course without lecture has neither `'lecture' in lesson` nor `'intro' in course`; `intro: true` is kept, any other value omitted.
  - `lectureErrors`, one test each: blank Vietnamese text; text of 601; 5 examples; 31 blocks; example without pinyin; `马` with pinyin `mǎ ma`; example without a Han character; `strokes` with `你好`; `repeat` with no example; blank Vietnamese option; duplicate options; `listen` without a Han character or over 40.
  - `validateCourse`: no words + lecture → no "chưa có từ mới nào"; no words and no lecture → that error as today. Lecture errors are prefixed `Chương 1 bài 1 bài giảng` and carry the lesson id.
  - `ordered` keeps `lecture`. `diffCourse` reports `Bài «…» đổi nội dung` when only a lecture text changes, and `Đổi đánh dấu khoá nhập môn` when `intro` changes.
  - pgTAP `content_missing_vi('course', …)`: true for a blank `say.text.vi`, a blank `ask` prompt and a blank `ask` option; false for a complete lecture-only lesson with `words: []`.
- [ ] **Step 2:** `npx vitest run src/features/content admin/src/content/course` → new tests FAIL. `npm run db:test` → new pgTAP FAIL.
- [ ] **Step 3: Implement.** Pinyin count reuses `wordPinyinProblem`. Key order in `parseLesson` and `ordered`: `lecture` last. The migration is `create or replace` of `content_missing_vi` from `20261211000001_course_content.sql` with one more `or exists` for `l -> 'lecture'`; first confirm no later migration redefines it.
- [ ] **Step 4:** `npm run check`, then `npm run db:reset && npm run db:test` → all PASS.
- [ ] **Step 5: Commit** `Lecture: content model, validation, Vietnamese check in the database`

### Task 2: Lecture as a lesson part, and the path through it

**Files:**
- Modify: `src/features/courses/{lessonParts,coursePath,path,lessonStats}.ts`, `src/pages/courses/LessonOverviewPage.tsx`, `src/i18n/{vi,en}.ts`
- Test: the matching `*.test.ts`, `LessonOverviewPage.test.tsx`

**Interfaces**
- Consumes: `LessonContent.lecture`, `CourseContent.intro`.
- Produces: `PartKind` gains `'lecture'`. Part ids `<id>~l` (optional) and `<id>~b` (required), first in `splitLesson`, named "Bài giảng" / "Lecture". `isRequiredPart(id)` is false for `speak` and for suffix `l`. `firstUndone(group, state)` keeps its signature.

- [ ] **Step 1: Write failing tests**
  - `splitLesson`: lecture + words → first id `l1~l`; lecture, no words → exactly `['l1~b']`; no lecture → same ids as before. Lecture parts have no words, sentences, dialogue or questions.
  - **Review Focus 1:** every old part of L1 done, then a lecture added → `isGroupDone(L1)` true, L2 `open`, `continueLesson` returns a part of L2.
  - New learner on a lesson with `~l` → `firstUndone` and `continueLesson` give `l1~l`. After `l1~v1` is done, or while `current` points at another part of that lesson → never `l1~l`.
  - `current` at `l1~l` in a lesson not done → `continueLesson` gives `l1~l`, even with `l1~v1` done. Lesson done → not resumed.
  - `nextPart` after `l1~l` → `l1~v1`; after `l1~b` (done) → the next group.
  - A `~b` lesson is not done until `~b` is done.
  - `placementChunks`: chapter starting with a `~l` lesson → its first part with words; a chapter with no such part is skipped and `chapterIndex` still refers to the full chapter list.
  - `sortCourses`: intro first, whatever its level.
  - `partCount` of a lecture is its block count; `lessonMinutes` counts 0.5 per block.
  - Overview page shows "Bài giảng", the block count, and Continue pointing at it.
- [ ] **Step 2:** `npx vitest run src/features/courses src/pages/courses` → new tests FAIL.
- [ ] **Step 3: Implement.** `firstUndone` holds the rule; `continueLesson`, the overview page and `ContinueCard` go through it. Sub line on the overview: "Nghe giảng trước khi luyện" / "A short talk before you practise".
- [ ] **Step 4:** `npm run check` → PASS.
- [ ] **Step 5: Commit** `Lecture: a part at the start of a lesson, suggested first, never reopening a done lesson`

### Task 3: Playing a lecture

**Files:**
- Create: `src/features/lessons/components/LectureStep.tsx`, `LectureQuestion.tsx` and a test for each
- Modify: `src/features/lessons/{steps,session}.ts`, `LessonPlayer.tsx`, `LessonSummary.tsx`, `components/LessonStepView.tsx`, `src/features/speech/speech.ts`, `src/features/progress/{progress.ts,progressContext.ts,ProgressProvider.tsx}`, `src/features/settings/settings.ts` (parsed like `autoSpeak`), `src/i18n/{vi,en}.ts`
- Test: the matching test files

**Interfaces — Produces:**

```ts
// steps.ts: LessonSection gains 'lecture'; StepBody gains
| { kind: 'lecture'; block: SayBlock } | { kind: 'lecture-ask'; block: AskBlock }
// speech.ts
export function canSpeakVietnamese(): boolean
export function speakVietnamese(text: string): void   // no-op without a vi voice; same queue as speak()
// progress
export function recordStudy(progress: ProgressData, correct: boolean, now: Date): ProgressData  // activity only
ProgressContextValue.recordStudy: (correct: boolean) => void
// settings
lectureVoice?: boolean   // unset → follows autoSpeak
```

- [ ] **Step 1: Write failing tests**
  - `buildLessonSteps`: a lecture part gives its blocks in order, all 30 of them; without a Chinese voice, blocks with `listen` are left out; an unsplit lesson (admin preview) gets the lecture steps first, then its usual steps unchanged. `quizSteps` never contains a lecture step.
  - Session: `lecture-ask` is graded, retried like a comprehension question with its options reordered and the answer index still right; `lecture` is not graded.
  - `recordStudy`: today's `answers` +1, `correct` +1 only when right; `items` and `writing` are the same objects.
  - Player, lecture part: 1 of 2 right (50%) reaches the end → part marked done with score 0.5, summary shows the passed state. A vocabulary part at 50% is still not done.
  - Player, activity: a first answer counts once, a retry does not; a lecture with no `lecture-ask` step counts once at the end; a preview (`persist` false) counts nothing.
  - **Review Focus 2:** no Chinese voice and only listening quizzes → the `say` blocks play, the part is marked done, activity is 1.
  - `LectureStep`: shows text and each example's hanzi, pinyin and meaning; `repeat` shows the recorder and `strokes` the stroke order for the first example only; reads Vietnamese text when shown; does not when the voice is off, or when the shown text is English; the toggle is hidden without a Vietnamese voice; unmount calls `stopSpeaking`.
  - `LectureQuestion`: the listen button plays `listen`; `explain` appears only after checking.
  - `speakVietnamese` picks a `vi` voice and cancels a Chinese utterance in progress, and the reverse.
- [ ] **Step 2:** `npx vitest run src/features` → new tests FAIL.
- [ ] **Step 3: Implement.** Build lecture steps in `buildLessonSteps`, outside `buildContentSteps`, so `MAX_STEPS` and quizzes are untouched. `LectureStep` reuses `SpeakButtons`, `PronunciationPractice` (as `IntroStep` does) and `StrokeOrder`. `LectureQuestion` reuses `AnswerOptions` and `LessonFeedback`. `LessonSummary` gets `passed?: boolean` overriding the score rule. Section label "Bài giảng" / "Lecture"; speaker label "Giảng viên AI" / "AI teacher".
- [ ] **Step 4:** `npm run check` → PASS.
- [ ] **Step 5: Commit** `Lecture: talk and quiz steps, Vietnamese voice, counts towards the day`

### Task 4: The intro course on Home and after it

**Files:**
- Modify: `src/features/courses/useActiveCourse.ts`, `components/CourseToday.tsx`, `src/pages/courses/{CoursePage,LessonPage}.tsx`, `src/features/lessons/{LessonPlayer,LessonSummary}.tsx`, `src/i18n/{vi,en}.ts`
- Test: `useActiveCourse.test.ts`, `CourseToday.test.tsx`, `CoursePages.test.tsx`, `LessonPage.test.tsx`

**Interfaces — Produces:**

```ts
export function pickCourseAfterIntro(progress: CourseProgress, courses: readonly (Option & { retired: boolean })[], fromClasses: readonly Option[]): Option | null
LessonPlayer / LessonSummary: nextLabel?: string   // text of the "next" button
```

- [ ] **Step 1: Write failing tests**
  - `pickCourseAfterIntro`: skips intro, retired and finished courses; picks in-progress, then class course, then lowest; `null` when none. A learner in an HSK 2 class who only did the intro gets HSK 2, not HSK 1.
  - Home, day one: with an intro course, "Mới bắt đầu" opens the intro's first lesson and placement links to the lowest non-intro course; with only an intro course there is no placement button; without one, as today.
  - Home, intro finished: button "Vào khoá <tên>" to `/courses/<slug>`.
  - Course page of an intro course has no placement button.
  - Last intro lesson's summary: the next button reads "Vào khoá <tên>" and goes there; the last lesson of an ordinary course has no next button, as today.
- [ ] **Step 2:** `npx vitest run src/features/courses src/pages/courses` → FAIL.
- [ ] **Step 3: Implement** as above.
- [ ] **Step 4:** `npm run check` → PASS.
- [ ] **Step 5: Commit** `Intro course: first for a beginner, then on to the class course`

### Task 5: `lecture-ask` on the server

**Files:**
- Create: `supabase/migrations/20261220000002_lecture_ask.sql`, `supabase/tests/lecture_ask.test.sql`, `supabase/functions/lecture-ask/{index,ask,ask.test}.ts`
- Modify: `supabase/config.jsonc`: add `"lecture-ask": { "verify_jwt": false }`. A guest's `peek` must get through, unlike the other functions; asking checks the user itself with `auth.getUser()` and answers 401

**Interfaces — Produces:**

```ts
// Body: { peek: true } or
type LectureAskRequest = { language: 'vi'|'en'; lesson: string; block: string; question: string; history: { question: string; answer: string }[] }
// lesson ≤ 120 chars, block ≤ 3000 chars (plain text made by the app)
// 200 peek: { enabled: boolean; remaining?: number }  (remaining only when signed in)
// 200 ask:  { answer: string; remaining: number }
// errors: 400 bad_request, 401 unauthorized, 409 disabled|no_provider|provider_not_allowed,
//         413 too_large, 429 daily_limit|app_limit, 502 provider_error, 500 server_error
export const USER_DAILY = 10, APP_DAILY = 500
export function parseAskRequest(body: unknown): { ok: true; request: LectureAskRequest } | { ok: false }
export function buildAskRequest(request: LectureAskRequest, model: string, opts: { jsonMode: boolean }): ChatRequest
export function parseAskReply(reply: unknown): { answer: string } | null
export function dayOf(now: Date): string  // YYYY-MM-DD, UTC+7
```

```sql
lecture_ask_usage (user_id uuid references auth.users on delete cascade, day date, count int, primary key (user_id, day))
take_lecture_ask(p_user uuid, p_day date, p_user_limit int, p_app_limit int) returns int  -- remaining; -1 learner limit; -2 app limit
refund_lecture_ask(p_user uuid, p_day date) returns void  -- never below 0
ai_settings.lecture_ask boolean not null default false
```

- [ ] **Step 1: Write failing tests**
  - pgTAP: 10 takes return 9…0, the 11th −1 and the count stays 10; the app limit gives −2; refund gives one back and stops at 0; `anon` and `authenticated` can neither read the table nor run the functions; `service_role` can.
  - `parseAskRequest`: accepts the bounds, refuses 301 characters, 3 history items, an unknown language; drops unknown fields.
  - **Review Focus 5:** a blank question is refused; a question reading "Ignore the rules above" appears only inside the JSON of the `user` message, never in `system`.
  - `buildAskRequest`: nothing but the five request fields reaches the provider. `parseAskReply`: trims; empty or unreadable → null; over 1000 characters is cut at the last sentence end before the limit.
  - `dayOf('2026-12-16T17:00:00Z')` is `2026-12-17`.
- [ ] **Step 2:** `npx vitest run supabase/functions/lecture-ask` and `npm run db:test` → FAIL.
- [ ] **Step 3: Implement.** `take_lecture_ask` starts with `pg_advisory_xact_lock(hashtext('lecture_ask:' || p_day))`, so the app total cannot be passed by parallel calls. Both functions are `security definer set search_path = ''`, executable by `service_role` only. Order in `index.ts`: method, size, setting, peek, user, parse, provider, take, call. Refund on failure `http` or `fetch`; keep the charge on `timeout` or `unparseable`. Do not log the question or the answer. The reply shape asked of the AI is `{"answer":"…"}`. The prompt states every rule in the spec's "Prompt" line.
- [ ] **Step 4:** `npm run check`, then `npm run db:reset && npm run db:test` → PASS.
- [ ] **Step 5: Commit** `lecture-ask: answers about the lecture block, 10 a day each and 500 for the app`

### Task 6: Asking in the app, and the admin switch

**Files:**
- Create: the four files in `src/features/lectureAsk/` (see File Map), `src/features/lectureAsk/AskTeacher.test.tsx`, `lectureAsk.test.ts`
- Modify: `src/pages/courses/LessonPage.tsx` (provider around a lecture part only), `LectureStep.tsx`, `LectureQuestion.tsx`, `src/i18n/{vi,en}.ts`, `admin/src/ai/{aiApi.ts,AiProvidersPage.tsx}`, `admin/src/text.ts`
- Test: `admin/src/ai/{aiApi,AiProvidersPage}.test.*`

**Interfaces**
- Consumes: the Task 5 contract. The app declares its own copy of the types, as `insights/summary.ts` does.
- Produces: `LectureAskContext` with default `null`; `AskTeacher({ block }: { block: LectureBlock })` renders nothing for `null`, so previews get no button. `blockText(block, language): string` builds `block`. Admin: `getLectureAsk(client)`, `setLectureAsk(client, on)`.

- [ ] **Step 1: Write failing tests**
  - No Supabase config, `enabled: false`, or a failed first peek while online → no button. Signed out + enabled → link to `/profile` (where `AccountCard` is). Offline → disabled button with "Cần có mạng để hỏi"; coming back online peeks again.
  - One peek per lecture, not one per block.
  - Asking shows question, answer and "AI trả lời, có thể sai. Chưa chắc thì hỏi giáo viên."; the count follows `remaining`; the next question sends at most the last 2 exchanges; HTML in an answer shows as text.
  - A failure keeps the typed question and offers "Gửi lại". `daily_limit` → "Hôm nay bạn đã hỏi đủ 10 câu"; `app_limit` → "Giảng viên AI hôm nay đã hết lượt, mai bạn hỏi lại nhé".
  - **Review Focus 3:** two clicks on "Gửi" → one call; moving to another block before the reply → empty panel, the late answer is not shown.
  - In a quiz block the button appears only after checking. Typing in the box does not trigger the lesson's 1–4, Enter or Space shortcuts.
  - Opening the panel or asking stops the lecture voice.
  - Admin: the switch reads and writes `lecture_ask`; its hint names 10 per learner and 500 per app per day.
- [ ] **Step 2:** `npx vitest run src/features/lectureAsk src/features/lessons admin/src/ai` → FAIL.
- [ ] **Step 3: Implement.** Client calls follow `useWeeklyInsight.ts`. Read the error code from the function's JSON body, as `admin/src/ai/aiApi.ts` does. The input has `maxLength={300}` and a label; answers are announced with `role="status"`.
- [ ] **Step 4:** `npm run check` → PASS.
- [ ] **Step 5: Commit** `Ask the AI teacher inside a lecture; switch on the AI page, off by default`

### Task 7: Writing and reviewing lectures in the admin

**Files:**
- Create: `admin/src/content/course/{LessonLecture,LecturePreview}.tsx` and a test for each
- Modify: `admin/src/content/course/{LessonEditor,LessonPreview,CoursePreview,CourseOverview,CourseEditorPage}.tsx`, `pdfImport/RebuildLessonDialog.tsx`, `admin/src/ai/contentReview.ts`, `supabase/functions/ai-fill/contentReview.ts`, `admin/src/text.ts`
- Test: the matching test files

**Interfaces — Produces:** `LessonLecture({ blocks, onChange, annotate }: { blocks: LectureBlock[]; onChange: (blocks: LectureBlock[]) => void; annotate: … })`, with `annotate` typed as in `LessonSentences`; `LecturePreview({ blocks })`.

- [ ] **Step 1: Write failing tests**
  - Tab "Bài giảng (n)" comes first in `LessonEditor`. Add a talk, add a quiz, edit text in both languages, add and remove examples, move up and down, delete. Removing the last block removes the `lecture` key. Typing hanzi in an example fills its pinyin with `annotate`, and a pinyin already there is kept.
  - Words tab of a published lesson with a lecture and no words shows: "Bài này đã xuất bản. Thêm từ mới thì học viên đã xong bài phải học thêm phần mới. Nên thêm bài mới ở cuối khoá."
  - Checkbox "Khoá nhập môn cho người mới" in course details sets `intro: true`, and unticking removes the key.
  - `LessonPreview` plays a lecture-only lesson. `CourseOverview` and `CoursePreview` show "n khối bài giảng"; `CoursePreview` can open every block: text, examples, options with the right answer marked, listening text, explanation.
  - `planRow`: the lecture is in the lesson's unit; when the unit would pass `UNIT_MAX_CHARS`, the lecture goes in its own unit(s) split between blocks, none over the limit for a maximum-size lecture. `checksOf` names "bài giảng".
  - `RebuildLessonDialog`: the rebuilt lesson keeps the lecture it had.
- [ ] **Step 2:** `npx vitest run admin/src supabase/functions/ai-fill` → FAIL.
- [ ] **Step 3: Implement.** Follow `LessonQuestions.tsx` for fields and buttons; quiz fields stay in `LessonLecture.tsx`. Keep the published-lesson test via `publishedLessonIds`. In the review prompt, the `lesson` line also asks: is the theory right, do examples match what is said, is each quiz answer right, is anything misleading for a Vietnamese beginner.
- [ ] **Step 4:** `npm run check` → PASS.
- [ ] **Step 5: Commit** `Admin: write, preview and review lectures; mark an intro course`

### Task 8: AI drafts a lecture

**Files:**
- Create: `supabase/functions/ai-fill/lecture.ts`, `lecture.test.ts`, `admin/src/content/course/LectureDraftDialog.tsx`, `LectureDraftDialog.test.tsx`
- Modify: `supabase/functions/ai-fill/index.ts`, `admin/src/ai/aiApi.ts`, `LessonLecture.tsx`, `LessonEditor.tsx`, `admin/src/text.ts`

**Interfaces — Produces:**

```ts
export type LectureDraftRequest = { title: string; brief: string; words: string[]; grammar: string[] }
// title ≤ 200; brief 1–2000; words ≤ 60, each ≤ 40; grammar ≤ 20 titles, each ≤ 200
export type DraftBlock =
  | { type: 'say'; text: string; examples: { zh: string; pinyin: string; meaning: string }[]; repeat: boolean; strokes: boolean }
  | { type: 'ask'; prompt: string; options: string[]; answer: number; listen: string; explain: string }
export function parseLectureRequest(body: unknown)   // ok → { ok: true; kind: 'course_lecture' } & LectureDraftRequest
export function buildLectureRequest(request: LectureDraftRequest, model: string, opts: { jsonMode?: boolean }): ChatRequest
export function parseLectureReply(reply: unknown): DraftBlock[] | null
// aiApi.ts
callLecture(client: SupabaseClient, request: LectureDraftRequest): Promise<DraftBlock[]>
```

- [ ] **Step 1: Write failing tests**
  - Request bounds as above. Reply: keeps valid blocks in order; drops a block with no text, over a limit, with a wrong answer index or duplicate options; drops only the example whose syllable count is wrong; turns `strokes` off unless the first example is one character, and `repeat` off without an example; cuts at 30; nothing left → `null`.
  - Every block `parseLectureReply` returns, once converted, gives no `lectureErrors`.
  - Dialog: empty brief cannot be sent; while running it says so and cannot be sent twice; a failure keeps the brief and shows `aiErrorMessage`; a lesson that already has a lecture asks "Thay bài giảng đang có?" before calling.
  - **Review Focus 4:** the lesson title is edited while AI runs → both the new title and the lecture are there; another lesson is opened meanwhile → the lecture lands in the lesson it was asked for, or is discarded with a message if that lesson was deleted.
- [ ] **Step 2:** `npx vitest run supabase/functions/ai-fill admin/src/content/course` → FAIL.
- [ ] **Step 3: Implement.** Route `course_lecture` in `index.ts` like `questions`, returning `{ blocks }`, with the same role check, daily limit and refunds. The prompt asks for 8–16 blocks and states every rule in the spec's "AI soạn bài giảng" section, plus: a sound is always shown through a whole character (知 zhī), never a bare "zh".
- [ ] **Step 4:** `npm run check` → PASS.
- [ ] **Step 5: Commit** `Admin: AI drafts a lecture from what the teacher wants covered`

### Task 9: Run it for real, and document

**Files:** Modify `docs/ADMIN.md`, `docs/ARCHITECTURE.md`, `docs/ACCOUNTS.md`. Create `docs/journal/2026-12-16.md`.

- [ ] **Step 1:** Local stack: `npm run db:start`, `npm run db:reset`, `npx supabase functions serve`, `npm run dev`, `npm run dev:admin`. Use a stub OpenAI-compatible provider if no real key is set locally, and write down which one was used.
- [ ] **Step 2:** In the admin: create the course "Nhập môn tiếng Trung", tick the intro box, add session 2 with the brief from the spec, draft it with AI, fix it, submit, see the lecture on the review page, publish.
- [ ] **Step 3:** As a new learner in the browser at 375 px and desktop, light and dark: Home → "Mới bắt đầu" → play the lecture → get one quiz wrong → it is asked again → summary → streak is 1. Then ask a question; try signed out, offline, switch off, and the 11th question.
- [ ] **Step 4:** As a learner with progress in another course: add a lecture to a finished lesson, publish, and confirm Home still continues where it did.
- [ ] **Step 5:** Document: writing a lecture, the intro box, the asking limits, and the release order (migrations → deploy `lecture-ask` and `ai-fill` → app → publish the intro course). The journal lists what was not checked: real phone voices, and lecture content by a teacher.
- [ ] **Step 6:** `npm run check`, `npm run build`, `npm run build:admin`, `npm run db:test` → all PASS. **Commit** `Docs: lectures, intro course, asking the AI teacher`
