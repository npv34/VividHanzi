# Security Fixes (audit of 2026-12-14) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close the findings of the 2026-12-14 security audit that can be fixed in code.

**Architecture:** One new migration for the database fixes, changes to the edge functions and `_shared`, then dependency, CSP and CI hardening in the apps.

**Tech Stack:** Supabase Postgres (RLS, pgTAP), Deno Edge Functions (pure modules tested by Vitest), React 19, Vite, GitHub Actions.

**Spec:** this plan plus the owner's decisions of 2026-12-14 (recorded in `docs/journal/2026-12-14.md` after the fixes):
- fix everything proposed;
- **teachers may save or submit only their own drafts** (admins any).

The audit findings are summarised in each task.

## Global Constraints

- Nothing a learner, teacher or admin does today may break, except where a task deliberately restricts it.
- **Existing tests:**
  - pgTAP: `npm run db:reset && npm run db:test`;
  - Vitest and typecheck: `npm run check`, with 0 lint warnings.
  - A test may change only where it pinned behaviour that a task deliberately changes; the report must say which.
- **Hosted dashboard settings are out of scope** (email confirmation, redirect URLs, password length, MFA): the owner changes them. Docs must stop telling admins to add `localhost` redirects to production.
- **No deploys and no pushes.** The controller asks the owner afterwards.
- **Prettier:** do not run `prettier --write`.
- **Commits** end with a blank line then `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **A banned teacher or admin** must lose access on the next request, while their token is still valid. Learners who are banned are unaffected by this change, since they never had staff rights.
2. **Revoking direct `select` on the class tables** must not break any app screen, because both apps use RPCs only. Grep proves it.
3. **The learner-insight attempt cap** must count attempts that reach the provider, including failures. Parallel calls must not slip past the cap (atomic increment).
4. **CSP must not block** anything the apps load:
   - Supabase REST, auth and storage;
   - jsDelivr dictionary and stroke data;
   - Tatoeba;
   - the HuggingFace model download, including its redirect host;
   - wasm (pronunciation scorer);
   - workers;
   - Google OAuth (a navigation, not a fetch);
   - Twemoji SVGs;
   - blob: audio;
   - the inline theme script.
5. **The pdfjs major upgrade** must keep PDF import working: text, metadata and outline extraction, and the worker URL.

---

### Task 1: Database

**Files:**
- Create: `supabase/migrations/20261219000001_security_fixes.sql`, `supabase/tests/security_fixes.test.sql`
- Modify: `supabase/seed.sql`, and existing pgTAP files that select class tables directly (`supabase/tests/classes.test.sql`, `class_courses.test.sql`, `class_progress.test.sql` if needed)

**Changes:**
1. **Banned staff lose rights immediately.** `is_admin()` and `is_teacher_or_admin()` also require the caller's `auth.users.banned_until` to be null or in the past. Keep the functions `stable security definer set search_path = ''`.
2. **Teachers save or submit only their own drafts.** In `save_content` and `submit_content`, after the role check, raise `42501 forbidden` unless `public.is_admin()` or the row's `author_id = auth.uid()`. Same wording and error style as `delete_content` (`20261212000001_delete_content.sql`). Recreate both functions with `create or replace` (same signatures) and keep their grants.
3. **No email probing through class tables.** `revoke select on public.classes, public.class_members, public.class_courses from authenticated, anon;`. Before doing this, grep `src/` and `admin/src/` for `.from('classes')`, `.from('class_members')` and `.from('class_courses')`, and state that the result is empty. The RPCs are `security definer` and keep working.
4. **Server-side cap for learner-insight.**
   - Add table `public.learner_insight_attempts(user_id uuid references auth.users on delete cascade, week date, attempts int not null default 0, primary key (user_id, week))`, with RLS enabled and no policies, revoked from anon and authenticated.
   - Add `public.record_insight_attempt(p_user uuid, p_week date) returns int`: an atomic upsert that increments and returns the new count. Grant execute to `service_role` only, as `record_ai_call` does.
5. **Seed helpers.** In `supabase/seed.sql`, `tests.create_user` must not be executable by anon or authenticated. Grant those roles only `tests.authenticate_as`, `tests.authenticate_anon` and `tests.clear_authentication`. Tests call `create_user` as postgres; verify that every test file still passes.

**Tests (pgTAP, `security_fixes.test.sql`):**
- A teacher whose `banned_until` is in the future gets `is_teacher_or_admin() = false`; a lifted ban gives `true` again. Same for an admin with `is_admin()`.
- Teacher B calling `save_content` / `submit_content` on teacher A's item → `42501`. On their own item → OK. An admin on anyone's item → OK.
- An authenticated user selecting `public.class_members` directly → `42501` (permission denied). Teacher RPCs (`class_roster`, `my_classes`, `class_progress`) still work.
- `record_insight_attempt` returns 1, 2, 3 for the same user and week, and 1 for a new week. As `authenticated` it is denied.
- As `anon`, `tests.create_user` is denied.

**Steps:** write the tests, run them and see them fail, write the migration and the seed change, run `npm run db:reset && npm run db:test` until all pass, then commit `"Security: banned staff lose rights at once; teachers edit only their own drafts; no direct class-table reads; insight attempt counter; seed helpers locked"`.

### Task 2: Edge Functions and docs

**Files:** `supabase/functions/_shared/aiProvider.ts` (+ test), `supabase/functions/learner-insight/index.ts`, `learner-insight/insight.ts` (+ test), `supabase/functions/admin-users/request.ts` (+ test) and `index.ts`, `docs/ADMIN.md`, `docs/ACCOUNTS.md`

**Changes:**
1. **Provider calls.**
   - `fetch` uses `redirect: 'error'`.
   - `loadActiveProvider` refuses a `base_url` whose host is not on an allow-list exported as `ALLOWED_PROVIDER_HOSTS`. The list is the provider hosts documented in `docs/ADMIN.md` (OpenAI, Gemini's OpenAI-compatible endpoint, Groq, OpenRouter, DeepSeek and the like). Read ADMIN.md for the exact list and include each documented host.
   - A refused host behaves like `no_provider`, with the error code `provider_not_allowed` (HTTP 409).
   - Pure helper `isAllowedProviderUrl(url: string): boolean`: https only, exact host match, no credentials in the URL, any path. Unit-test it.
2. **learner-insight.**
   - Reject bodies larger than 16 KB (`Content-Length` header, or the actual text length if missing) with `413`, before parsing.
   - Before calling the provider (after the existing-row check and summary validation), call `record_insight_attempt(userId, week)` with the service role. If it returns more than `MAX_WEEKLY_ATTEMPTS = 3`, answer `429 weekly_limit` without calling the provider.
   - The client hook already treats non-AI failures as no card; make sure 429 also sets the "attempted today" mark or at least shows nothing. Check `src/features/insights/useWeeklyInsight.ts`; it marks on status ≥ 500 only, so 429 shows nothing and is retried next visit, which is fine because the server caps it.
3. **admin-users.** Refuse banning a user whose `profiles.role = 'admin'` with `422 cannot_ban_admin`; an admin must be demoted first. Look up the role with the service role after parsing. Unit-test the parse path or a small pure function.
4. **Docs.**
   - `docs/ADMIN.md`: the service role key is used by admin-users, ai-fill and learner-insight. Add a line on the provider host allow-list.
   - `docs/ADMIN.md` and `docs/ACCOUNTS.md`: `localhost` redirect URLs belong only in local config, never in production. Add a short "Hosted settings to check" list: Confirm email ON, minimum password length 8 or more, MFA for staff, consider disabling password sign-up.

**Tests:** Vitest for `isAllowedProviderUrl`, the 413 and 429 paths (pure helpers where possible), and `cannot_ban_admin`. `npm run check` must pass. The controller runs the functions on the local edge runtime afterwards.

**Commit:** `"Security: provider host allow-list and no redirects; learner-insight size limit and weekly attempt cap; admins cannot ban admins; hosted-settings checklist"`.

### Task 3: Apps — dependencies, CSP, CI

**Files:** `package.json` / `package-lock.json`, `admin/src/content/course/pdfImport/readPdf.ts` (+ its tests), `index.html`, `admin/index.html`, `.github/workflows/deploy.yml` (and any other workflow granting `pages`/`id-token` at the top level)

**Changes:**
1. **pdfjs-dist.**
   - Upgrade to the latest 6.x, at least 6.2.108; it is a major bump.
   - Adjust imports, the worker URL and any API changes.
   - Pass `isEvalSupported: false` to `getDocument`.
   - Refuse files over 50 MB, with the existing error path and a message key.
   - Existing PDF import tests must pass.
2. **react-router.** Upgrade to at least 8.5.1, in the same major version.
3. **CSP** `<meta http-equiv="Content-Security-Policy">` in both `index.html` and `admin/index.html`.
   - Build the allow-list from what the code actually loads. Grep for `fetch(`, `https://`, `new Worker`, `importScripts`, wasm and `Audio`.
   - Include:
     - `default-src 'self'`
     - `script-src 'self' 'wasm-unsafe-eval'` plus a `sha256-…` for any inline script (compute it from the exact script text), or move the inline script to a file
     - `connect-src 'self'` plus the Supabase project URL, its `wss:` realtime if used, `https://cdn.jsdelivr.net`, Tatoeba, and the HuggingFace hosts used by the model download including its redirect CDN
     - `img-src 'self' data: blob:`
     - `media-src 'self' blob:` plus the Supabase storage URL
     - `worker-src 'self' blob:`
     - `style-src 'self' 'unsafe-inline'`
     - `base-uri 'self'`
     - `form-action 'self'`
     - `object-src 'none'`
   - The Supabase URL must come from the build env (`VITE_SUPABASE_URL`), so local dev (127.0.0.1:54321) and production both work. Use Vite's `%VITE_SUPABASE_URL%` HTML env replacement, or a small Vite plugin. Dev mode needs `ws:` for HMR, so allow it in dev only if needed.
   - The admin app also needs `frame-ancestors`. A meta tag cannot set it, so add a tiny frame-buster in admin `main.tsx`: if `window.top !== window.self`, stop rendering.
4. **CI.** In `deploy.yml`, move `pages: write` and `id-token: write` from workflow level to the deploy job only; keep `contents: read` at the top.

**Tests:** `npm run check`. Run `npm run build` and `npm run build:admin` to make sure both bundles build with the CSP placeholder replaced. The controller verifies in a browser that the apps load with the CSP: dictionary, lesson, stroke data, sounds, model download offer, and the admin PDF import.

**Commit:** `"Security: pdfjs 6 with eval off and a size cap; react-router 8.5; CSP in both apps; admin frame-buster; CI permissions per job"`.
