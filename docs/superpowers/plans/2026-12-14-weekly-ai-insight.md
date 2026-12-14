# Weekly AI Insight — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A learner who studied this week gets one AI-written note on Home, with up to two buttons to existing sessions. Their class teacher sees the latest note in the class progress table.

**Architecture:**
- **Data:** a table `learner_insights` (one row per learner per week).
- **Server:** an Edge Function `learner-insight` validates a stats summary the learner app sends, asks the active AI provider, and stores the result. Provider-calling code moves to `supabase/functions/_shared/` so `ai-fill` and the new function share it.
- **Teacher view:** `class_progress` returns the latest note written after the member joined.

**Tech Stack:** Supabase (Postgres, RLS, pgTAP, Edge Functions on Deno), React 19, TypeScript, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-14-weekly-ai-insight-design.md`

## Global Constraints

- **Action codes and their URLs** (the app maps codes to URLs; the AI only picks codes):
  - `quick_review` → `/study/practice?focus=review`
  - `difficult` → `/study/practice?focus=difficult`
  - `writing_mistakes` → `/study/practice?focus=writing-mistakes`
  - `next_lesson` → `/courses/<slug>/lessons/<lessonIdOf(continueLesson(...).id)>`
- **Summary limits, enforced by the server; anything else is a `400`:**
  - `language` is `vi` or `en`;
  - `daysActive` is an integer 0–7;
  - `answers` is an integer 0–100000;
  - `skills`: at most 3 items, each with `skill` ∈ {meaning, pinyin, tones}, `accuracy` in [0,1], `answers` ≥ 0;
  - `weakWords`: at most 10, with `hanzi`, `pinyin` and `meaning` strings of at most 40 characters, and `wrong` ≥ 0;
  - `writingMistakes`: at most 10 strings of at most 8 characters;
  - `course` is optional, with `title` and `next` of at most 120 characters, and integers `done` and `total`;
  - `actions`: a non-empty subset of the 4 codes.
- **AI reply:** JSON `{text, actions}`.
  - `text` is 1–600 characters after trimming. Otherwise the server answers `502` and stores nothing.
  - `actions` is filtered to the codes that were sent, keeping at most 2.
- **Week:** the Monday of the current week in `Asia/Ho_Chi_Minh`, computed by the server only.
- **Call condition (app):**
  - signed in, with a Supabase config;
  - `answers` over the last 7 days ≥ 10;
  - no row for this week yet.
- **The function never writes `ai_usage`.**
- **`ai_settings.learner_insights boolean not null default false`.** When it is off, the function answers `409 disabled`.
- **Privacy:** the payload sent to the provider never contains a user id, a name or an email.
- **Texts** (vi/en, app; admin is Vietnamese only):
  - `insight.title`: 'Nhận xét tuần này' / "This week's note"
  - `insight.disclaimer`: 'Do AI viết từ số liệu học của bạn.' / 'Written by AI from your study numbers.'
  - `insight.disclaimerClass`: 'Do AI viết từ số liệu học của bạn. Giáo viên lớp bạn cũng xem được.' / 'Written by AI from your study numbers. Your class teacher can see it too.'
  - `insight.action.quick_review`: 'Ôn nhanh' / 'Quick review'
  - `insight.action.difficult`: 'Ôn từ khó' / 'Difficult words'
  - `insight.action.writing_mistakes`: 'Viết lại chữ sai' / 'Rewrite wrong characters'
  - `insight.action.next_lesson`: 'Học bài tiếp' / 'Next lesson'
  - Admin toggle: 'Nhận xét học tập hằng tuần cho học viên'
  - Admin column: 'Nhận xét AI'
- **Prettier:** do not run `prettier --write`. `npm run check` must pass with 0 warnings. `npm run db:test` must pass.

## Review Focus

1. **Two Home opens at once** (two tabs) must not create two rows. They may cost two AI calls at most. Pinned in Task 2 (`on conflict do nothing`, then the function returns the stored row) and Task 3 (the hook calls at most once per mount).
2. **A provider reply with markdown fences or extra text around the JSON** must still parse (`extractJson`), and an unknown action code is dropped, not stored. Pinned in Task 2.
3. **A learner who joined a class after their note was written:** the new teacher sees "—". Pinned in Task 1 (pgTAP).
4. **The app with no Supabase config, or not signed in,** makes no request and renders no card. Pinned in Task 3.
5. **`ai-fill` keeps working after the `_shared` move:** all its existing tests pass unchanged. Pinned in Task 2.

---

### Task 1: Database — insights table, setting, teacher view

**Files:**
- Create: `supabase/migrations/20261218000001_learner_insights.sql`, `supabase/tests/learner_insights.test.sql`
- Modify: `supabase/tests/class_progress.test.sql` (new columns)

**Interfaces:**
- Produces:
  - table `public.learner_insights(user_id uuid, week date, text text, actions text[], created_at timestamptz)`, primary key `(user_id, week)`, with `check (char_length(text) between 1 and 600)` and `check (cardinality(actions) <= 2)`;
  - `ai_settings.learner_insights boolean`;
  - `class_progress` returns the extra columns `insight_text text` and `insight_week date`.

- [ ] **Step 1: Write the pgTAP tests**
  - **RLS:** a learner selects their own row and gets 0 rows for another learner's. An authenticated insert or update is denied (`42501`, or no rows changed).
  - **`ai_settings.learner_insights`** defaults to `false`.
  - **`class_progress`, as the class teacher:**
    - a member's latest row (week 2026-12-14 over 2026-12-07) comes back in `insight_text` / `insight_week`;
    - a row with `created_at` before the member joined (`class_members.created_at`) gives null.
  - **Existing assertions:** all existing `class_progress` assertions still pass. Update `plan(n)`.
- [ ] **Step 2: Run them and see them fail.**
  Run `npm run db:reset && npm run db:test`. Expected: the new assertions FAIL.
- [ ] **Step 3: Write the migration.**
  - Create the table with RLS: a select policy `user_id = (select auth.uid())`, no insert/update/delete policies, and `revoke insert, update, delete … from anon, authenticated`.
  - Add the `ai_settings` column.
  - `drop function public.class_progress(uuid)`, then recreate it with the same body plus a `left join lateral` that picks the newest `learner_insights` row with `created_at >= m.created_at`. Re-issue the revoke and grant as in `20261217000001_class_progress.sql`.
  - Add a header comment in Vietnamese.
- [ ] **Step 4: Run them and see them pass.** Run `npm run db:reset && npm run db:test`. Expected: all pass.
- [ ] **Step 5: Commit:** `git commit -m "Insights: learner_insights table, setting, and the latest note in class_progress"`.

### Task 2: Edge Function `learner-insight` and the shared provider code

**Files:**
- Create:
  - `supabase/functions/_shared/aiProvider.ts`, `supabase/functions/_shared/aiProvider.test.ts`
  - `supabase/functions/learner-insight/index.ts`, `supabase/functions/learner-insight/insight.ts`, `supabase/functions/learner-insight/insight.test.ts`
- Modify: `supabase/functions/ai-fill/index.ts` (use `_shared`), `supabase/functions/ai-fill/provider.ts` (re-export or import moved helpers), `docs/ADMIN.md` (deploy line for `learner-insight`)

**Interfaces:**
- Produces:
  - **`_shared/aiProvider.ts`:**
    - `extractJson`, `providerExtras` (moved from `ai-fill/provider.ts`; that file re-exports them so its imports and tests still work);
    - `type ProviderOutcome<T>`;
    - `createProviderCaller(provider: { base_url: string; model: string }, key: string, label: string): <T>(build: (jsonMode: boolean) => ChatRequest, parse: (reply: unknown) => T | null) => Promise<ProviderOutcome<T>>`. This is today's `callProvider` + `callWithRetry`: a 60 s timeout, a retry without JSON mode after a 400, and status-only logging.
    - `loadActiveProvider(admin)` → `{ provider, key } | { error: 'no_provider' | 'missing_key' | 'server_error' }`, using `isAllowedKeySecret`.
  - **`learner-insight/insight.ts`:**
    - `parseInsightSummary(body: unknown): { ok: true; summary: InsightSummary } | { ok: false }`
    - `buildInsightRequest(summary, model, { jsonMode }): ChatRequest`
    - `parseInsightReply(reply: unknown, allowed: readonly ActionCode[]): { text: string; actions: ActionCode[] } | null`
    - `weekOf(now: Date): string` (the `YYYY-MM-DD` Monday in Asia/Ho_Chi_Minh)
  - **HTTP:**
    - `POST` with a JSON summary returns `200 { text, actions, week }`;
    - errors are `400 bad_request`, `401 unauthorized`, `409 disabled`, `409 no_provider`, `500 missing_key|server_error`, `502 provider_error`.

- [ ] **Step 1: Write the failing tests** (Vitest, as the existing `ai-fill/*.test.ts` run under `npm test`).
  - **`insight.test.ts`:**
    - accepts the spec's example summary;
    - rejects 11 `weakWords`, `language: 'fr'`, `daysActive: 8`, an unknown action and empty `actions`.
    - **The prompt:**
      - includes the numbers;
      - says the skill accuracy is all-time and the answers are the last 7 days;
      - lists exactly the allowed codes;
      - contains no `user`/`email` key.
    - **`parseInsightReply`:**
      - a fenced JSON reply parses;
      - an unknown code is dropped;
      - 3 codes are cut to 2;
      - an empty or 601-character `text` gives `null`.
    - **`weekOf`:**
      - `2026-12-13T17:30:00Z` (Monday 00:30 in Vietnam) gives `2026-12-14`;
      - `2026-12-13T16:30:00Z` gives `2026-12-07`.
  - **`aiProvider.test.ts`**, with a stubbed `fetch`:
    - a 400 in JSON mode is retried without `response_format`;
    - a timeout gives `{failure: 'timeout'}`;
    - an unparseable reply gives `{failure: 'unparseable'}`.
- [ ] **Step 2: Run them and see them fail.**
  Run `npx vitest run supabase/functions`. Expected: FAIL. The existing `ai-fill` tests still pass.
- [ ] **Step 3: Implement.**
  - **Move the helpers** into `_shared`, and switch `ai-fill/index.ts` to `createProviderCaller` / `loadActiveProvider` with identical responses.
  - **Write `learner-insight/index.ts`:**
    1. CORS as in `ai-fill`;
    2. `caller.auth.getUser()` (`401` without a user);
    3. read `ai_settings.learner_insights`;
    4. if `select` finds this week's row, return it;
    5. parse the summary;
    6. load the provider and call it;
    7. `insert … on conflict (user_id, week) do nothing`, then `select` and return.
- [ ] **Step 4: Run the tests and see them pass,** then `npm run check`. Expected: all pass, 0 warnings.
- [ ] **Step 5: Commit:** `git commit -m "learner-insight Edge Function; provider calling shared with ai-fill"`.

### Task 3: Learner app — summary, call, Home card

**Files:**
- Create: `src/features/insights/summary.ts`, `src/features/insights/summary.test.ts`, `src/features/insights/useWeeklyInsight.ts`, `src/features/insights/InsightCard.tsx`, `src/features/insights/InsightCard.test.tsx`
- Modify: `src/pages/DashboardPage.tsx`, `src/i18n/vi.ts`, `src/i18n/en.ts`

**Interfaces:**
- Consumes: the HTTP contract from Task 2. The table `learner_insights` is readable by its owner.
- Produces:
  - `buildInsightSummary(input: { progress: ProgressData; courseProgress: CourseProgress; courses: PublishedCourse[]; describe: (id: StudyItemId) => { hanzi: string; pinyin: string; meaning: string } | undefined; language: 'vi' | 'en'; now: Date }): InsightSummary | null`. It returns `null` when the last 7 days have fewer than 10 answers.
  - `useWeeklyInsight(): { text: string; actions: ActionCode[] } | undefined`
  - `<InsightCard />`

- [ ] **Step 1: Write the failing tests**
  - **`summary.test.ts`:**
    - `daysActive` and `answers` count only the last 7 days of `activity`;
    - 9 answers give `null`;
    - `skills` include only those with ≥ 20 answers;
    - `weakWords` are capped at 10;
    - `writing_mistakes` is in `actions` only when `getWritingMistakeIds` is non-empty;
    - `next_lesson` is in `actions` only when `continueLesson` returns a lesson;
    - `quick_review` is present when any item is learned.
  - **`InsightCard.test.tsx`**, with a fake Supabase client from the account test helpers:
    - **Existing row:** with this week's row, it renders the text, the buttons with the right `href`, and `insight.disclaimer`. With a `member` class it renders `insight.disclaimerClass`, and `functions.invoke` is not called.
    - **No row yet:** the summary is eligible, `functions.invoke('learner-insight')` is called **once**, and the card renders the returned text.
    - **Failures:** an invoke error, or `409 disabled`, renders nothing.
    - **No call:** with no account config, or signed out, there is no invoke and no card.
- [ ] **Step 2: Run them and see them fail.**
  Run `npx vitest run src/features/insights`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - Get the client and user from `useAccount()` / `loadSupabaseClient`, as `useMyClasses` does.
  - Read the row with `client.from('learner_insights').select('text,actions,week').order('week', { ascending: false }).limit(1)`. Show it only if its `week` equals the one the function returns, or the row was read this week: compare the row's week with a client-side Monday (Vietnam time), using the same rule as `weekOf`, copied into `summary.ts`.
  - Render the card on `DashboardPage` under the Today section.
- [ ] **Step 4: Run the tests and see them pass,** then `npm run check`. Expected: all pass, 0 warnings.
- [ ] **Step 5: Commit:** `git commit -m "Home: this week's AI note, from a stats summary the app sends"`.

### Task 4: Admin — switch and teacher column

**Files:**
- Modify: `admin/src/ai/AiProvidersPage.tsx`, `admin/src/ai/aiApi.ts` (read/write `learner_insights`), `admin/src/classes/classesApi.ts` (`MemberProgress` gains `insightText: string | null`, `insightWeek: string | null`), `admin/src/classes/ClassProgress.tsx`, `admin/src/text.ts`
- Test: `admin/src/ai/AiProvidersPage.test.tsx`, `admin/src/classes/classesApi.test.ts`, `admin/src/classes/ClassProgress.test.tsx`

- [ ] **Step 1: Write the failing tests**
  - **AI page:** a checkbox labelled 'Nhận xét học tập hằng tuần cho học viên' reflects `ai_settings.learner_insights`, and toggling it updates the row.
  - **`getClassProgress`:** maps `insight_text` / `insight_week`.
  - **`ClassProgress`:**
    - a column 'Nhận xét AI' shows the first sentence;
    - activating the cell expands to the full text plus `tuần <d/m/yyyy>`;
    - with no note it shows '—'.
- [ ] **Step 2: Run them and see them fail.**
  Run `npx vitest run admin/src/ai admin/src/classes`. Expected: FAIL.
- [ ] **Step 3: Implement,** following the existing `daily_limit` read/write in `aiApi.ts` and the existing columns in `ClassProgress.tsx`. The expand control is a `<button aria-expanded>`.
- [ ] **Step 4: Run the tests and see them pass,** then `npm run check`. Expected: all pass, 0 warnings.
- [ ] **Step 5: Commit:** `git commit -m "Admin: switch for weekly AI notes; teachers see the latest note per learner"`.
